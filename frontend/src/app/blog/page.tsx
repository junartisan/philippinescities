import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { buildMetadata } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { BlogCategory, City, CityPostList } from "@/lib/types";
import { BlogClient } from "./blog-client";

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
        firstValue(params.city_id) ||
        firstValue(params.blog_category_id) ||
        firstValue(params.page_size),
    ) || (Number.isFinite(page) && page > 1);

  return buildMetadata({
    title: "City Blog",
    description:
      "Read city guides, local news, travel ideas, food recommendations, and community stories from across the Philippines.",
    path: "/blog",
    keywords: ["city blog", "city guides", "Philippines travel", "local stories"],
    index: !filtered,
    follow: !filtered,
  });
}

export default async function BlogPage({ searchParams }: MetadataProps) {
  const params = await searchParams;
  const filters = new URLSearchParams();
  const search = firstValue(params.search);
  const cityId = firstValue(params.city_id);
  const categoryId = firstValue(params.blog_category_id);
  const type = firstValue(params.type);
  const page = Math.max(1, Number.parseInt(firstValue(params.page) ?? "1", 10) || 1);
  if (search) filters.set("search", search);
  if (cityId) filters.set("city_id", cityId);
  if (categoryId) filters.set("blog_category_id", categoryId);
  if (type) filters.set("type", type);
  filters.set("page", String(page));
  filters.set("page_size", "6");

  const [postList, cities, categories] = await Promise.all([
    fetchSeoData<CityPostList>(`/api/city-posts?${filters.toString()}`),
    fetchSeoData<City[]>("/api/cities"),
    fetchSeoData<BlogCategory[]>("/api/blog-categories"),
  ]);

  return (
    <Suspense fallback={<PageLoader label="Loading city blog…" />}>
      <BlogClient
        initialPostList={postList}
        initialCities={cities ?? []}
        initialCategories={categories ?? []}
      />
    </Suspense>
  );
}
