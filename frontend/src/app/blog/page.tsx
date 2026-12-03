import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { buildMetadata } from "@/lib/seo";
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

export default function BlogPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading city blog…" />}>
      <BlogClient />
    </Suspense>
  );
}
