import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { buildMetadata } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { ArticleList } from "@/lib/types";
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

export default async function ArticlesPage({ searchParams }: MetadataProps) {
  const params = await searchParams;
  const filters = new URLSearchParams();
  const search = firstValue(params.search);
  const type = firstValue(params.type);
  const businessId = firstValue(params.business_id);
  const page = Math.max(1, Number.parseInt(firstValue(params.page) ?? "1", 10) || 1);
  if (search) filters.set("search", search);
  if (type) filters.set("type", type);
  if (businessId) filters.set("business_id", businessId);
  filters.set("page", String(page));
  filters.set("page_size", "6");

  const articleList = await fetchSeoData<ArticleList>(
    `/api/articles?${filters.toString()}`,
  );

  return (
    <Suspense fallback={<PageLoader label="Loading updates…" />}>
      <ArticlesClient initialArticleList={articleList} />
    </Suspense>
  );
}
