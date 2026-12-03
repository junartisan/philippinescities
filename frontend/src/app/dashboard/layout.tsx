import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DashboardConsoleLayout } from "@/components/dashboard-console-layout";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata(
  "Business dashboard",
  "/dashboard",
);

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardConsoleLayout>{children}</DashboardConsoleLayout>;
}
