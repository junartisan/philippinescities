import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { buildMetadata, businessDirectoryTitle, SITE_NAME } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { BusinessList, Category, City } from "@/lib/types";
import { DirectoryClient } from "./directory-client";

type MetadataProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({ searchParams }: MetadataProps): Promise<Metadata> {
  const params = await searchParams;
  const cityId = firstValue(params.city_id);
  const categoryId = firstValue(params.category_id);
  const [city, category] = await Promise.all([
    cityId
      ? fetchSeoData<City>(`/api/cities/${encodeURIComponent(cityId)}`)
      : Promise.resolve(null),
    categoryId
      ? fetchSeoData<Category>(`/api/categories/${encodeURIComponent(categoryId)}`)
      : Promise.resolve(null),
  ]);
  const label = city
    ? [city.name, city.province].filter(Boolean).join(", ")
    : null;
  const title =
    city || category
      ? businessDirectoryTitle({
          city: city?.name,
          province: city?.province,
          category: category?.name,
        })
      : "Business Directory";
  const description = category
    ? city && label
      ? `Browse approved ${category.name.toLowerCase()} businesses in ${label}. Find contact details, addresses, and local listings on ${SITE_NAME}.`
      : `Browse approved ${category.name.toLowerCase()} businesses across the Philippines. Find contact details, addresses, and local listings on ${SITE_NAME}.`
    : city && label
      ? `Browse approved local businesses, restaurants, shops, hotels, and services in ${label}. Find contact details, city guides, and community updates on ${SITE_NAME}.`
      : "Browse trusted local businesses, hotels, restaurants, services, and shops across cities in the Philippines.";
  const page = Number.parseInt(firstValue(params.page) ?? "1", 10);
  const filtered =
    Boolean(
      firstValue(params.search) ||
        categoryId ||
        firstValue(params.brand_id) ||
        firstValue(params.page_size),
    ) || (Number.isFinite(page) && page > 1);
  const path =
    cityId && !filtered
      ? `/businesses?city_id=${encodeURIComponent(cityId)}`
      : "/businesses";

  return buildMetadata({
    title,
    description,
    path,
    absoluteTitle: Boolean(city || category),
    keywords: [
      category ? `${category.name} businesses` : "",
      category ? `${category.name} Philippines` : "",
      city ? `${city.name} business directory` : "",
      city ? `${city.name} ${city.province ?? "businesses"}` : "",
      city?.province ? `${city.province} business directory` : "",
      city?.region ?? "",
    ].filter(Boolean),
    index: !filtered,
    follow: !filtered,
  });
}

export default async function BusinessesPage({ searchParams }: MetadataProps) {
  const params = await searchParams;
  const filters = new URLSearchParams();
  const search = firstValue(params.search);
  const categoryId = firstValue(params.category_id);
  const cityId = firstValue(params.city_id);
  const page = Math.max(1, Number.parseInt(firstValue(params.page) ?? "1", 10) || 1);
  if (search) filters.set("search", search);
  if (categoryId) filters.set("category_id", categoryId);
  if (cityId) filters.set("city_id", cityId);
  filters.set("page", String(page));
  filters.set("page_size", "9");

  const [businessList, categories, cities] = await Promise.all([
    fetchSeoData<BusinessList>(`/api/businesses?${filters.toString()}`),
    fetchSeoData<Category[]>("/api/categories"),
    fetchSeoData<City[]>("/api/cities"),
  ]);

  return (
    <Suspense fallback={<PageLoader label="Loading directory…" />}>
      <DirectoryClient
        initialBusinessList={businessList}
        initialCategories={categories ?? []}
        initialCities={cities ?? []}
      />
    </Suspense>
  );
}
