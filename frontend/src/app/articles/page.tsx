import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { buildMetadata } from "@/lib/seo";
import { ArticlesClient } from "./articles-client";

type MetadataProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({ searchParams }: MetadataProps): Promise<Metadata> {
  const params = await searchParams;
  const page = Number.parseInt(firstValue(params.page) ?? "1", 10);
  const filtered =
    Boolean(
      firstValue(params.search) ||
        firstValue(params.type) ||
        firstValue(params.business_id) ||
        firstValue(params.page_size),
    ) || (Number.isFinite(page) && page > 1);

  return buildMetadata({
    title: "Business Update",
    description:
      "Discover business updates, product news, promotions, and event articles from local businesses across the Philippines.",
    path: "/articles",
    keywords: ["local articles", "business news", "promotions", "Philippines"],
    index: !filtered,
    follow: !filtered,
  });
}

export default function ArticlesPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading updates…" />}>
      <ArticlesClient />
    </Suspense>
  );
}
