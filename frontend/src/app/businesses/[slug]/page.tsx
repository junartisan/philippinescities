import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { Business, BusinessList } from "@/lib/types";
import BusinessClient from "./business-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function BusinessDetailPage({ params }: Props) {
  const { slug } = await params;
  const business = await fetchSeoData<Business>(
    `/api/businesses/slug/${encodeURIComponent(slug)}`,
  );

  if (!business) notFound();

  const [categoryData, cityData] = await Promise.all([
    fetchSeoData<BusinessList>(
      `/api/businesses?category_id=${business.category.id}&page_size=8`,
    ),
    fetchSeoData<BusinessList>(
      `/api/businesses?city_id=${business.city.id}&page_size=8`,
    ),
  ]);
  const seen = new Set<number>([business.id]);
  const relatedBusinesses = [
    ...(categoryData?.items ?? []),
    ...(cityData?.items ?? []),
  ]
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, 4);

  return (
    <BusinessClient
      initialBusiness={business}
      initialRelatedBusinesses={relatedBusinesses}
    />
  );
}
