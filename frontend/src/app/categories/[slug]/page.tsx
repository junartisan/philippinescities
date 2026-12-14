import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { BusinessList, Category } from "@/lib/types";
import CategoryClient from "./category-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function CategoryDetailPage({ params }: Props) {
  const { slug } = await params;
  const category = await fetchSeoData<Category>(
    `/api/categories/slug/${encodeURIComponent(slug)}`,
  );

  if (!category) notFound();

  const [businessList, categories] = await Promise.all([
    fetchSeoData<BusinessList>(
      `/api/businesses?category_id=${category.id}&page_size=12`,
    ),
    fetchSeoData<Category[]>("/api/categories"),
  ]);

  return (
    <CategoryClient
      initialCategory={category}
      initialBusinesses={businessList?.items ?? []}
      initialCategories={categories ?? []}
    />
  );
}
