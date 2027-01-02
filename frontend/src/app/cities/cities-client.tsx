"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MapPin, Plus, Search } from "lucide-react";
import {
  Alert,
  buttonClass,
  EmptyState,
  inputClass,
  PageLoader,
} from "@/components/ui";
import { PhilippinesMapMotion } from "@/components/philippines-map-motion";
import { cityRegionGroups } from "@/lib/city-tree";
import type { City } from "@/lib/types";

type CitiesClientProps = {
  initialCities: City[];
};

export default function CitiesPage({ initialCities }: CitiesClientProps) {
  const [cities] = useState<City[]>(initialCities);
  const loading = false;
  const error = "";
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term
      ? cities.filter((city) =>
          [city.name, city.province ?? "", city.region ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
      : cities;
    return cityRegionGroups(filtered);
  }, [cities, query]);

  return (
    <div>
      <section className="relative isolate overflow-hidden border-b border-stone-200 bg-white">
        <div className="pointer-events-none absolute right-0 top-1/2 hidden h-[24rem] w-[22rem] -translate-y-1/2 xl:right-8 xl:block">
          <div className="h-full w-full overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 shadow-lg">
            <PhilippinesMapMotion className="h-full w-full" />
          </div>
        </div>
        <div className="relative mx-auto max-w-6xl px-4 py-12 xl:pr-[24rem]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Philippine business directory
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                Cities
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Browse businesses by the city they call home. Listings are grouped by
                region, province, and city so you can plan around where you are.
              </p>
            </div>
            <Link
              href="/dashboard/listings/new"
              className={buttonClass("primary", "sm", "shrink-0")}
            >
              <Plus className="h-4 w-4" />
              Add your business
            </Link>
          </div>
          <div className="relative mt-6 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={`${inputClass} pl-9`}
              placeholder="Search a city, province, or region"
              aria-label="Search cities"
            />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        {error ? (
          <div className="mb-6">
            <Alert>{error}</Alert>
          </div>
        ) : null}

        {loading ? (
          <PageLoader label="Loading cities…" />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-5 w-5" />}
            title="No cities found"
            description={
              query
                ? "Try a different search term."
                : "An admin needs to add cities before listings can be created."
            }
          />
        ) : (
          <div className="space-y-8">
            {groups.map((regionGroup) => (
              <div
                key={regionGroup.region}
                className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <h2 className="text-base font-semibold text-slate-900">
                    {regionGroup.region}
                  </h2>
                  <span className="text-xs text-slate-400">
                    {regionGroup.provinces.length} prov
                    {regionGroup.provinces.length === 1 ? "ince" : "inces"}
                  </span>
                </div>
                <div className="mt-5 space-y-5">
                  {regionGroup.provinces.map((provinceGroup) => (
                    <div key={`${regionGroup.region}-${provinceGroup.province}`}>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {provinceGroup.province}
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {provinceGroup.items.map((city) => (
                          <div
                            key={city.id}
                            className="group rounded-xl border border-stone-200 transition hover:border-emerald-200 hover:bg-emerald-50/50"
                          >
                            <Link
                              href={`/cities/${city.slug}`}
                              className="block px-4 pt-2.5"
                            >
                              <span className="block text-sm font-medium text-slate-700 group-hover:text-emerald-700">
                                {city.name}
                              </span>
                            </Link>
                            <div className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-1">
                              <Link
                                href={`/cities/${city.slug}#news`}
                                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                              >
                                News &amp; events
                              </Link>
                              <Link
                                href={`/dashboard/listings/new?city_id=${city.id}`}
                                className="text-xs font-medium text-slate-500 hover:text-emerald-700"
                              >
                                Add business
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
