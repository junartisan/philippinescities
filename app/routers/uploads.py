from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel

from app.config import settings
from app.deps import get_current_active_user, get_current_admin, get_profile_confirmation
from app.models import User, utcnow

router = APIRouter(prefix="/uploads", tags=["Uploads"])

ALLOWED_IMAGE_TYPES = {
    "image/gif": ".gif",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

BRANDING_IMAGE_TYPES = {
    **ALLOWED_IMAGE_TYPES,
    "image/x-icon": ".ico",
    "image/vnd.microsoft.icon": ".ico",
}


class CoverImageOut(BaseModel):
    url: str
    content_type: str
    size: int


def _detect_image_extension(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data.startswith(b"\x00\x00\x01\x00"):
        return ".ico"
    return None


@router.post(
    "/cover-image",
    response_model=CoverImageOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_cover_image(
    file: UploadFile = File(...),
    _: User = Depends(get_current_active_user),
):
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cover image must be a JPG, PNG, WebP, or GIF file",
        )

    data = await file.read(settings.max_cover_image_bytes + 1)
    if len(data) > settings.max_cover_image_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Cover image must be 5 MB or smaller",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cover image file is empty",
        )

    extension = _detect_image_extension(data)
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cover image file is not a valid image",
        )

    now = utcnow()
    relative_path = (
        Path("covers")
        / f"{now.year:04d}"
        / f"{now.month:02d}"
        / f"{uuid4().hex}{extension}"
    )
    destination = Path(settings.upload_dir) / relative_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)

    url = f"{settings.backend_url.rstrip('/')}/uploads/{relative_path.as_posix()}"
    return CoverImageOut(url=url, content_type=content_type, size=len(data))


@router.post(
    "/avatar",
    response_model=CoverImageOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_avatar(
    file: UploadFile = File(...),
    _: User = Depends(get_profile_confirmation),
):
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar must be a JPG, PNG, WebP, or GIF file",
        )

    data = await file.read(settings.max_avatar_image_bytes + 1)
    if len(data) > settings.max_avatar_image_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Avatar must be 5 MB or smaller",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar file is empty",
        )

    extension = _detect_image_extension(data)
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar file is not a valid image",
        )

    now = utcnow()
    relative_path = (
        Path("avatars")
        / f"{now.year:04d}"
        / f"{now.month:02d}"
        / f"{uuid4().hex}{extension}"
    )
    destination = Path(settings.upload_dir) / relative_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)

    url = f"{settings.backend_url.rstrip('/')}/uploads/{relative_path.as_posix()}"
    return CoverImageOut(url=url, content_type=content_type, size=len(data))


@router.post(
    "/branding",
    response_model=CoverImageOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_branding_image(
    file: UploadFile = File(...),
    _: User = Depends(get_current_admin),
):
    content_type = (file.content_type or "").lower()
    if content_type not in BRANDING_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Logo or favicon must be a JPG, PNG, WebP, GIF, or ICO file",
        )

    data = await file.read(settings.max_cover_image_bytes + 1)
    if len(data) > settings.max_cover_image_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Logo or favicon must be 5 MB or smaller",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Logo or favicon file is empty",
        )

    extension = _detect_image_extension(data)
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Logo or favicon file is not a valid image",
        )

    relative_path = Path("branding") / f"{uuid4().hex}{extension}"
    destination = Path(settings.upload_dir) / relative_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)

    url = f"{settings.backend_url.rstrip('/')}/uploads/{relative_path.as_posix()}"
    return CoverImageOut(url=url, content_type=content_type, size=len(data))
