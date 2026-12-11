"use client";

import { useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, buttonClass, Field, inputClass, selectClass, textareaClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  flattenCategories,
  formatPrice,
  fulfillmentLabels,
  pricingLabels,
  type FulfillmentMode,
  type MarketplaceLocation,
  type PricingModel,
  type ServiceCard,
  type ServiceCardStatus,
  type ServiceCategory,
  type UnifiedProfile,
} from "@/lib/marketplace";
import { AttributeFields } from "./attribute-fields";

type Props = {
  profile: UnifiedProfile;
  catalog: ServiceCategory[];
  cities: MarketplaceLocation[];
  onChanged: () => void;
};

const statuses: ServiceCardStatus[] = ["ACTIVE", "PAUSED", "DRAFT"];

export function ServiceCardManager({ profile, catalog, cities, onChanged }: Props) {
  const leaves = flattenCategories(catalog);
  const first = leaves[0];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<number>(first?.id ?? 0);
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [modes, setModes] = useState<FulfillmentMode[]>(
    first?.allowed_fulfillment_modes ?? [],
  );
  const [coveredCodes, setCoveredCodes] = useState<string[]>(
    profile.user.primary_psgc_code ? [profile.user.primary_psgc_code] : [],
  );
  const [pricingModel, setPricingModel] = useState<PricingModel>("QUOTE");
  const [basePrice, setBasePrice] = useState("");
  const [priceNotes, setPriceNotes] = useState("");
  const [availableToday, setAvailableToday] = useState(false);
  const [status, setStatus] = useState<ServiceCardStatus>("ACTIVE");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selectedCategory = leaves.find((item) => item.id === categoryId) ?? first;

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setBio("");
    setCategoryId(first?.id ?? 0);
    setModes(first?.allowed_fulfillment_modes ?? []);
    setCoveredCodes(profile.user.primary_psgc_code ? [profile.user.primary_psgc_code] : []);
    setPricingModel("QUOTE");
    setBasePrice("");
    setPriceNotes("");
    setAvailableToday(false);
    setStatus("ACTIVE");
    setAttributes({});
    setError("");
    setMessage("");
  }

  function startEdit(card: ServiceCard) {
    const category = leaves.find((item) => item.id === card.category_id) ?? first;
    setEditingId(card.id);
    setCategoryId(card.category_id);
    setTitle(card.title);
    setBio(card.bio ?? "");
    setModes(card.fulfillment_modes);
    setCoveredCodes(card.covered_psgc_codes);
    setPricingModel(card.pricing_model);
    setBasePrice(card.base_price_php ?? "");
    setPriceNotes(card.price_notes ?? "");
    setAvailableToday(card.is_available_today);
    setStatus(card.status);
    setAttributes(card.dynamic_attributes ?? {});
    setError("");
    setMessage("");
    if (category) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function changeCategory(value: string) {
    const nextId = Number(value);
    const next = leaves.find((item) => item.id === nextId);
    setCategoryId(nextId);
    setModes(next?.allowed_fulfillment_modes ?? []);
    setAttributes({});
  }

  function toggleMode(mode: FulfillmentMode, checked: boolean) {
    setModes((current) =>
      checked ? [...new Set([...current, mode])] : current.filter((item) => item !== mode),
    );
  }

  function toggleCity(code: string, checked: boolean) {
    setCoveredCodes((current) =>
      checked ? [...new Set([...current, code])] : current.filter((item) => item !== code),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (!selectedCategory) throw new Error("Choose a service category first.");
      if (!title.trim()) throw new Error("Enter a service card title.");
      const body = {
        category_id: categoryId,
        title: title.trim(),
        bio: bio || null,
        fulfillment_modes: modes,
        covered_psgc_codes: coveredCodes,
        pricing_model: pricingModel,
        base_price_php: basePrice || null,
        price_notes: priceNotes || null,
        is_available_today: availableToday,
        dynamic_attributes: attributes,
        status,
      };
      if (editingId) {
        await api(`/api/v1/service-cards/${editingId}`, { method: "PATCH", body });
        setMessage("Service card updated.");
      } else {
        await api("/api/v1/profile/service-cards", { method: "POST", body });
        setMessage("Service card published.");
      }
      resetForm();
      setMessage(editingId ? "Service card updated." : "Service card published.");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeCard(card: ServiceCard) {
    if (!window.confirm(`Delete “${card.title}”?`)) return;
    setError("");
    try {
      await api(`/api/v1/service-cards/${card.id}`, { method: "DELETE" });
      if (editingId === card.id) resetForm();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_0.8fr]">
      <form onSubmit={submit} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? "Edit service card" : "Create a service card"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Service cards are category-specific. The form adapts to the
              category&apos;s structured attribute schema.
            </p>
          </div>
          {editingId ? (
            <button type="button" onClick={resetForm} className={buttonClass("ghost", "sm")}>
              Cancel edit
            </button>
          ) : null}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Service category" htmlFor="card-category">
              <select
                id="card-category"
                value={categoryId}
                onChange={(event) => changeCategory(event.target.value)}
                className={selectClass}
              >
                {leaves.map((category) => (
                  <option key={category.id} value={category.id}>
                    Pillar {category.pillar_number} · {category.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Card title" htmlFor="card-title">
              <input
                id="card-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={inputClass}
                placeholder="e.g. Quezon City Pickleball Coaching for Beginners"
                required
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="card-bio">
              <textarea
                id="card-bio"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                className={textareaClass}
                rows={4}
                placeholder="What you offer, who it is for, and what makes your service reliable."
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-sm font-medium text-slate-700">Fulfillment modes</p>
            <div className="flex flex-wrap gap-2">
              {(selectedCategory?.allowed_fulfillment_modes ?? []).map((mode) => (
                <label
                  key={mode}
                  className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={modes.includes(mode)}
                    onChange={(event) => toggleMode(mode, event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-stone-300 text-emerald-600"
                  />
                  {fulfillmentLabels[mode]}
                </label>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-sm font-medium text-slate-700">Covered PSGC cities</p>
            <div className="grid max-h-48 gap-1 overflow-y-auto rounded-xl border border-stone-200 p-2 sm:grid-cols-2">
              {cities.map((city) => (
                <label key={city.psgc_code} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-slate-700 hover:bg-stone-50">
                  <input
                    type="checkbox"
                    checked={coveredCodes.includes(city.psgc_code)}
                    onChange={(event) => toggleCity(city.psgc_code, event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-stone-300 text-emerald-600"
                  />
                  {[city.name, city.province].filter(Boolean).join(", ")}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Add your primary city first. You can cover multiple cities for nearby bookings.
            </p>
          </div>
          <Field label="Pricing model" htmlFor="pricing-model">
            <select
              id="pricing-model"
              value={pricingModel}
              onChange={(event) => setPricingModel(event.target.value as PricingModel)}
              className={selectClass}
            >
              {Object.entries(pricingLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Base price (PHP)" htmlFor="base-price">
            <input
              id="base-price"
              type="number"
              min={0}
              step="0.01"
              value={basePrice}
              onChange={(event) => setBasePrice(event.target.value)}
              className={inputClass}
              placeholder="Optional"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Price notes" htmlFor="price-notes">
              <input
                id="price-notes"
                value={priceNotes}
                onChange={(event) => setPriceNotes(event.target.value)}
                className={inputClass}
                placeholder="Court fees, materials, travel charges, packages…"
              />
            </Field>
          </div>
          <Field label="Status" htmlFor="card-status">
            <select
              id="card-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as ServiceCardStatus)}
              className={selectClass}
            >
              {statuses.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={availableToday}
              onChange={(event) => setAvailableToday(event.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-emerald-600"
            />
            Available today
          </label>
        </div>

        <div className="mt-6 rounded-2xl border border-stone-200 bg-stone-50/60 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Structured attributes</h3>
          <p className="mt-1 text-xs text-slate-500">
            Fields below come from {selectedCategory?.name ?? "the selected category"}.
          </p>
          <div className="mt-4">
            {selectedCategory ? (
              <AttributeFields
                schema={selectedCategory.attribute_schema}
                value={attributes}
                onChange={setAttributes}
              />
            ) : null}
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        ) : null}
        {message ? (
          <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={buttonClass("primary", "sm")}>
            <Plus className="h-4 w-4" />
            {saving ? "Saving…" : editingId ? "Save changes" : "Publish service card"}
          </button>
          <button type="button" onClick={resetForm} className={buttonClass("secondary", "sm")}>
            Reset form
          </button>
        </div>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">My service cards</h2>
          <span className="text-xs text-slate-500">{profile.service_cards.length} total</span>
        </div>
        {profile.service_cards.length === 0 ? (
          <p className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-slate-500">
            No service cards yet. Create one to appear in city and category searches.
          </p>
        ) : (
          profile.service_cards.map((card) => (
            <article key={card.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {card.category_name} · {formatPrice(card)}
                  </p>
                </div>
                <Badge
                  tone={
                    card.status === "ACTIVE"
                      ? "emerald"
                      : card.status === "DRAFT"
                        ? "amber"
                        : "stone"
                  }
                >
                  {card.status.toLowerCase()}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {card.fulfillment_modes.map((mode) => (
                  <Badge key={mode} tone="sky">
                    {fulfillmentLabels[mode]}
                  </Badge>
                ))}
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => startEdit(card)} className={buttonClass("secondary", "sm")}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button type="button" onClick={() => void removeCard(card)} className={buttonClass("ghost", "sm")}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
