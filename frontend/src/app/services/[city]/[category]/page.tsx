import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { StructuredData } from "@/components/structured-data";
import { absoluteUrl, buildMetadata, SITE_NAME } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type {
  MarketplaceLocation,
  ServiceCategory,
  ServiceSearchResponse,
} from "@/lib/marketplace";
import { ServiceResults } from "./service-results";

type Props = {
  params: Promise<{ city: string; category: string }>;
};

async function loadPageData(citySlug: string, categorySlug: string) {
  const [city, category, result] = await Promise.all([
    fetchSeoData<MarketplaceLocation>(
      `/api/v1/locations/cities/${encodeURIComponent(citySlug)}`,
    ),
    fetchSeoData<ServiceCategory>(
      `/api/v1/catalog/categories/${encodeURIComponent(categorySlug)}`,
    ),
    fetchSeoData<ServiceSearchResponse>(
      `/api/v1/cities/${encodeURIComponent(citySlug)}/services/${encodeURIComponent(categorySlug)}`,
    ),
  ]);
  return { city, category, result };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: citySlug, category: categorySlug } = await params;
  const { city, category } = await loadPageData(citySlug, categorySlug);
  if (!city || !category) notFound();
  const cityLabel = [city.name, city.province].filter(Boolean).join(", ");
  const description =
    category.description ||
    `Find trusted ${category.name.toLowerCase()} providers in ${cityLabel}. Compare local options, verified credentials, and booking modes.`;

  return buildMetadata({
    title: `${category.name} in ${cityLabel} - ${SITE_NAME}`,
    description,
    path: `/services/${city.slug}/${category.slug}`,
    keywords: [
      category.name,
      `${category.name} ${city.name}`,
      `${category.name} ${city.province ?? "Philippines"}`,
      "local services",
      "service booking",
    ],
    absoluteTitle: true,
  });
}

export default async function ServiceCityCategoryPage({ params }: Props) {
  const { city: citySlug, category: categorySlug } = await params;
  const { city, category, result } = await loadPageData(citySlug, categorySlug);
  if (!city || !category) notFound();

  const path = `/services/${city.slug}/${category.slug}`;
  const cityLabel = [city.name, city.province].filter(Boolean).join(", ");
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${category.name} in ${cityLabel}`,
    description:
      category.description ||
      `Local ${category.name.toLowerCase()} providers in ${cityLabel}.`,
    url: absoluteUrl(path),
    inLanguage: "en-PH",
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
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
        name: "Personal services",
        item: absoluteUrl("/services"),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: city.name,
        item: absoluteUrl(`/services?city=${city.slug}`),
      },
      {
        "@type": "ListItem",
        position: 4,
        name: category.name,
        item: absoluteUrl(path),
      },
    ],
  };

  return (
    <>
      <StructuredData data={[collectionSchema, breadcrumbs]} />
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <nav className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Link href="/services" className="hover:text-emerald-700">
              Personal services
            </Link>
            <span>/</span>
            <span>{cityLabel}</span>
            <span>/</span>
            <span className="font-medium text-slate-700">{category.name}</span>
          </nav>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Local service marketplace
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            {category.name} in {cityLabel}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            {category.description ||
              `Compare trusted ${category.name.toLowerCase()} providers in ${cityLabel}. Local providers appear first, followed by nearby or remote options when coverage is thin.`}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/services/account"
              className="inline-flex items-center rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Offer this service
            </Link>
            <Link
              href="/services"
              className="inline-flex items-center rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
            >
              Change city or service
            </Link>
          </div>
        </div>
      </section>
      <ServiceResults
        city={city}
        category={category}
        initialResult={result}
      />
    </>
  );
}
