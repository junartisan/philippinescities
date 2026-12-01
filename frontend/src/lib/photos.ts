import type { BusinessPhoto } from "@/lib/types";

export function sortedBusinessPhotos(
  photos: BusinessPhoto[] | undefined,
): BusinessPhoto[] {
  return [...(photos ?? [])].sort(
    (left, right) =>
      Number(right.is_primary) - Number(left.is_primary) ||
      left.sort_order - right.sort_order ||
      left.id - right.id,
  );
}

export function primaryBusinessPhoto(
  photos: BusinessPhoto[] | undefined,
): BusinessPhoto | null {
  return sortedBusinessPhotos(photos)[0] ?? null;
}
