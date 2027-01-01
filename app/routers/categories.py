from collections import Counter
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_admin
from app.models import Business, BusinessStatus, Category, User
from app.schemas import CategoryCreate, CategoryOut, CategoryUpdate
from app.utils import (
    category_depth,
    category_descendant_ids,
    category_subtree_height,
    unique_slug,
)

router = APIRouter(prefix="/categories", tags=["Categories"])


MAX_CATEGORY_DEPTH = 2


def _validate_parent(
    db: Session,
    parent_id: int | None,
    category_id: int | None = None,
) -> None:
    if parent_id is None:
        return
    if parent_id == category_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A category cannot be its own parent",
        )
    parent = db.get(Category, parent_id)
    if parent is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid parent_id")
    if category_id is not None and parent_id in {
        category_id,
        *category_descendant_ids(db, category_id),
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A category cannot be moved under its own subcategory",
        )
    if category_depth(db, parent) >= MAX_CATEGORY_DEPTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Categories support up to three levels (main, subcategory, sub-subcategory)",
        )
    if (
        category_id is not None
        and category_depth(db, parent) + 1 + category_subtree_height(db, category_id)
        > MAX_CATEGORY_DEPTH
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Moving this category would exceed the three-level category limit",
        )


def _category_out(
    category: Category,
    counts: dict[int, int],
    child_counts: Counter[int],
    descendant_ids: dict[int, list[int]],
) -> CategoryOut:
    total = counts.get(category.id, 0)
    for child_id in descendant_ids.get(category.id, []):
        total += counts.get(child_id, 0)
    result = CategoryOut.model_validate(category)
    result.business_count = total
    result.child_count = child_counts.get(category.id, 0)
    return result


def _list_out(db: Session, categories: list[Category]) -> list[CategoryOut]:
    counts = dict(
        db.execute(
            select(Business.category_id, func.count(Business.id))
            .where(Business.status == BusinessStatus.approved)
            .group_by(Business.category_id)
        ).all()
    )
    child_counts = Counter(
        category.parent_id for category in categories if category.parent_id is not None
    )
    children_by_id: dict[int, list[int]] = {}
    children_by_parent: dict[int | None, list[Category]] = {}
    for category in categories:
        if category.parent_id is not None:
            children_by_id.setdefault(category.parent_id, []).append(category.id)
        children_by_parent.setdefault(category.parent_id, []).append(category)
    for siblings in children_by_parent.values():
        siblings.sort(key=lambda item: item.name.lower())

    descendants: dict[int, list[int]] = {}

    def collect_descendants(category_id: int, seen: set[int] | None = None) -> list[int]:
        if category_id in descendants:
            return descendants[category_id]
        active = seen or set()
        active.add(category_id)
        collected: list[int] = []
        for child_id in children_by_id.get(category_id, []):
            if child_id in active:
                continue
            collected.append(child_id)
            collected.extend(collect_descendants(child_id, active))
        active.remove(category_id)
        descendants[category_id] = collected
        return collected

    for category in categories:
        collect_descendants(category.id)

    ordered: list[Category] = []

    def walk(parent_id: int | None) -> None:
        for category in children_by_parent.get(parent_id, []):
            ordered.append(category)
            walk(category.id)

    walk(None)
    for category in categories:
        if category not in ordered:
            ordered.append(category)

    return [_category_out(item, counts, child_counts, descendants) for item in ordered]


def _single_out(db: Session, category: Category, categories: list[Category]) -> CategoryOut:
    return next(item for item in _list_out(db, categories) if item.id == category.id)


@router.get("", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return _list_out(db, db.scalars(select(Category)).all())


@router.get("/export")
def export_categories_csv(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    categories = _list_out(db, db.scalars(select(Category)).all())
    output = io.StringIO()
    writer = csv.DictWriter(
        output,
        fieldnames=["id", "name", "slug", "parent_id", "description", "business_count", "child_count"],
    )
    writer.writeheader()
    for category in categories:
        writer.writerow(
            {
                "id": category.id,
                "name": category.name,
                "slug": category.slug,
                "parent_id": category.parent_id or "",
                "description": category.description or "",
                "business_count": category.business_count,
                "child_count": category.child_count,
            }
        )
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="business-categories.csv"'},
    )


@router.get("/slug/{slug}", response_model=CategoryOut)
def get_category_by_slug(slug: str, db: Session = Depends(get_db)):
    categories = db.scalars(select(Category)).all()
    category = next((item for item in categories if item.slug == slug), None)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    return _single_out(db, category, categories)


@router.get("/{category_id}", response_model=CategoryOut)
def get_category(category_id: int, db: Session = Depends(get_db)):
    categories = db.scalars(select(Category)).all()
    category = next((item for item in categories if item.id == category_id), None)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    return _single_out(db, category, categories)


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    exists = db.scalar(select(Category.id).where(func.lower(Category.name) == name.lower()))
    if exists is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Category already exists")
    _validate_parent(db, payload.parent_id)

    category = Category(
        name=name,
        slug=unique_slug(db, Category, name),
        description=payload.description,
        parent_id=payload.parent_id,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return get_category(category.id, db)


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")

    data = payload.model_dump(exclude_unset=True)
    if "parent_id" in data:
        _validate_parent(db, data["parent_id"], category_id)
    if data.get("name") is not None:
        name = data["name"].strip()
        duplicate = db.scalar(
            select(Category.id).where(
                func.lower(Category.name) == name.lower(),
                Category.id != category.id,
            )
        )
        if duplicate is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Category already exists")
        if name != category.name:
            data["slug"] = unique_slug(db, Category, name, exclude_id=category.id)
        data["name"] = name

    for field, value in data.items():
        setattr(category, field, value)
    db.add(category)
    db.commit()
    db.refresh(category)
    return get_category(category.id, db)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    business_count = db.scalar(
        select(func.count(Business.id)).where(Business.category_id == category.id)
    )
    if business_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a category that still has businesses",
        )
    child_count = db.scalar(
        select(func.count(Category.id)).where(Category.parent_id == category.id)
    )
    if child_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a category that still has subcategories",
        )
    db.delete(category)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
