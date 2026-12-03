import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminConsoleLayout } from "@/components/admin-console-layout";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata(
  "Moderation console",
  "/admin",
);

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminConsoleLayout>{children}</AdminConsoleLayout>;
}
