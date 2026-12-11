import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { ServicesAdminClient } from "./services-admin-client";

export default function AdminServicesPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading service marketplace…" />}>
      <ServicesAdminClient />
    </Suspense>
  );
}
