import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { BusinessPhotoManager } from "./photo-manager";

export default function ListingPhotosPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading business photos…" />}>
      <BusinessPhotoManager />
    </Suspense>
  );
}
