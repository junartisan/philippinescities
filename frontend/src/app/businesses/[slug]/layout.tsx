import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { DynamicMarker } from "@/components/dynamic-marker";
import { StructuredData } from "@/components/structured-data";
import { businessGoogleMapsUrl } from "@/lib/maps";
import { primaryBusinessPhoto } from "@/lib/photos";
import { absoluteUrl, buildMetadata, excerpt } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { Business } from "@/lib/types";

type Params = Promise<{ slug: string }>;

type MetadataProps = {
  params: Params;
};

type Props = MetadataProps & {
  children: ReactNode;
};

async function resolveSlug(params: Params): Promise<string> {
  const { slug } = await Promise.resolve(params);
  return slug;
}

function seoPath(slug: string): string {
  return `/businesses/${slug}`;
}

async function loadBusiness(slug: string): Promise<Business | null> {
  return fetchSeoData<Business>(
    `/api/businesses/slug/${encodeURIComponent(slug)}`,
  );
}

export async function generateMetadata({ params }: MetadataProps): Promise<Metadata> {
  const slug = await resolveSlug(params);
  const business = await loadBusiness(slug);
  const path = seoPath(slug);

  if (!business) notFound();

  const location = [business.city.name, business.city.province]
    .filter(Boolean)
    .join(", ");
  const street = [business.address, business.address_line2, business.barangay]
    .filter(Boolean)
    .join(", ");
  const content = [
    business.description,
    business.promo_headline,
    business.promo_details,
    business.category?.name ? `${business.category.name} in ${location}.` : location,
    street || location ? `Address: ${[street, location].filter(Boolean).join(", ")}.` : null,
    business.hours ? `Hours: ${business.hours}.` : null,
  ]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ");

  return buildMetadata({
    title: `${business.name} in ${location}`,
    description:
      excerpt(content, 160) ||
      `${business.name} is listed in ${location}. Find contact details, reviews, and local business information on Philippines Cities.`,
    path,
    image: primaryBusinessPhoto(business.photos)?.url ?? business.logo_url,
    tags: [business.category.name, business.city.name, "business directory"],
  });
}

async function BusinessStructuredData({ params }: MetadataProps) {
  const slug = await resolveSlug(params);
  const business = await loadBusiness(slug);
  if (!business) return null;

  const path = seoPath(slug);
  const schema = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: business.name,
    url: absoluteUrl(path),
    hasMap: businessGoogleMapsUrl(business),
    image: primaryBusinessPhoto(business.photos)?.url ?? business.logo_url ?? undefined,
    description: business.description || undefined,
    telephone: business.phone || undefined,
    email: business.email || undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress:
        [business.address, business.address_line2, business.barangay]
          .filter(Boolean)
          .join(", ") || undefined,
      addressLocality: business.city.name,
      addressRegion: business.city.province || undefined,
      postalCode: business.postal_code || undefined,
      addressCountry: "PH",
    },
    aggregateRating:
      business.review_count > 0
        ? {
            "@type": "AggregateRating",
            ratingValue: business.average_rating,
            reviewCount: business.review_count,
          }
        : undefined,
  };
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      {
        "@type": "ListItem",
        position: 2,
        name: "Business Directory",
        item: absoluteUrl("/businesses"),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: business.city.name,
        item: absoluteUrl(`/cities/${business.city.slug}`),
      },
      {
        "@type": "ListItem",
        position: 4,
        name: business.category.name,
        item: absoluteUrl(
          `/businesses?city_id=${business.city.id}&category_id=${business.category.id}`,
        ),
      },
      { "@type": "ListItem", position: 5, name: business.name, item: absoluteUrl(path) },
    ],
  };

  return <StructuredData data={[schema, breadcrumbs]} />;
}

export default async function BusinessDetailLayout({ children, params }: Props) {
  const slug = await resolveSlug(params);
  const business = await loadBusiness(slug);
  if (!business) notFound();

  return (
    <>
      <DynamicMarker />
      <Suspense>
        <BusinessStructuredData params={params} />
      </Suspense>
      {children}
    </>
  );
}
