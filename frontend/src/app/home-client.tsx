"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  Store,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { AdSlot } from "@/components/adsense";
import { PhilippinesMapMotion } from "@/components/philippines-map-motion";
import { CategoryIcon } from "@/components/category-icon";
import { BusinessCard } from "@/components/business-card";
import {
  accentFor,
  Alert,
  buttonClass,
  SkeletonCard,
} from "@/components/ui";
import { categoryDescendants, categoryPath } from "@/lib/category-tree";
import type { Business, BusinessList, Category, City, CityMapLink } from "@/lib/types";

type HomeClientProps = {
  initialCategories: Category[];
  initialCities: City[];
  mapLinks: CityMapLink[];
  initialBusinessList: BusinessList;
  bannerUrl?: string | null;
};

export default function HomePage({
  initialCategories,
  initialCities,
  mapLinks,
  initialBusinessList,
  bannerUrl,
}: HomeClientProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [categories] = useState<Category[]>(initialCategories);
  const [cities] = useState<City[]>(initialCities);
  const [featured] = useState<Business[]>(initialBusinessList.items);
  const [total] = useState(initialBusinessList.total);
  const loading = false;
  const error = "";
  const [query, setQuery] = useState("");

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    router.push(term ? `/businesses?search=${encodeURIComponent(term)}` : "/businesses");
  }

  return (
    <div>
      <section
        className="relative isolate overflow-hidden bg-emerald-950 bg-cover bg-center text-white"
        style={{ backgroundImage: `url('${(bannerUrl || "/hero-philippines.svg").replace(/'/g, "\\'")}')` }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-emerald-950/90 via-emerald-950/45 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/70 via-transparent to-emerald-950/20" />
        <div className="absolute right-0 top-1/2 hidden h-[34rem] w-[30rem] -translate-y-1/2 opacity-90 lg:block xl:right-8">
          <PhilippinesMapMotion
            links={mapLinks}
            className="h-full w-full drop-shadow-[0_0_40px_rgba(94,234,212,0.25)]"
          />
        </div>
        <div className="relative mx-auto flex min-h-[30rem] max-w-6xl items-center px-4 py-20 sm:py-24">
          <div className="w-full">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-emerald-50 backdrop-blur">
              <MapPin className="h-3.5 w-3.5" />
              The Philippine business directory
            </span>
            <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Find local businesses that make the Philippines feel like home.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-emerald-50/90 sm:text-lg">
              Browse restaurants, hotels, shops, and services by category and city.
              Business owners can claim their listing, upload photos, and keep it
              current.
            </p>

            <form
              onSubmit={handleSearch}
              className="mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-lg sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full rounded-xl border-0 bg-transparent py-3 pl-10 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  placeholder="Search businesses, services, or places"
                  aria-label="Search businesses"
                />
              </div>
              <button type="submit" className={buttonClass("primary")}>
                Search
              </button>
            </form>

            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-emerald-50/80">
              <span className="inline-flex items-center gap-2">
                <Store className="h-4 w-4" />
                {loading ? "—" : total} listings
              </span>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                {loading ? "—" : categories.length} categories
              </span>
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                {loading ? "—" : cities.length} cities
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Browse by category
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Start with what you need, then narrow it down by city.
            </p>
          </div>
          <Link
            href="/categories"
            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            All categories
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {loading
            ? Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="h-36 animate-pulse rounded-2xl border border-stone-200 bg-white"
                />
              ))
            : categories
                .filter((category) => category.parent_id === null)
                .slice(0, 6)
                .map((parent) => {
                  const accent = accentFor(parent.id);
                  const children = categoryDescendants(categories, parent.id);
                  return (
                    <div
                      key={parent.id}
                      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-emerald-200 hover:shadow-md"
                    >
                      <div className="flex items-start gap-3">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accent.tile}`}>
                          <CategoryIcon slug={parent.slug} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <Link href={`/categories/${parent.slug}`} className="block truncate text-sm font-semibold text-slate-900 hover:text-emerald-700">
                            {parent.name}
                          </Link>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                            {parent.description ?? "Explore local listings"}
                          </p>
                        </div>
                      </div>
                      {children.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {children.slice(0, 5).map((child) => (
                            <Link
                              key={child.id}
                              href={`/categories/${child.slug}`}
                              className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-emerald-200 hover:bg-white hover:text-emerald-700"
                            >
                              {categoryPath(categories, child, " › ").replace(`${parent.name} › `, "")}
                            </Link>
                          ))}
                          {children.length > 5 ? (
                            <Link
                              href={`/categories/${parent.slug}`}
                              className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                            >
                              +{children.length - 5} more
                            </Link>
                          ) : null}
                        </div>
                      ) : (
                        <div className="mt-3">
                          <Link href={`/categories/${parent.slug}`} className="text-xs font-medium text-emerald-700 hover:text-emerald-800">
                            Browse listings →
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                })}
        </div>
      </section>

      <section className="border-y border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                Featured listings
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                A few of the businesses in the directory right now.
              </p>
            </div>
            <Link
              href="/businesses"
              className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              See all businesses
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {error ? (
            <div className="mt-6">
              <Alert>{error}</Alert>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {loading
              ? Array.from({ length: 6 }).map((_, index) => (
                  <SkeletonCard key={index} />
                ))
              : featured.map((business) => (
                  <BusinessCard key={business.id} business={business} />
                ))}
          </div>

          {!loading && featured.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                No approved listings yet.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Be the first to add a business to the directory.
              </p>
              <Link
                href="/dashboard/listings/new"
                className={buttonClass("primary", "sm", "mt-4")}
              >
                Add a listing
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-2">
        <AdSlot
          slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME}
          kind="header"
          minHeight={140}
        />
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Explore by city
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Supporting local starts with knowing what is nearby.
            </p>
          </div>
          <Link
            href="/cities"
            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            View all cities
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {loading
            ? Array.from({ length: 10 }).map((_, index) => (
                <div
                  key={index}
                  className="h-9 w-28 animate-pulse rounded-full bg-stone-200"
                />
              ))
            : cities.slice(0, 12).map((city) => (
                <Link
                  key={city.id}
                  href={`/cities/${city.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-sm transition hover:border-emerald-200 hover:text-emerald-700"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {city.name}
                </Link>
              ))}
        </div>
      </section>

      <section className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            How Philippines Cities works
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: <Search className="h-5 w-5" />,
                title: "Search the directory",
                body: "Filter by category and city to find the businesses you need, wherever you are in the Philippines.",
              },
              {
                icon: <ShieldCheck className="h-5 w-5" />,
                title: "Claim your listing",
                body: "Business owners request access to an existing listing. An admin verifies every claim before ownership is transferred.",
              },
              {
                icon: <Star className="h-5 w-5" />,
                title: "Build trust with reviews",
                body: "Registered users can leave one review per business, helping the whole community make better choices.",
              },
            ].map((step, index) => (
              <div
                key={step.title}
                className="rounded-2xl border border-stone-200 bg-stone-50 p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    {step.icon}
                  </span>
                  <span className="text-xs font-semibold text-stone-400">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-700 px-6 py-12 text-white sm:px-12">
          <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-amber-300/10 blur-2xl" />
          <div className="relative max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Own a business? Make sure customers can find you.
            </h2>
            <p className="mt-3 text-sm leading-6 text-emerald-100/90 sm:text-base">
              Add your listing or claim an existing one. Keep your contact
              details, hours, and story up to date — all in one place.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href={user ? "/dashboard/listings/new" : "/register"}
                className={buttonClass(
                  "primary",
                  "md",
                  "bg-white text-emerald-800 hover:bg-emerald-50",
                )}
              >
                {user ? "Add a listing" : "Create a free account"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={user ? "/dashboard" : "/businesses"}
                className={buttonClass(
                  "secondary",
                  "md",
                  "border-white/30 bg-transparent text-white hover:border-white hover:bg-white/10 hover:text-white",
                )}
              >
                {user ? "Go to dashboard" : "Browse the directory"}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
