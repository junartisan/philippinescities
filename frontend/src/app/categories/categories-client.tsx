"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Shapes } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { PhilippinesMapMotion } from "@/components/philippines-map-motion";
import { accentFor, Alert, Badge, buttonClass, EmptyState, SkeletonCard } from "@/components/ui";
import type { Category } from "@/lib/types";

type CategoriesClientProps = {
  initialCategories: Category[];
};

export default function CategoriesPage({
  initialCategories,
}: CategoriesClientProps) {
  const [categories] = useState<Category[]>(initialCategories);
  const loading = false;
  const error = "";

  const { parents, childrenByParent } = useMemo(() => {
    const byParent = new Map<number, Category[]>();
    for (const category of categories) {
      if (category.parent_id === null) continue;
      const children = byParent.get(category.parent_id) ?? [];
      children.push(category);
      byParent.set(category.parent_id, children);
    }
    for (const children of byParent.values()) {
      children.sort((a, b) => a.name.localeCompare(b.name));
    }
    return {
      parents: categories
        .filter((category) => category.parent_id === null)
        .sort((a, b) => a.name.localeCompare(b.name)),
      childrenByParent: byParent,
    };
  }, [categories]);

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
                Business directory
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                Browse categories
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                Explore {parents.length} industry groups and their specialist
                categories, then narrow the results by city.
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
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        {error ? (
          <div className="mb-6">
            <Alert>{error}</Alert>
          </div>
        ) : null}

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }).map((_, index) => (
              <SkeletonCard key={index} />
            ))}
          </div>
        ) : parents.length === 0 ? (
          <EmptyState
            icon={<Shapes className="h-5 w-5" />}
            title="No categories yet"
            description="An admin needs to create categories before listings can be added."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {parents.map((category) => {
              const accent = accentFor(category.id);
              const children = childrenByParent.get(category.id) ?? [];
              return (
                <article
                  key={category.id}
                  className="flex flex-col rounded-2xl border border-stone-200 bg-white p-6 shadow-sm transition hover:border-emerald-200 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${accent.tile}`}
                    >
                      <CategoryIcon slug={category.slug} className="h-6 w-6" />
                    </span>
                    <Badge tone="stone">
                      {category.business_count} listing
                      {category.business_count === 1 ? "" : "s"}
                    </Badge>
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-slate-900">
                    <Link
                      href={`/categories/${category.slug}`}
                      className="hover:text-emerald-700"
                    >
                      {category.name}
                    </Link>
                  </h2>
                  <p className="mt-1.5 text-sm leading-6 text-slate-500">
                    {category.description ?? "Browse businesses in this category."}
                  </p>

                  {children.length > 0 ? (
                    <div className="mt-4 border-t border-stone-100 pt-4">
                      <div className="flex flex-wrap gap-1.5">
                        {children.slice(0, 8).map((child) => (
                          <Link
                            key={child.id}
                            href={`/categories/${child.slug}`}
                            className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            {child.name}
                          </Link>
                        ))}
                        {children.length > 8 ? (
                          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                            +{children.length - 8} more
                          </span>
                        ) : null}
                      </div>
                      {children
                        .filter((child) => (childrenByParent.get(child.id)?.length ?? 0) > 0)
                        .slice(0, 3)
                        .map((child) => (
                          <div key={child.id} className="mt-2.5 text-xs text-slate-500">
                            <span className="font-medium text-slate-600">{child.name}:</span>{" "}
                            {(childrenByParent.get(child.id) ?? [])
                              .slice(0, 5)
                              .map((grandchild, index) => (
                                <span key={grandchild.id}>
                                  {index > 0 ? " · " : ""}
                                  <Link
                                    href={`/categories/${grandchild.slug}`}
                                    className="hover:text-emerald-700"
                                  >
                                    {grandchild.name}
                                  </Link>
                                </span>
                              ))}
                          </div>
                        ))}
                    </div>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Link
                      href={`/categories/${category.slug}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      View category
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/dashboard/listings/new?category_id=${category.id}`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add business
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
