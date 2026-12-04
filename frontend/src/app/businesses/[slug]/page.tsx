import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/seo";
import type { Business } from "@/lib/types";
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

  return <BusinessClient initialBusiness={business} />;
}
