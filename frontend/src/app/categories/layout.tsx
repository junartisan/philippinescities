import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: `Philippines Business Categories - ${SITE_NAME}`,
  description:
    "Explore business categories in the Philippines, from restaurants and hotels to health services and home providers.",
  path: "/categories",
  keywords: [
    "Philippines business categories",
    "business categories",
    "Philippines directory",
  ],
  absoluteTitle: true,
});

export default function CategoriesLayout({ children }: { children: ReactNode }) {
  return children;
}
