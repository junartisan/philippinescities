import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { DynamicMarker } from "@/components/dynamic-marker";
import { StructuredData } from "@/components/structured-data";
import { absoluteUrl, buildMetadata, SITE_NAME } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { Category } from "@/lib/types";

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
  return `/categories/${slug}`;
}

async function loadCategory(slug: string): Promise<Category | null> {
  return fetchSeoData<Category>(
    `/api/categories/slug/${encodeURIComponent(slug)}`,
  );
}

export async function generateMetadata({ params }: MetadataProps): Promise<Metadata> {
  const slug = await resolveSlug(params);
  const category = await loadCategory(slug);

  if (!category) notFound();

  const path = seoPath(category.slug);
  const description =
    category.description ??
    `Browse approved ${category.name.toLowerCase()} businesses across the Philippines. Find contact details, addresses, and local listings.`;

  return buildMetadata({
    title: `${category.name} Business Directory - ${SITE_NAME}`,
    description,
    path,
    keywords: [
      category.name,
      `${category.name} businesses`,
      `${category.name} Philippines`,
      "business directory",
    ],
    absoluteTitle: true,
  });
}

async function CategoryStructuredData({ params }: MetadataProps) {
  const slug = await resolveSlug(params);
  const category = await loadCategory(slug);
  if (!category) return null;

  const path = seoPath(category.slug);
  const schema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${category.name} Business Directory`,
    description:
      category.description ??
      `Business listings in the ${category.name} category across the Philippines.`,
    url: absoluteUrl(path),
    inLanguage: "en-PH",
    isPartOf: {
      "@type": "WebSite",
      name: "Philippines Cities",
      url: absoluteUrl("/"),
    },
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
        name: "All categories",
        item: absoluteUrl("/categories"),
      },
      {
        "@type": "ListItem",
        position: 4,
        name: category.name,
        item: absoluteUrl(path),
      },
    ],
  };

  return <StructuredData data={[schema, breadcrumbs]} />;
}

export default async function CategoryDetailLayout({ children, params }: Props) {
  const slug = await resolveSlug(params);
  const category = await loadCategory(slug);
  if (!category) notFound();

  return (
    <>
      <DynamicMarker />
      <Suspense>
        <CategoryStructuredData params={params} />
      </Suspense>
      {children}
    </>
  );
}
