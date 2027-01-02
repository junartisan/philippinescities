"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search } from "lucide-react";
import { buttonClass, selectClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  flattenCategories,
  type MarketplaceLocation,
  type ServiceCategory,
} from "@/lib/marketplace";

export function ServiceFinder() {
  const router = useRouter();
  const [cities, setCities] = useState<MarketplaceLocation[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api<MarketplaceLocation[]>("/api/v1/locations/cities?limit=100", { auth: false }),
      api<ServiceCategory[]>("/api/v1/catalog", { auth: false }),
    ])
      .then(([cityItems, categoryItems]) => {
        if (cancelled) return;
        setCities(cityItems);
        setCategories(flattenCategories(categoryItems));
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.name.localeCompare(b.name)),
    [categories],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!city || !category) {
      setError("Choose both a city and a service category.");
      return;
    }
    router.push(`/services/${city}/${category}`);
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
            <MapPin className="h-4 w-4 text-emerald-700" />
            City
          </label>
          <select
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className={selectClass}
            disabled={loading}
          >
            <option value="">Select a city</option>
            {(() => {
              const sorted = [...cities].sort((a, b) => {
                const r = (a.region ?? "Other regions").localeCompare(b.region ?? "Other regions");
                if (r !== 0) return r;
                const p = (a.province ?? "Other locations").localeCompare(b.province ?? "Other locations");
                if (p !== 0) return p;
                return a.name.localeCompare(b.name);
              });
              const hasGroups = sorted.some((c) => c.region || c.province);
              if (!hasGroups) return sorted.map((item) => <option key={item.psgc_code} value={item.slug}>{item.name}</option>);
              const groups = new Map<string, Map<string, typeof sorted>>();
              for (const item of sorted) {
                const region = item.region?.trim() || "Other regions";
                const province = item.province?.trim() || "Other locations";
                const provinces = groups.get(region) ?? new Map();
                provinces.set(province, [...(provinces.get(province) ?? []), item]);
                groups.set(region, provinces);
              }
              return Array.from(groups.entries()).map(([region, provinces]) =>
                Array.from(provinces.entries()).map(([province, items]) => (
                  <optgroup key={`${region}-${province}`} label={region === "Other regions" ? province : `${region} — ${province}`}>
                    {items.map((item) => <option key={item.psgc_code} value={item.slug}>{item.name}</option>)}
                  </optgroup>
                )),
              );
            })()}
          </select>
        </div>
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
            <Search className="h-4 w-4 text-emerald-700" />
            Service
          </label>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className={selectClass}
            disabled={loading}
          >
            <option value="">Select a service</option>
            {sortedCategories.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            className={buttonClass("primary", "md", "w-full md:w-auto")}
            disabled={loading}
          >
            <Search className="h-4 w-4" />
            {loading ? "Loading…" : "Find providers"}
          </button>
        </div>
      </div>
      {error ? (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      ) : null}
      <p className="mt-3 text-xs text-slate-500">
        Search is city-first. If fewer than 3 local providers are available, the
        marketplace automatically shows nearby and remote options.
      </p>
    </form>
  );
}
