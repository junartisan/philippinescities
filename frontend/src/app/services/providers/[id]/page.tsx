import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Badge, Avatar } from "@/components/ui";
import { ProviderCard } from "@/components/marketplace/provider-card";
import { StructuredData } from "@/components/structured-data";
import { absoluteUrl, buildMetadata, SITE_NAME } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import {
  profileName,
  verificationLabels,
  type ProviderProfile,
} from "@/lib/marketplace";

type Props = {
  params: Promise<{ id: string }>;
};

async function loadProvider(id: string): Promise<ProviderProfile | null> {
  return fetchSeoData<ProviderProfile>(`/api/v1/providers/${encodeURIComponent(id)}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const provider = await loadProvider(id);
  if (!provider) notFound();
  const name = profileName(provider);
  const city = [provider.primary_city, provider.province].filter(Boolean).join(", ");
  const description = `${name} offers local services${city ? ` in ${city}` : ""} on ${SITE_NAME}. View credentials, service cards, and booking options.`;
  return buildMetadata({
    title: `${name} — Service Provider - ${SITE_NAME}`,
    description,
    path: `/services/providers/${provider.user_id}`,
    keywords: [name, "service provider", city || "Philippines", "local services"],
    absoluteTitle: true,
  });
}

export default async function ProviderProfilePage({ params }: Props) {
  const { id } = await params;
  const provider = await loadProvider(id);
  if (!provider) notFound();
  const name = profileName(provider);
  const city = [provider.primary_city, provider.province].filter(Boolean).join(", ");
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
        name,
        item: absoluteUrl(`/services/providers/${provider.user_id}`),
      },
    ],
  };
  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name,
    url: absoluteUrl(`/services/providers/${provider.user_id}`),
    ...(city ? { address: { "@type": "PostalAddress", addressLocality: provider.primary_city, addressRegion: provider.province } } : {}),
  };

  return (
    <>
      <StructuredData data={[breadcrumbs, personSchema]} />
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <nav className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Link href="/services" className="hover:text-emerald-700">
              Personal services
            </Link>
            <span>/</span>
            <span>Provider profile</span>
          </nav>
          <div className="mt-6 flex flex-wrap items-start gap-5">
            <Avatar
              name={name}
              seed={provider.user_id}
              url={provider.avatar_url}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Service provider
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
                {name}
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                {[city, provider.barangay].filter(Boolean).join(" · ") || "Philippines"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {provider.is_provider_active ? (
                  <Badge tone="emerald">Accepting bookings</Badge>
                ) : null}
                {provider.verifications.map((verification) => (
                  <Badge key={verification.id} tone="sky">
                    {verificationLabels[verification.type]}
                  </Badge>
                ))}
              </div>
              {provider.review_summary.review_count > 0 ? (
                <p className="mt-4 text-sm font-medium text-slate-700">
                  ⭐ {provider.review_summary.overall?.toFixed(2)} from{" "}
                  {provider.review_summary.review_count} structured review
                  {provider.review_summary.review_count === 1 ? "" : "s"}
                </p>
              ) : (
                <p className="mt-4 text-sm text-slate-500">No reviews yet.</p>
              )}
            </div>
          </div>
          {provider.landmark_note ? (
            <p className="mt-5 max-w-3xl text-sm leading-6 text-slate-600">
              {provider.landmark_note}
            </p>
          ) : null}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Service cards
        </h2>
        {provider.service_cards.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-stone-200 bg-white p-6 text-sm text-slate-500">
            This provider has not published an active service card yet.
          </p>
        ) : (
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {provider.service_cards.map((card) => (
              <ProviderCard key={card.id} card={card} compact />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
