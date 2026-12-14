import { StructuredData } from "@/components/structured-data";
import { absoluteUrl } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { Category } from "@/lib/types";
import CategoriesClient from "./categories-client";

export default async function CategoriesPage() {
  const categories = (await fetchSeoData<Category[]>("/api/categories")) ?? [];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Business categories in the Philippines",
    itemListElement: categories.map((category, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: category.name,
      url: absoluteUrl(`/categories/${category.slug}`),
    })),
  };

  return (
    <>
      {categories.length ? <StructuredData data={itemList} /> : null}
      <CategoriesClient initialCategories={categories} />
    </>
  );
}
