import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: `Philippines Cities Business Directory - ${SITE_NAME}`,
  description:
    "Browse cities across the Philippines and discover approved local businesses, city guides, news, and community stories.",
  path: "/cities",
  absoluteTitle: true,
  keywords: [
    "Philippines cities",
    "Philippines business directory",
    "city directory",
    "local businesses",
    "local guides",
  ],
});

export default function CitiesLayout({ children }: { children: ReactNode }) {
  return children;
}
