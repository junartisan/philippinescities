import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/seo";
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

  const relatedData = await fetchSeoData<BusinessList>(
    `/api/businesses?category_id=${business.category.id}&page_size=8`,
  );
  const candidates = (relatedData?.items ?? []).filter(
    (item) => item.id !== business.id,
  );
  const sameCity = candidates.filter((item) => item.city.id === business.city.id);
  const other = candidates.filter((item) => item.city.id !== business.city.id);
  const relatedBusinesses = [...sameCity, ...other].slice(0, 4);

  return (
    <BusinessClient
      initialBusiness={business}
      initialRelatedBusinesses={relatedBusinesses}
    />
  );
}
