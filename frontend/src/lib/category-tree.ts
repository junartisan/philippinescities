import type { Category } from "@/lib/types";

export const MAX_CATEGORY_DEPTH = 2;

export function categoryById(categories: Category[]): Map<number, Category> {
  return new Map(categories.map((category) => [category.id, category]));
}

export function categoryPath(
  categories: Category[],
  category: Pick<Category, "id" | "name" | "parent_id">,
  separator = " / ",
): string {
  const byId = categoryById(categories);
  const names = [category.name];
  let current = category.parent_id ? byId.get(category.parent_id) : undefined;
  const seen = new Set<number>([category.id]);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.unshift(current.name);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return names.join(separator);
}

export function categoryDepth(
  categories: Category[],
  category: Pick<Category, "id" | "parent_id">,
): number {
  const byId = categoryById(categories);
  let depth = 0;
  let current = category.parent_id ? byId.get(category.parent_id) : undefined;
  const seen = new Set<number>([category.id]);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    depth++;
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return depth;
}

export function categoryDescendants(categories: Category[], parentId: number): Category[] {
  const out: Category[] = [];
  const seen = new Set<number>([parentId]);
  const walk = (id: number) => {
    categories
      .filter((category) => category.parent_id === id && !seen.has(category.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((child) => {
        seen.add(child.id);
        out.push(child);
        walk(child.id);
      });
  };
  walk(parentId);
  return out;
}

export function categorySubtreeHeight(categories: Category[], categoryId: number): number {
  const kids = categories.filter((category) => category.parent_id === categoryId);
  if (kids.length === 0) return 0;
  return 1 + Math.max(...kids.map((kid) => categorySubtreeHeight(categories, kid.id)));
}

export function categoryIsDescendant(
  categories: Category[],
  candidateId: number,
  ancestorId: number,
): boolean {
  return candidateId === ancestorId || categoryDescendants(categories, ancestorId).some((c) => c.id === candidateId);
}

export function categoryTierLabel(depth: number): string {
  if (depth <= 0) return "Main category";
  if (depth === 1) return "Subcategory";
  return "Sub-subcategory";
}
