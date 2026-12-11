"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, MapPin } from "lucide-react";
import { ProviderCard } from "@/components/marketplace/provider-card";
import { buttonClass, selectClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  fulfillmentLabels,
  type FulfillmentMode,
  type MarketplaceLocation,
  type ServiceCategory,
  type ServiceSearchResponse,
} from "@/lib/marketplace";

export function ServiceResults({
  city,
  category,
  initialResult,
}: {
  city: MarketplaceLocation;
  category: ServiceCategory;
  initialResult: ServiceSearchResponse | null;
}) {
  const [result, setResult] = useState<ServiceSearchResponse | null>(initialResult);
  const [mode, setMode] = useState<FulfillmentMode | "">(
    initialResult?.fulfillment_filter ?? "",
  );
  const [loading, setLoading] = useState(!initialResult);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const suffix = mode ? `?fulfillment_mode=${mode}` : "";
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await api<ServiceSearchResponse>(
          `/api/v1/cities/${city.slug}/services/${category.slug}${suffix}`,
          { auth: false },
        );
        if (!cancelled) setResult(data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [city.slug, category.slug, mode]);

  const local = result?.local_providers ?? [];
  const fallback = result?.fallback_providers ?? [];

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            {[city.name, city.province].filter(Boolean).join(", ")}
          </span>
          <span className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
            {local.length + fallback.length} provider{local.length + fallback.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="fulfillment-filter" className="text-sm font-medium text-slate-700">
            Mode
          </label>
          <select
            id="fulfillment-filter"
            value={mode}
            onChange={(event) => setMode(event.target.value as FulfillmentMode | "")}
            className={selectClass}
          >
            <option value="">All modes</option>
            {category.allowed_fulfillment_modes.map((item) => (
              <option key={item} value={item}>
                {fulfillmentLabels[item]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="mt-10 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading providers…
        </div>
      ) : null}

      {result?.fallback_reason ? (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{result.fallback_reason}</p>
        </div>
      ) : null}

      {local.length > 0 ? (
        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Local providers
          </h2>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {local.map((card) => (
              <ProviderCard key={card.id} card={card} />
            ))}
          </div>
        </div>
      ) : null}

      {fallback.length > 0 ? (
        <div className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Nearby & remote options
          </h2>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {fallback.map((card) => (
              <ProviderCard key={card.id} card={card} />
            ))}
          </div>
        </div>
      ) : null}

      {!loading && local.length === 0 && fallback.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h2 className="text-lg font-semibold text-slate-900">
            No providers are listed for this service yet.
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
            If you offer {category.name.toLowerCase()} in {city.name}, publish a
            service card and be the first local option customers see.
          </p>
          <Link href="/services/account" className={buttonClass("primary", "md", "mt-5")}>
            Create a provider profile
          </Link>
        </div>
      ) : null}
    </section>
  );
}
