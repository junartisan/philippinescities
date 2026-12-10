import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { AdminSettingsClient } from "./settings-client";

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading settings…" />}>
      <AdminSettingsClient />
    </Suspense>
  );
}
