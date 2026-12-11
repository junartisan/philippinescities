import Link from "next/link";
import { ArrowRight, Wrench } from "lucide-react";
import { ServiceDirectorySearch } from "@/components/marketplace/service-directory-search";
import { StructuredData } from "@/components/structured-data";
import { absoluteUrl, buildMetadata, SITE_NAME } from "@/lib/seo";
import {
  serviceDirectoryItemCount,
  serviceDirectoryPillars,
} from "@/lib/service-directory";

export const metadata = buildMetadata({
  title: `Personal Services Directory - ${SITE_NAME}`,
  description:
    "Find trusted personal services in the Philippines: home repair, household care, health and wellness, transport, coaching, tech help, legal milestones, and specialty repairs.",
  path: "/services",
  keywords: [
    "personal services Philippines",
    "home services",
    "handyman Philippines",
    "wellness services",
    "local services directory",
  ],
  absoluteTitle: true,
});

function searchHref(pillarSlug: string, search: string): string {
  return `/services/${pillarSlug}?q=${encodeURIComponent(search)}`;
}

export default function ServicesPage() {
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Personal Services Directory",
    itemListElement: serviceDirectoryPillars.map((pillar, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: pillar.title,
      url: absoluteUrl(`/services/${pillar.slug}`),
    })),
  };

  return (
    <>
      <StructuredData data={itemList} />
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            For individuals
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Personal Services Directory
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            The 8 universal personal service pillars for individuals in the
            Philippines. Search the service cards people have listed by keyword,
            city, and service to find the right local provider.
          </p>
          <ServiceDirectorySearch />
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/services/account"
              className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Offer a service
            </Link>
            <p className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 px-4 py-2 text-sm text-slate-600">
              <Wrench className="h-4 w-4 text-emerald-700" />
              {serviceDirectoryPillars.length} pillars · {serviceDirectoryItemCount} services
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              Browse all 8 pillars
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Every service in the personal services directory, grouped by pillar.
            </p>
          </div>
          <Link
            href="/services/account"
            className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Manage my service account →
          </Link>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {serviceDirectoryPillars.map((pillar) => (
            <article
              key={pillar.slug}
              id={pillar.slug}
              className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-sm font-bold text-emerald-700">
                  {pillar.number}
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Pillar {pillar.number}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
                    {pillar.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {pillar.description}
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                {pillar.groups.map((group) => (
                  <div key={group.title}>
                    <h3 className="text-sm font-semibold text-slate-800">
                      {group.title}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {group.items.map((service) => (
                        <Link
                          key={service.name}
                          href={searchHref(pillar.slug, service.search)}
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

              <Link
                href={`/services/${pillar.slug}`}
                className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                View {pillar.shortTitle} category
                <ArrowRight className="h-4 w-4" />
              </Link>
            </article>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Looking for a specific city?
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Use the business directory to combine a service search with a city
            filter, or browse categories and cities directly.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
            <Link href="/businesses" className="text-emerald-700 hover:text-emerald-800">
              Business directory →
            </Link>
            <Link href="/cities" className="text-emerald-700 hover:text-emerald-800">
              Browse cities →
            </Link>
            <Link href="/categories" className="text-emerald-700 hover:text-emerald-800">
              Browse categories →
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
