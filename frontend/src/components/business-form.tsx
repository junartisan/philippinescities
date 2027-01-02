"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Globe,
  ImageIcon,
  MapPin,
  Megaphone,
  Save,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { categoryDepth, categoryDescendants, categoryPath } from "@/lib/category-tree";
import { cityLabel } from "@/lib/city-tree";
import { CitySelectOptions } from "@/components/city-select-options";
import type {
  Business,
  BusinessBrief,
  Category,
  City,
} from "@/lib/types";
import {
  Alert,
  BusinessLogo,
  buttonClass,
  Field,
  inputClass,
  selectClass,
  Spinner,
  textareaClass,
} from "@/components/ui";

type EditableField =
  | "name"
  | "description"
  | "address"
  | "address_line2"
  | "barangay"
  | "postal_code"
  | "phone"
  | "email"
  | "website"
  | "google_maps_url"
  | "logo_url"
  | "category_id"
  | "city_id"
  | "parent_id"
  | "hours"
  | "promo_headline"
  | "promo_details";

const BRAND_FIELDS: EditableField[] = [
  "name",
  "description",
  "category_id",
  "website",
  "logo_url",
];
const BRANCH_FIELDS: EditableField[] = [
  "address",
  "address_line2",
  "barangay",
  "postal_code",
  "city_id",
  "phone",
  "email",
  "google_maps_url",
  "hours",
];
const PROMO_FIELDS: EditableField[] = ["promo_headline", "promo_details"];
const ALL_FIELDS: EditableField[] = [
  ...BRAND_FIELDS,
  ...BRANCH_FIELDS,
  ...PROMO_FIELDS,
  "parent_id",
];

interface FormState {
  parent_id: string;
  name: string;
  description: string;
  address: string;
  address_line2: string;
  barangay: string;
  postal_code: string;
  phone: string;
  email: string;
  website: string;
  google_maps_url: string;
  logo_url: string;
  category_id: string;
  category_ids: string;
  city_id: string;
  hours: string;
  promo_headline: string;
  promo_details: string;
}

const emptyForm: FormState = {
  parent_id: "",
  name: "",
  description: "",
  address: "",
  address_line2: "",
  barangay: "",
  postal_code: "",
  phone: "",
  email: "",
  website: "",
  google_maps_url: "",
  logo_url: "",
  category_id: "",
  category_ids: "",
  city_id: "",
  hours: "",
  promo_headline: "",
  promo_details: "",
};

function formFromBusiness(business: Business): FormState {
  return {
    parent_id: business.parent_id ? String(business.parent_id) : "",
    name: business.name,
    description: business.description ?? "",
    address: business.address ?? "",
    address_line2: business.address_line2 ?? "",
    barangay: business.barangay ?? "",
    postal_code: business.postal_code ?? "",
    phone: business.phone ?? "",
    email: business.email ?? "",
    website: business.website ?? "",
    google_maps_url: business.google_maps_url ?? "",
    logo_url: business.logo_url ?? "",
    category_id: String(business.category.id),
    category_ids: (business.category_ids?.length
      ? business.category_ids
      : [business.category.id]
    )
      .map(String)
      .join(","),
    city_id: String(business.city.id),
    hours: business.hours ?? "",
    promo_headline: business.promo_headline ?? "",
    promo_details: business.promo_details ?? "",
  };
}

function editableFields(business?: Business, adminMode?: boolean): Set<EditableField> {
  if (!business || adminMode) return new Set(ALL_FIELDS);
  if (business.my_role === "owner") return new Set(ALL_FIELDS);
  if (business.my_role === "corporate_admin") {
    return new Set(
      business.parent_id
        ? [...BRAND_FIELDS, ...PROMO_FIELDS]
        : ALL_FIELDS,
    );
  }
  if (business.my_role === "branch_manager") {
    return new Set(
      business.parent_id
        ? [...BRANCH_FIELDS, ...PROMO_FIELDS]
        : PROMO_FIELDS,
    );
  }
  if (business.my_role === "staff") return new Set(PROMO_FIELDS);
  return new Set();
}

function roleLabel(role: Business["my_role"]) {
  if (role === "corporate_admin") return "corporate admin";
  if (role === "branch_manager") return "branch manager";
  if (role === "staff") return "branch staff";
  return "owner";
}

const DRAFT_KEY = "philippines-cities:business-listing-draft:v1";

function hasDraftContent(form: FormState) {
  return Object.values(form).some((value) => value.trim() !== "");
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

type CheckItem = { label: string; done: boolean; hint: string };

export function BusinessForm({ business, adminMode = false }: { business?: Business; adminMode?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedCategoryId = searchParams.get("category_id") ?? "";
  const requestedCityId = searchParams.get("city_id") ?? "";
  const [categories, setCategories] = useState<Category[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [brands, setBrands] = useState<BusinessBrief[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [form, setForm] = useState<FormState>(() => {
    if (business) return formFromBusiness(business);
    return {
      ...emptyForm,
      category_id: requestedCategoryId,
      category_ids: requestedCategoryId,
      city_id: requestedCityId,
    };
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const allowed = editableFields(business, adminMode);
  const can = (field: EditableField) => allowed.has(field);
  const selectedCity = cities.find(
    (city) => String(city.id) === form.city_id,
  );
  const selectedCategory = categories.find(
    (category) => String(category.id) === form.category_id,
  );
  const categoryLimit = adminMode
    ? 20
    : Math.max(1, Math.min(20, business?.category_limit ?? 1));
  const selectedCategoryIds = Array.from(
    new Set(
      [
        form.category_id,
        ...form.category_ids
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      ].filter(Boolean),
    ),
  );
  const created = searchParams.get("created") === "1";
  const saved = searchParams.get("saved") === "1";

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [categoryList, cityList] = await Promise.all([
          api<Category[]>("/api/categories"),
          api<City[]>("/api/cities"),
        ]);
        if (!active) return;
        setCategories(categoryList);
        setCities(cityList);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setOptionsLoading(false);
      }
    }
    void loadOptions();
    if (editableFields(business).has("parent_id")) {
      api<BusinessBrief[]>("/api/businesses/brand-options")
        .then((data) => {
          if (active) setBrands(data);
        })
        .catch(() => {
          if (active) setBrands([]);
        });
    }
    return () => {
      active = false;
    };
  }, [business]);

  useEffect(() => {
    if (business) return;
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<FormState>;
      if (!parsed || typeof parsed !== "object") return;
      const restored: FormState = { ...emptyForm };
      for (const key of Object.keys(emptyForm) as Array<keyof FormState>) {
        const value = parsed[key];
        if (typeof value === "string") restored[key] = value;
      }
      if (!restored.category_id && requestedCategoryId) {
        restored.category_id = requestedCategoryId;
      }
      if (!restored.city_id && requestedCityId) {
        restored.city_id = requestedCityId;
      }
      if (hasDraftContent(restored)) {
        const timer = window.setTimeout(() => {
          setForm(restored);
          setDraftRestored(true);
          setNotice("Recovered an unsaved listing draft from this browser.");
        }, 0);
        return () => window.clearTimeout(timer);
      }
    } catch {
      window.localStorage.removeItem(DRAFT_KEY);
    }
  }, [business, requestedCategoryId, requestedCityId]);

  useEffect(() => {
    if (business) return;
    const timer = window.setTimeout(() => {
      if (hasDraftContent(form)) {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      } else {
        window.localStorage.removeItem(DRAFT_KEY);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form, business]);

  function update(field: keyof FormState, value: string) {
    setError("");
    setForm((previous) => {
      if (field !== "category_id") return { ...previous, [field]: value };
      const extras = previous.category_ids
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item && item !== value);
      return {
        ...previous,
        category_id: value,
        category_ids: extras.join(","),
      };
    });
  }

  function toggleCategory(categoryId: string) {
    setError("");
    setForm((previous) => {
      const extras = previous.category_ids
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (categoryId === previous.category_id) return previous;
      if (extras.includes(categoryId)) {
        return { ...previous, category_ids: extras.filter((id) => id !== categoryId).join(",") };
      }
      if (1 + extras.length >= categoryLimit) return previous;
      return { ...previous, category_ids: [...extras, categoryId].join(",") };
    });
  }

  function clearDraft() {
    window.localStorage.removeItem(DRAFT_KEY);
    setDraftRestored(false);
    setForm(emptyForm);
    setNotice("Draft cleared.");
  }

  const checklist: CheckItem[] = (() => {
    const canCheck = (field: EditableField) => allowed.has(field);
    const items: CheckItem[] = [
      {
        label: "Business name",
        done: form.name.trim().length >= 2,
        hint: "The public name customers will search for.",
      },
      {
        label: "Category",
        done: Boolean(form.category_id),
        hint: "Helps the listing appear in the right directory.",
      },
      {
        label: "City and address",
        done:
          Boolean(form.city_id) &&
          form.address.trim().length > 0 &&
          form.barangay.trim().length > 0 &&
          /^\d{4}$/.test(form.postal_code.trim()),
        hint: "Complete address improves trust and local SEO.",
      },
    ];
    if (canCheck("phone") || canCheck("email") || canCheck("website")) {
      items.push({
        label: "Contact option",
        done: Boolean(form.phone.trim() || form.email.trim() || form.website.trim()),
        hint: "Add at least one way customers can reach you.",
      });
    }
    items.push({
      label: "Listing details",
      done:
        form.description.trim().length >= 20 ||
        form.hours.trim().length > 0 ||
        form.logo_url.trim().length > 0 ||
        form.google_maps_url.trim().length > 0,
      hint: "Description, hours, logo, or map link make the page stronger.",
    });
    return items;
  })();

  const completion = Math.round(
    (checklist.filter((item) => item.done).length / checklist.length) * 100,
  );

  function validate(): string | null {
    if (can("name") && !form.name.trim()) return "Business name is required.";
    if (can("category_id") && !form.category_id) return "Please choose a category.";
    if (can("category_id") && selectedCategoryIds.length > categoryLimit) {
      return `Your plan allows up to ${categoryLimit} categories.`;
    }
    if (can("city_id") && !form.city_id) return "Please choose a city.";
    if (can("address") && !form.address.trim()) return "Street address is required.";
    if (!business && can("address") && !form.barangay.trim()) return "Barangay is required for new listings.";
    if (form.postal_code.trim() && !/^\d{4}$/.test(form.postal_code.trim())) {
      return "Enter a valid 4-digit Philippine postal code.";
    }
    if (!business && can("address") && !form.postal_code.trim()) {
      return "Postal code is required for new listings.";
    }
    for (const [label, value] of [
      ["Website", form.website.trim()],
      ["Google Maps link", form.google_maps_url.trim()],
      ["Logo URL", form.logo_url.trim()],
    ] as const) {
      if (value && !isHttpUrl(value)) return `${label} must be a valid http(s) URL.`;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return "Enter a valid email address.";
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    const payload: Record<string, unknown> = {};
    function put(field: EditableField, value: unknown) {
      if (can(field)) payload[field] = value;
    }
    put("name", form.name.trim());
    put("description", form.description.trim() || null);
    put("address", form.address.trim() || null);
    put("address_line2", form.address_line2.trim() || null);
    put("barangay", form.barangay.trim() || null);
    put("postal_code", form.postal_code.trim() || null);
    put("phone", form.phone.trim() || null);
    put("email", form.email.trim() || null);
    put("website", form.website.trim() || null);
    put("google_maps_url", form.google_maps_url.trim() || null);
    put("logo_url", form.logo_url.trim() || null);
    put("category_id", Number(form.category_id));
    if (can("category_id")) payload.category_ids = selectedCategoryIds.map(Number);
    put("city_id", Number(form.city_id));
    put("hours", form.hours.trim() || null);
    put("promo_headline", form.promo_headline.trim() || null);
    put("promo_details", form.promo_details.trim() || null);
    if (can("parent_id")) {
      if (business) {
        put("parent_id", form.parent_id ? Number(form.parent_id) : null);
      } else if (form.parent_id) {
        put("parent_id", Number(form.parent_id));
      }
    }

    if (business && Object.keys(payload).length === 0) {
      setNotice("No editable changes to save.");
      return;
    }

    setSaving(true);
    try {
      if (business) {
        const updated = await api<Business>(`/api/businesses/${business.id}`, {
          method: "PATCH",
          body: payload,
        });
        setForm(formFromBusiness(updated));
        router.replace(
          adminMode
            ? `/admin/businesses/${business.id}/edit?saved=1`
            : `/dashboard/listings/${business.id}/edit?saved=1`,
        );
      } else {
        const createdBusiness = await api<Business>("/api/businesses", {
          method: "POST",
          body: payload,
        });
        window.localStorage.removeItem(DRAFT_KEY);
        router.push(`/dashboard/listings/${createdBusiness.id}/edit?created=1`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const publicHref = business?.status === "approved" ? `/businesses/${business.slug}` : null;

  return (
    <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">{business ? "Edit listing" : "New listing"}</p>
            <p className="mt-1 text-xs text-slate-500">Make your changes, then save.</p>
          </div>
          <button type="submit" className={buttonClass("primary")} disabled={saving || optionsLoading || allowed.size === 0}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {business ? "Save changes" : "Submit listing"}
          </button>
        </div>

        {created ? <Alert tone="success">Listing submitted. You can now add photos, team members, and more details.</Alert> : null}
        {saved ? <Alert tone="success">Changes saved.</Alert> : null}
        {adminMode ? <Alert tone="info">Admin edit mode: all listing fields are enabled.</Alert> : null}
        {notice && !created && !saved ? <Alert tone={draftRestored ? "warning" : "info"}>{notice}</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}

        {business && business.status !== "approved" ? (
          <Alert tone={business.status === "rejected" ? "error" : "warning"}>
            This listing is currently <strong>{business.status}</strong>.
            {business.rejection_reason
              ? ` Admin note: ${business.rejection_reason}`
              : " Admin review is required before it appears publicly."}
          </Alert>
        ) : null}

        {business && business.my_role && business.my_role !== "owner" && !adminMode ? (
          <Alert tone="info">
            Your {roleLabel(business.my_role)} access can update only the fields enabled below.
          </Alert>
        ) : null}

        {can("parent_id") ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><Building2 className="h-5 w-5" /></div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Brand and branches</h2>
                <p className="mt-1 text-sm text-slate-500">Choose a parent brand to create a branch listing. Leave it blank for a standalone business or parent brand.</p>
              </div>
            </div>
            <div className="mt-5">
              <Field label="Parent brand" htmlFor="parent_id" hint={adminMode ? "Admins can set a parent brand for this listing." : "Only approved parent brands you manage can be selected."}>
                <select id="parent_id" className={selectClass} value={form.parent_id} onChange={(event) => update("parent_id", event.target.value)} disabled={optionsLoading}>
                  <option value="">No parent brand</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>{brand.name}</option>
                  ))}
                </select>
              </Field>
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><Building2 className="h-5 w-5" /></div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Business details</h2>
              <p className="mt-1 text-sm text-slate-500">Core information customers use to understand and find this business.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {can("name") ? (
              <div className="sm:col-span-2">
                <Field label="Business name" htmlFor="name">
                  <input id="name" className={inputClass} value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Cebu Lechon House" required maxLength={200} />
                </Field>
              </div>
            ) : null}
            {can("description") ? (
              <div className="sm:col-span-2">
                <Field label="Description" htmlFor="description" hint="A short description of products, services, specialties, or what makes this place worth visiting.">
                  <textarea id="description" className={textareaClass} value={form.description} onChange={(event) => update("description", event.target.value)} placeholder="What makes your business worth a visit?" maxLength={5000} />
                </Field>
              </div>
            ) : null}
            {can("category_id") ? (
              <div className="sm:col-span-2 space-y-4">
                <Field label="Primary category" htmlFor="category_id" hint={categoryLimit > 1 ? `Your plan includes up to ${categoryLimit} categories. Choose additional categories below.` : undefined}>
                  <select id="category_id" className={selectClass} value={form.category_id} onChange={(event) => update("category_id", event.target.value)} disabled={optionsLoading} required>
                    <option value="">{optionsLoading ? "Loading categories…" : "Select a category"}</option>
                    {categories
                      .filter((category) => category.parent_id === null)
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((parent) => (
                        <optgroup key={parent.id} label={parent.name}>
                          <option value={parent.id}>{parent.name} (all)</option>
                          {categoryDescendants(categories, parent.id).map((child) => (
                            <option key={child.id} value={child.id}>
                              {"— ".repeat(categoryDepth(categories, child))}{child.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    {categories
                      .filter((category) => category.parent_id !== null && !categories.some((item) => item.id === category.parent_id))
                      .sort((a, b) => categoryPath(categories, a).localeCompare(categoryPath(categories, b)))
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {categoryPath(categories, category)}
                        </option>
                      ))}
                  </select>
                </Field>
                {categoryLimit > 1 ? (
                  <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">Additional categories</p>
                      <p className="text-xs text-slate-500">{selectedCategoryIds.length} / {categoryLimit} selected</p>
                    </div>
                    <div className="mt-3 grid max-h-64 gap-3 overflow-y-auto sm:grid-cols-2">
                      {[...categories]
                        .sort((a, b) =>
                          categoryPath(categories, a)
                            .toLowerCase()
                            .localeCompare(categoryPath(categories, b).toLowerCase()),
                        )
                        .map((category) => {
                          const value = String(category.id);
                          const isPrimary = value === form.category_id;
                          const checked = isPrimary || selectedCategoryIds.includes(value);
                          const disabled = !checked && selectedCategoryIds.length >= categoryLimit;
                          const fullPath = categoryPath(categories, category);
                          return (
                            <label key={category.id} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${checked ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-stone-200 bg-white text-slate-700"} ${disabled ? "opacity-50" : "cursor-pointer"}`} title={fullPath}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled || optionsLoading || isPrimary}
                                onChange={() => toggleCategory(value)}
                              />
                              <span className="truncate">{fullPath}</span>
                            </label>
                          );
                        })}
                    </div>
                    <p className="mt-3 text-xs text-slate-500">Your listing will appear in every selected category. The first category is the primary one.</p>
                  </div>
                ) : !adminMode ? (
                  <p className="text-xs text-slate-500">
                    Free listings include 1 category. <Link href="/dashboard/billing" className="font-medium text-emerald-700 hover:text-emerald-800">Subscribe</Link> to add more categories to this listing.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {can("address") || can("city_id") ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><MapPin className="h-5 w-5" /></div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Physical address</h2>
                <p className="mt-1 text-sm text-slate-500">Use the same details shown on Google Business Profile so customers and search engines can find the exact location.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {can("address") ? (
                <div className="sm:col-span-2">
                  <Field label="Street address" htmlFor="address" hint="Building number and street name.">
                    <input id="address" className={inputClass} value={form.address} onChange={(event) => update("address", event.target.value)} placeholder="e.g. 123 Rizal Street" autoComplete="address-line1" maxLength={300} required />
                  </Field>
                </div>
              ) : null}
              {can("address") ? (
                <div className="sm:col-span-2">
                  <Field label="Apartment, suite, floor, or building" htmlFor="address_line2" hint="Optional unit, floor, building, or landmark detail.">
                    <input id="address_line2" className={inputClass} value={form.address_line2} onChange={(event) => update("address_line2", event.target.value)} placeholder="e.g. Unit 2B, 3rd Floor, Rizal Commercial Center" autoComplete="address-line2" maxLength={200} />
                  </Field>
                </div>
              ) : null}
              {can("address") ? (
                <Field label="Barangay" htmlFor="barangay" hint={business ? "Recommended for accurate local search." : "Required for new listings."}>
                  <input id="barangay" className={inputClass} value={form.barangay} onChange={(event) => update("barangay", event.target.value)} placeholder="e.g. Barangay San Antonio" autoComplete="address-level3" maxLength={120} required={!business} />
                </Field>
              ) : null}
              {can("city_id") ? (
                <Field label="City or municipality" htmlFor="city_id">
                  <select id="city_id" className={selectClass} value={form.city_id} onChange={(event) => update("city_id", event.target.value)} disabled={optionsLoading} required>
                    <option value="">{optionsLoading ? "Loading cities…" : "Select a city"}</option>
                    <CitySelectOptions cities={cities} />
                  </select>
                </Field>
              ) : null}
              {can("address") ? (
                <Field label="Region" htmlFor="region" hint="Filled automatically from the selected city.">
                  <input id="region" className={inputClass} value={selectedCity?.region ?? (form.city_id ? "No region recorded" : "")} placeholder="Select a city first" readOnly />
                </Field>
              ) : null}
              {can("address") ? (
                <Field label="Province" htmlFor="province" hint="Filled automatically from the selected city.">
                  <input id="province" className={inputClass} value={selectedCity?.province ?? (form.city_id ? "No province recorded" : "")} placeholder="Select a city first" readOnly />
                </Field>
              ) : null}
              {can("address") ? (
                <Field label="Postal code" htmlFor="postal_code" hint={business ? "4-digit Philippine postal code." : "Required for new listings."}>
                  <input id="postal_code" className={inputClass} value={form.postal_code} onChange={(event) => update("postal_code", event.target.value.replace(/\D/g, ""))} placeholder="e.g. 1000" autoComplete="postal-code" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required={!business} />
                </Field>
              ) : null}
              {can("address") ? (
                <Field label="Country or region" htmlFor="country">
                  <input id="country" className={inputClass} value="Philippines" readOnly />
                </Field>
              ) : null}
            </div>
          </section>
        ) : null}

        {can("phone") || can("email") || can("website") || can("google_maps_url") || can("logo_url") ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><Globe className="h-5 w-5" /></div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Contact and online presence</h2>
                <p className="mt-1 text-sm text-slate-500">Optional, but these details make the listing more useful and credible.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {can("phone") ? (
                <Field label="Phone" htmlFor="phone">
                  <input id="phone" className={inputClass} value={form.phone} onChange={(event) => update("phone", event.target.value)} placeholder="+63 9xx xxx xxxx" maxLength={50} />
                </Field>
              ) : null}
              {can("email") ? (
                <Field label="Email" htmlFor="email">
                  <input id="email" type="email" className={inputClass} value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="hello@business.ph" maxLength={320} />
                </Field>
              ) : null}
              {can("website") ? (
                <Field label="Website" htmlFor="website" hint="Use a full URL. https:// will be added on save when possible.">
                  <input id="website" className={inputClass} value={form.website} onChange={(event) => update("website", event.target.value)} placeholder="https://business.ph" maxLength={255} />
                </Field>
              ) : null}
              {can("google_maps_url") ? (
                <Field label="Google Maps link" htmlFor="google_maps_url" hint="Optional share link for an exact map pin.">
                  <input id="google_maps_url" className={inputClass} value={form.google_maps_url} onChange={(event) => update("google_maps_url", event.target.value)} placeholder="https://maps.app.goo.gl/…" maxLength={500} />
                </Field>
              ) : null}
              {can("logo_url") ? (
                <div className="sm:col-span-2">
                  <Field label="Logo URL" htmlFor="logo_url" hint="Paste a square logo image URL. You can also manage gallery photos after saving.">
                    <input id="logo_url" className={inputClass} value={form.logo_url} onChange={(event) => update("logo_url", event.target.value)} placeholder="https://…/logo.png" maxLength={500} />
                  </Field>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {can("hours") || can("promo_headline") || can("promo_details") ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><Megaphone className="h-5 w-5" /></div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Hours and promotions</h2>
                <p className="mt-1 text-sm text-slate-500">Keep local hours and offers current so customers know when to visit.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              {can("hours") ? (
                <Field label="Opening hours" htmlFor="hours" hint="Example: Mon-Fri 9am-6pm, Sat 10am-4pm">
                  <input id="hours" className={inputClass} value={form.hours} onChange={(event) => update("hours", event.target.value)} placeholder="Mon-Fri 9am-6pm" maxLength={500} />
                </Field>
              ) : null}
              {can("promo_headline") ? (
                <Field label="Promo headline" htmlFor="promo_headline">
                  <input id="promo_headline" className={inputClass} value={form.promo_headline} onChange={(event) => update("promo_headline", event.target.value)} placeholder="Weekend promo" maxLength={200} />
                </Field>
              ) : null}
              {can("promo_details") ? (
                <div className="sm:col-span-2">
                  <Field label="Promo details" htmlFor="promo_details">
                    <textarea id="promo_details" className={textareaClass} value={form.promo_details} onChange={(event) => update("promo_details", event.target.value)} placeholder="Tell customers about this offer." maxLength={5000} />
                  </Field>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link href={adminMode && business ? `/admin/businesses/${business.id}` : "/dashboard/listings"} className={buttonClass("secondary")}>Cancel</Link>
          <button type="submit" className={buttonClass("primary")} disabled={saving || optionsLoading || allowed.size === 0}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {business ? "Save changes" : "Submit listing"}
          </button>
        </div>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Listing readiness</h3>
            <span className="text-sm font-semibold text-emerald-700">{completion}%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${completion}%` }} />
          </div>
          <ul className="mt-4 space-y-3">
            {checklist.map((item) => (
              <li key={item.label} className="flex gap-3">
                <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${item.done ? "text-emerald-600" : "text-stone-300"}`} />
                <div>
                  <p className={`text-sm font-medium ${item.done ? "text-slate-900" : "text-slate-600"}`}>{item.label}</p>
                  <p className="text-xs text-slate-500">{item.hint}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Preview</h3>
          <div className="mt-4 flex items-start gap-3">
            <BusinessLogo name={form.name || "Business"} seed={business?.id ?? 0} logoUrl={form.logo_url || null} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{form.name.trim() || "Business name"}</p>
              <p className="mt-1 text-xs text-slate-500">{selectedCategory?.name || "Category"} · {selectedCity ? cityLabel(selectedCity, true) : "City"}</p>
            </div>
          </div>
          <p className="mt-4 text-sm text-slate-600">{form.description.trim() || "A clear description helps customers understand what you offer."}</p>
          <dl className="mt-4 space-y-2 text-xs text-slate-500">
            <div className="flex gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /><dd>{[form.address.trim(), form.barangay.trim(), selectedCity?.name].filter(Boolean).join(", ") || "Address will appear here"}</dd></div>
            <div className="flex gap-2"><Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" /><dd className="truncate">{form.website.trim() || form.email.trim() || form.phone.trim() || "Contact details will appear here"}</dd></div>
          </dl>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Next steps</h3>
          <p className="mt-2 text-sm text-slate-500">
            {business
              ? "After saving, complete your listing with photos, team access, and articles."
              : "Your draft auto-saves in this browser until you submit."}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {business ? (
              <>
                <Link href={`/dashboard/listings/${business.id}/photos`} className={buttonClass("secondary", "sm")}>
                  <ImageIcon className="h-4 w-4" /> Manage photos
                </Link>
                {(business.my_role === "owner" || business.my_role === "corporate_admin") ? (
                  <Link href={`/dashboard/listings/${business.id}/team`} className={buttonClass("secondary", "sm")}>
                    <Building2 className="h-4 w-4" /> Manage team
                  </Link>
                ) : null}
                {publicHref ? (
                  <Link href={publicHref} className={buttonClass("secondary", "sm")}>
                    <Globe className="h-4 w-4" /> View public page
                  </Link>
                ) : null}
              </>
            ) : (
              <button type="button" onClick={clearDraft} className={buttonClass("ghost", "sm", "justify-start")}>
                Clear draft
              </button>
            )}
          </div>
        </section>
      </aside>
    </form>
  );
}
