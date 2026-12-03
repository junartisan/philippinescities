import type { Metadata } from "next";
import type { ReactNode } from "react";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata(
  "Contributor dashboard",
  "/contributor",
);

export default function ContributorLayout({ children }: { children: ReactNode }) {
  return children;
}
