"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download, MapPin, Pencil, Plus, Shapes, Trash2, X } from "lucide-react";
import { API_URL, api, errorMessage, getToken } from "@/lib/api";
import { CategoryIcon } from "@/components/category-icon";
import {
  Alert,
  buttonClass,
  EmptyState,
  Field,
  inputClass,
  PageLoader,
  selectClass,
  Spinner,
} from "@/components/ui";
import {
  MAX_CATEGORY_DEPTH,
  categoryDepth,
  categoryIsDescendant,
  categoryPath,
  categorySubtreeHeight,
  categoryTierLabel,
} from "@/lib/category-tree";
import { cityLabel, cityRegionGroups } from "@/lib/city-tree";
import type { Category, City } from "@/lib/types";

type CategoryFormState = {
  name: string;
  description: string;
  parent_id: number | null;
};

const emptyCategory: CategoryFormState = {
  name: "",
  description: "",
  parent_id: null,
};
const emptyCity = { name: "", province: "", region: "" };

type Tab = "categories" | "cities";

export default function AdminTaxonomyPage() {
  const [tab, setTab] = useState<Tab>("categories");
  const [categories, setCategories] = useState<Category[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [categoryForm, setCategoryForm] = useState(emptyCategory);
  const [cityForm, setCityForm] = useState(emptyCity);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingCity, setEditingCity] = useState<City | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function exportTaxonomyCsv(kind: "categories" | "cities") {
    const isCategories = kind === "categories";
    const busyKey = isCategories ? "export-categories" : "export-cities";
    const path = isCategories
      ? "/api/categories/export"
      : "/api/cities/export";
    const fallback = `Unable to export ${kind}.`;
    const filename = isCategories ? "business-categories.csv" : "cities.csv";
    setError("");
    setNotice("");
    setBusy(busyKey);
    try {
      const headers: Record<string, string> = { Accept: "text/csv" };
      const token = getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(`${API_URL}${path}`, {
        headers,
        cache: "no-store",
      });
      if (!response.ok) {
        let detail = fallback;
        try {
          const data = (await response.json()) as { detail?: unknown };
          if (typeof data.detail === "string") detail = data.detail;
        } catch {
          detail = fallback;
        }
        throw new Error(detail);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(isCategories ? "Category CSV exported." : "City CSV exported.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  const load = useCallback(async () => {
    const [categoryList, cityList] = await Promise.all([
      api<Category[]>("/api/categories"),
      api<City[]>("/api/cities"),
    ]);
    setCategories(categoryList);
    setCities(cityList);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [categoryList, cityList] = await Promise.all([
          api<Category[]>("/api/categories"),
          api<City[]>("/api/cities"),
        ]);
        if (cancelled) return;
        setCategories(categoryList);
        setCities(cityList);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function refresh() {
    try {
      await load();
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = categoryForm.name.trim();
    if (name.length < 2) return;
    setBusy("category");
    setNotice("");
    try {
      await api(
        editingCategory
          ? `/api/categories/${editingCategory.id}`
          : "/api/categories",
        {
          method: editingCategory ? "PATCH" : "POST",
          body: {
            name,
            description: categoryForm.description.trim() || null,
            parent_id: categoryForm.parent_id,
          },
        },
      );
      setNotice(editingCategory ? "Category updated." : "Category created.");
      setCategoryForm(emptyCategory);
      setEditingCategory(null);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  async function submitCity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = cityForm.name.trim();
    if (name.length < 2) return;
    setBusy("city");
    setNotice("");
    try {
      await api(editingCity ? `/api/cities/${editingCity.id}` : "/api/cities", {
        method: editingCity ? "PATCH" : "POST",
        body: {
          name,
          province: cityForm.province.trim() || null,
          region: cityForm.region.trim() || null,
        },
      });
      setNotice(editingCity ? "City updated." : "City created.");
      setCityForm(emptyCity);
      setEditingCity(null);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  async function removeCategory(category: Category) {
    if (!window.confirm(`Delete the category "${category.name}"?`)) return;
    setBusy(`category-${category.id}`);
    setNotice("");
    try {
      await api(`/api/categories/${category.id}`, { method: "DELETE" });
      if (editingCategory?.id === category.id) {
        setEditingCategory(null);
        setCategoryForm(emptyCategory);
      }
      setNotice("Category deleted.");
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  async function removeCity(city: City) {
    if (
      !window.confirm(
        `Delete "${city.name}${city.province ? `, ${city.province}` : ""}"?`,
      )
    ) {
      return;
    }
    setBusy(`city-${city.id}`);
    setNotice("");
    try {
      await api(`/api/cities/${city.id}`, { method: "DELETE" });
      if (editingCity?.id === city.id) {
        setEditingCity(null);
        setCityForm(emptyCity);
      }
      setNotice("City deleted.");
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  function editCategory(category: Category) {
    setEditingCategory(category);
    setCategoryForm({
      name: category.name,
      description: category.description ?? "",
      parent_id: category.parent_id,
    });
    setError("");
  }

  function editCity(city: City) {
    setEditingCity(city);
    setCityForm({
      name: city.name,
      province: city.province ?? "",
      region: city.region ?? "",
    });
    setError("");
  }

  const regionGroups = cityRegionGroups(cities);
  const sortedRegions = Array.from(
    new Set(cities.map((city) => (city.region ?? "").trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));
  const sortedProvinces = Array.from(
    new Set(cities.map((city) => (city.province ?? "").trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  if (loading) return <PageLoader label="Loading categories and cities…" />;

  const depth = (category: Category) => categoryDepth(categories, category);
  const path = (category: Category) => categoryPath(categories, category);
  const parentOptions = categories
    .filter((category) => {
      if (editingCategory && categoryIsDescendant(categories, category.id, editingCategory.id)) {
        return false;
      }
      if (depth(category) >= MAX_CATEGORY_DEPTH) return false;
      if (!editingCategory) return true;
      return depth(category) + 1 + categorySubtreeHeight(categories, editingCategory.id) <= MAX_CATEGORY_DEPTH;
    })
    .sort((a, b) => path(a).localeCompare(path(b)));
  const orderedCategories = [...categories].sort((a, b) =>
    path(a).toLowerCase().localeCompare(path(b).toLowerCase()),
  );

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition ${
      active
        ? "bg-white text-emerald-700 shadow-sm ring-1 ring-stone-200"
        : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
    }`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Categories & cities
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Keep the filters current. Business categories or cities that are still
          in use cannot be deleted.
        </p>
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="inline-flex gap-1 rounded-xl bg-stone-100 p-1">
        <button type="button" onClick={() => setTab("categories")} className={tabClass(tab === "categories")}>
          <Shapes className="h-4 w-4" />
          Categories
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-slate-500">{categories.length}</span>
        </button>
        <button type="button" onClick={() => setTab("cities")} className={tabClass(tab === "cities")}>
          <MapPin className="h-4 w-4" />
          Cities
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-slate-500">{cities.length}</span>
        </button>
      </div>

      {tab === "categories" ? (
      <div className="grid gap-6">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Shapes className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Categories
                </h3>
                <p className="text-xs text-slate-500">
                  {categories.length} categories
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => exportTaxonomyCsv("categories")}
              disabled={busy !== ""}
              className={buttonClass("secondary", "sm")}
            >
              {busy === "export-categories" ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export CSV
            </button>
          </div>

          <form onSubmit={submitCategory} className="mt-4 space-y-3">
            <Field label="Name" htmlFor="category-name">
              <input
                id="category-name"
                className={inputClass}
                value={categoryForm.name}
                onChange={(event) =>
                  setCategoryForm((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }))
                }
                placeholder="e.g. Coffee shops"
                maxLength={100}
                required
                minLength={2}
              />
            </Field>
            <Field
              label="Parent category"
              htmlFor="category-parent"
              hint="Organize up to three levels: main category, subcategory, and sub-subcategory. Leave blank to create a main category."
            >
              <select
                id="category-parent"
                className={selectClass}
                value={categoryForm.parent_id ?? ""}
                onChange={(event) =>
                  setCategoryForm((previous) => ({
                    ...previous,
                    parent_id: event.target.value
                      ? Number(event.target.value)
                      : null,
                  }))
                }
              >
                <option value="">Top-level category (main)</option>
                {parentOptions.map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {"— ".repeat(depth(parent))}{path(parent)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description" htmlFor="category-description">
              <input
                id="category-description"
                className={inputClass}
                value={categoryForm.description}
                onChange={(event) =>
                  setCategoryForm((previous) => ({
                    ...previous,
                    description: event.target.value,
                  }))
                }
                placeholder="Optional short description"
                maxLength={500}
              />
            </Field>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy === "category"}
                className={buttonClass("primary", "sm")}
              >
                {busy === "category" ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : editingCategory ? (
                  <Pencil className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {editingCategory ? "Save category" : "Add category"}
              </button>
              {editingCategory ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryForm(emptyCategory);
                  }}
                  className={buttonClass("ghost", "sm")}
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              ) : null}
            </div>
          </form>

          {categories.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<Shapes className="h-5 w-5" />}
                title="No categories yet"
                description="Add the first category above."
              />
            </div>
          ) : (
            <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-100">
              {orderedCategories.map((category) => (
                <li
                  key={category.id}
                  className="flex items-center justify-between gap-3 py-3"
                  style={{ paddingLeft: `${depth(category) * 16}px` }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-slate-600">
                      <CategoryIcon slug={category.slug} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {path(category)}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        {categoryTierLabel(depth(category))}
                        {" · "}/{category.slug}
                        {category.child_count ? ` · ${category.child_count} direct subcategories` : ""}
                        {category.business_count ? ` · ${category.business_count} businesses` : ""}
                        {category.description ? ` · ${category.description}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => editCategory(category)}
                      aria-label={`Edit ${category.name}`}
                      className={buttonClass("ghost", "sm")}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCategory(category)}
                      disabled={busy === `category-${category.id}`}
                      aria-label={`Delete ${category.name}`}
                      className={buttonClass(
                        "ghost",
                        "sm",
                        "text-rose-600 hover:bg-rose-50 hover:text-rose-700",
                      )}
                    >
                      {busy === `category-${category.id}` ? (
                        <Spinner className="h-3.5 w-3.5" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      ) : (
      <div className="grid gap-6">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <MapPin className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Cities</h3>
                <p className="text-xs text-slate-500">Organized by region, province, and city · {cities.length} cities</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => exportTaxonomyCsv("cities")}
              disabled={busy !== ""}
              className={buttonClass("secondary", "sm")}
            >
              {busy === "export-cities" ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export CSV
            </button>
          </div>

          <form onSubmit={submitCity} className="mt-4 space-y-3">
            <Field label="Name" htmlFor="city-name">
              <input
                id="city-name"
                className={inputClass}
                value={cityForm.name}
                onChange={(event) =>
                  setCityForm((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }))
                }
                placeholder="e.g. Cebu City"
                maxLength={120}
                required
                minLength={2}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Region" htmlFor="city-region" hint="Level 1 — e.g. Central Visayas">
                <input
                  id="city-region"
                  className={inputClass}
                  list="taxonomy-regions"
                  value={cityForm.region}
                  onChange={(event) =>
                    setCityForm((previous) => ({
                      ...previous,
                      region: event.target.value,
                    }))
                  }
                  placeholder="Optional"
                  maxLength={120}
                />
                <datalist id="taxonomy-regions">
                  {sortedRegions.map((region) => (
                    <option key={region} value={region} />
                  ))}
                </datalist>
              </Field>
              <Field label="Province" htmlFor="city-province" hint="Level 2 — e.g. Cebu">
                <input
                  id="city-province"
                  className={inputClass}
                  list="taxonomy-provinces"
                  value={cityForm.province}
                  onChange={(event) =>
                    setCityForm((previous) => ({
                      ...previous,
                      province: event.target.value,
                    }))
                  }
                  placeholder="Optional"
                  maxLength={120}
                />
                <datalist id="taxonomy-provinces">
                  {sortedProvinces.map((province) => (
                    <option key={province} value={province} />
                  ))}
                </datalist>
              </Field>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy === "city"}
                className={buttonClass("primary", "sm")}
              >
                {busy === "city" ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : editingCity ? (
                  <Pencil className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {editingCity ? "Save city" : "Add city"}
              </button>
              {editingCity ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCity(null);
                    setCityForm(emptyCity);
                  }}
                  className={buttonClass("ghost", "sm")}
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              ) : null}
            </div>
          </form>

          {cities.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<MapPin className="h-5 w-5" />}
                title="No cities yet"
                description="Add the first city above."
              />
            </div>
          ) : (
            <div className="mt-5 border-t border-stone-100">
              {regionGroups.map((regionGroup) => (
                <div key={regionGroup.region}>
                  <div className="bg-stone-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {regionGroup.region}
                  </div>
                  {regionGroup.provinces.map((provinceGroup) => (
                    <div key={`${regionGroup.region}-${provinceGroup.province}`}>
                      <div className="px-6 py-1.5 text-xs font-medium text-slate-500">
                        {provinceGroup.province}
                      </div>
                      <ul className="divide-y divide-stone-100">
                        {provinceGroup.items.map((city) => (
                          <li
                            key={city.id}
                            className="flex items-center justify-between gap-3 py-3 pl-9"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-800">
                                {city.name}
                              </p>
                              <p className="truncate text-xs text-slate-400">
                                {cityLabel(city, true)} · /{city.slug}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => editCity(city)}
                                aria-label={`Edit ${city.name}`}
                                className={buttonClass("ghost", "sm")}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeCity(city)}
                                disabled={busy === `city-${city.id}`}
                                aria-label={`Delete ${city.name}`}
                                className={buttonClass(
                                  "ghost",
                                  "sm",
                                  "text-rose-600 hover:bg-rose-50 hover:text-rose-700",
                                )}
                              >
                                {busy === `city-${city.id}` ? (
                                  <Spinner className="h-3.5 w-3.5" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      )}
    </div>
  );
}
