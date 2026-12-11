"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { ProviderCard } from "@/components/marketplace/provider-card";
import { SearchableSelect, type SearchableOption } from "@/components/searchable-select";
import { buttonClass, inputClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  flattenCategories,
  type MarketplaceLocation,
  type ServiceCard,
  type ServiceCategory,
} from "@/lib/marketplace";
import { cn } from "@/lib/utils";

export function ServiceDirectorySearch() {
  const router = useRouter();
  const [cities, setCities] = useState<MarketplaceLocation[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [formError, setFormError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ServiceCard[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api<MarketplaceLocation[]>("/api/v1/locations/cities?limit=100", {
        auth: false,
      }),
      api<ServiceCategory[]>("/api/v1/catalog", { auth: false }),
    ])
      .then(([cityItems, categoryItems]) => {
        if (cancelled) return;
        setCities(cityItems);
        setCategories(flattenCategories(categoryItems));
      })
      .catch((err) => {
        if (!cancelled) setFormError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const trimmed = query.trim();
    const handle = window.setTimeout(() => {
      if (cancelled) return;
      if (trimmed.length < 2) {
        setResults([]);
        setSearching(false);
        setSearchError("");
        return;
      }
      setSearching(true);
      setSearchError("");
      const params = new URLSearchParams({ q: trimmed });
      if (city) params.set("city", city);
      if (category) params.set("category", category);
      void api<ServiceCard[]>(`/api/v1/service-cards?${params.toString()}`, {
        auth: false,
      })
        .then((items) => {
          if (!cancelled) setResults(items);
        })
        .catch((err) => {
          if (!cancelled) setSearchError(errorMessage(err));
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, city, category]);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.name.localeCompare(b.name)),
    [categories],
  );

  const cityOptions = useMemo<SearchableOption[]>(
    () =>
      cities.map((item) => ({
        value: item.slug,
        label: [item.name, item.province].filter(Boolean).join(", "),
      })),
    [cities],
  );

  const serviceOptions = useMemo<SearchableOption[]>(
    () =>
      sortedCategories.map((item) => ({
        value: item.slug,
        label: item.name,
      })),
    [sortedCategories],
  );

  const selectedCity = cities.find((item) => item.slug === city);
  const trimmedQuery = query.trim();

  function submitProviders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!city || !category) {
      setFormError("Choose both a city and a service to find providers.");
      return;
    }
    router.push(`/services/${city}/${category}`);
  }

  return (
    <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <form onSubmit={submitProviders}>
        <p className="text-sm font-semibold text-slate-800">
          Find providers by city and service
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <div>
            <label
              htmlFor="service-search-city"
              className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
            >
              <MapPin className="h-4 w-4 text-emerald-700" />
              City
            </label>
            <SearchableSelect
              id="service-search-city"
              value={city}
              onChange={setCity}
              options={cityOptions}
              placeholder="Type a city, e.g. Quezon City"
              disabled={optionsLoading}
              emptyLabel="No cities match your search"
            />
          </div>
          <div>
            <label
              htmlFor="service-search-category"
              className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
            >
              <Search className="h-4 w-4 text-emerald-700" />
              Service
            </label>
            <SearchableSelect
              id="service-search-category"
              value={category}
              onChange={setCategory}
              options={serviceOptions}
              placeholder="Type a service, e.g. Plumber"
              disabled={optionsLoading}
              emptyLabel="No services match your search"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className={buttonClass("primary", "md", "w-full md:w-auto")}
              disabled={optionsLoading}
            >
              <Search className="h-4 w-4" />
              {optionsLoading ? "Loading…" : "Search providers"}
            </button>
          </div>
        </div>
        {formError ? (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {formError}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-slate-500">
          Local providers appear first. If fewer than 3 are available, nearby and
          remote options are shown automatically.
        </p>
      </form>

      <div className="my-5 border-t border-stone-200" />

      <label
        htmlFor="service-directory-search"
        className="text-sm font-semibold text-slate-800"
      >
        Search listed service cards
      </label>
      <div className="relative mt-2">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id="service-directory-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Try plumber, tutor, aircon cleaning, massage…"
          className={cn(inputClass, "pl-10 pr-24")}
          autoComplete="off"
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-slate-500 hover:bg-stone-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          ) : (
            <span className="pr-2 text-xs text-slate-400">Live listings</span>
          )}
        </div>
      </div>

      {!trimmedQuery ? (
        <p className="mt-3 text-xs text-slate-500">
          Searches the service cards people have listed in the personal services
          directory — not the business directory. Add a city or service above to
          narrow the results.
        </p>
      ) : null}

      {searchError ? (
        <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {searchError}
        </p>
      ) : null}

      {searching ? (
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Searching listed service cards…
        </p>
      ) : null}

      {!searching &&
      trimmedQuery.length >= 2 &&
      !searchError &&
      results.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-slate-600">
          No service cards match “{trimmedQuery}”
          {selectedCity ? ` in ${selectedCity.name}` : ""} yet.{" "}
          <Link
            href="/services/account"
            className="font-semibold text-emerald-700 hover:text-emerald-800"
          >
            List your service
          </Link>{" "}
          to be the first option here.
        </div>
      ) : null}

      {results.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {results.length} service card{results.length === 1 ? "" : "s"}
            {selectedCity
              ? ` · showing ${selectedCity.name} first`
              : " · nationwide"}
          </p>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {results.map((card) => (
              <ProviderCard key={card.id} card={card} compact />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
