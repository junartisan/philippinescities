import { notFound, permanentRedirect } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { BusinessList, Category, City, CityPostList } from "@/lib/types";
import CityClient from "./city-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function CityDetailPage({ params }: Props) {
  const { slug } = await params;
  const city = await fetchSeoData<City>(
    `/api/cities/slug/${encodeURIComponent(slug)}`,
  );

  if (!city) notFound();
  if (city.slug !== slug) permanentRedirect(`/cities/${city.slug}`);

  const [businessList, postList, categories] = await Promise.all([
    fetchSeoData<BusinessList>(`/api/businesses?city_id=${city.id}&page_size=6`),
    fetchSeoData<CityPostList>(`/api/city-posts?city_id=${city.id}&page_size=6`),
    fetchSeoData<Category[]>("/api/categories"),
  ]);

  return (
    <CityClient
      key={city.slug}
      initialCity={city}
      initialBusinesses={businessList?.items ?? []}
      initialPosts={postList?.items ?? []}
      initialCategories={categories ?? []}
    />
  );
}
