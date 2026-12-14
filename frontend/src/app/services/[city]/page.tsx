import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, Sparkles, Wrench } from "lucide-react";
import { ProviderCard } from "@/components/marketplace/provider-card";
import { StructuredData } from "@/components/structured-data";
import { absoluteUrl, buildMetadata, SITE_NAME } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import { serviceDirectoryPillars } from "@/lib/service-directory";
import type { ServiceCard, ServiceCategory } from "@/lib/marketplace";

type Props = {
  params: Promise<{ city: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

async function loadCategory(slug: string, query: string) {
  const params = new URLSearchParams({ category: slug, limit: "12" });
  if (query) params.set("q", query);
  const [category, cards] = await Promise.all([
    fetchSeoData<ServiceCategory>(
      `/api/v1/catalog/categories/${encodeURIComponent(slug)}`,
    ),
    fetchSeoData<ServiceCard[]>(`/api/v1/service-cards?${params.toString()}`),
  ]);
  return { category, cards: cards ?? [] };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const { category } = await loadCategory(slug, "");
  if (!category) notFound();

  return buildMetadata({
    title: `${category.name} - Personal Services - ${SITE_NAME}`,
    description:
      category.description ||
      `Browse trusted ${category.name.toLowerCase()} providers across the Philippines, compare credentials, and book the service you need.`,
    path: `/services/${category.slug}`,
    keywords: [
      category.name,
      `${category.name} Philippines`,
      "personal services",
      "local providers",
      "service booking",
    ],
    absoluteTitle: true,
  });
}

export default async function ServiceCategoryPage({
  params,
  searchParams,
}: Props) {
  const { city: slug } = await params;
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 120) : "";
  const { category, cards } = await loadCategory(slug, query);
  if (!category) notFound();

  const pillar = serviceDirectoryPillars.find(
    (item) => item.slug === category.slug,
  );
  const path = `/services/${category.slug}`;
  const description =
    category.description ||
    pillar?.description ||
    `Find trusted ${category.name.toLowerCase()} providers across the Philippines.`;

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
        name: category.name,
        item: absoluteUrl(path),
      },
    ],
  };

  return (
    <>
      <StructuredData data={breadcrumbs} />
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <nav className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Link href="/services" className="hover:text-emerald-700">
              Personal services
            </Link>
            <span>/</span>
            <span className="font-medium text-slate-700">{category.name}</span>
          </nav>
          <p className="mt-5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            {pillar ? `Pillar ${pillar.number}` : "Personal service category"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            {category.name}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            {description}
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
              className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:text-emerald-700"
            >
              <Wrench className="h-4 w-4 text-emerald-700" />
              All personal services
            </Link>
          </div>

          {category.children.length > 0 ? (
            <div className="mt-6 flex flex-wrap gap-2">
              {category.children.map((child) => (
                <Link
                  key={child.id}
                  href={`/services/${child.slug}`}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  {child.name}
                  <ArrowRight className="h-3 w-3 opacity-60" />
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              {query
                ? `Providers matching “${query}”`
                : `Providers offering ${category.name.toLowerCase()}`}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {cards.length > 0
                ? `${cards.length} live service card${cards.length === 1 ? "" : "s"} available now.`
                : "No live service cards in this category yet."}
              {query ? (
                <>
                  {" "}
                  <Link
                    href={`/services/${category.slug}`}
                    className="font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Clear search
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <Link
            href="/services"
            className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Browse all services →
          </Link>
        </div>

        {cards.length > 0 ? (
          <div className="grid gap-5 lg:grid-cols-2">
            {cards.map((card) => (
              <ProviderCard key={card.id} card={card} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
            <Wrench className="mx-auto h-8 w-8 text-emerald-700" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Be the first provider here
            </h3>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
              Publish a service card for {category.name.toLowerCase()} and reach
              customers searching this category.
            </p>
            <Link
              href="/services/account"
              className="mt-5 inline-flex items-center rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Publish a service card
            </Link>
          </div>
        )}
      </section>

      {pillar ? (
        <section className="border-t border-stone-200 bg-stone-50/60">
          <div className="mx-auto max-w-6xl px-4 py-10">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              What&apos;s included in {pillar.title}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Every service grouped under this pillar.
            </p>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {pillar.groups.map((group) => (
                <div
                  key={group.title}
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                >
                  <h3 className="text-sm font-semibold text-slate-800">
                    {group.title}
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {group.items.map((service) => (
                      <Link
                        key={service.name}
                        href={`/services/${pillar.slug}?q=${encodeURIComponent(service.search)}`}
                        className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                      >
                        {service.name}
                        <ArrowRight className="h-3 w-3 opacity-60" />
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
