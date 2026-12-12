"use client";

import { useMemo } from "react";
import { Field, inputClass, textareaClass } from "@/components/ui";
import { SearchableSelect } from "@/components/searchable-select";
import type { MarketplaceLocation } from "@/lib/marketplace";

export type AddressValue = {
  address: string;
  addressLine2: string;
  barangay: string;
  cityCode: string;
  postalCode: string;
  googleMapsUrl: string;
  landmarkNote: string;
};

export type AddressSource = {
  address?: string | null;
  address_line2?: string | null;
  barangay?: string | null;
  primary_psgc_code?: string | null;
  postal_code?: string | null;
  google_maps_url?: string | null;
  landmark_note?: string | null;
};

export function addressFromProfile(value: AddressSource): AddressValue {
  return {
    address: value.address ?? "",
    addressLine2: value.address_line2 ?? "",
    barangay: value.barangay ?? "",
    cityCode: value.primary_psgc_code ?? "",
    postalCode: value.postal_code ?? "",
    googleMapsUrl: value.google_maps_url ?? "",
    landmarkNote: value.landmark_note ?? "",
  };
}

export function validateAddress(value: AddressValue): string | null {
  if (!value.address.trim()) return null;
  if (!value.barangay.trim()) return "Barangay is required.";
  if (!value.cityCode) return "Please choose a city or municipality.";
  if (!value.postalCode.trim()) return "Postal code is required.";
  if (!/^\d{4}$/.test(value.postalCode.trim())) {
    return "Enter a valid 4-digit Philippine postal code.";
  }
  const mapsUrl = value.googleMapsUrl.trim();
  if (mapsUrl) {
    try {
      new URL(/^https?:\/\//i.test(mapsUrl) ? mapsUrl : `https://${mapsUrl}`);
    } catch {
      return "Enter a valid Google Maps link.";
    }
  }
  return null;
}

export function AddressFields({
  value,
  onChange,
  cities,
  idPrefix = "address",
  showLandmark = true,
}: {
  value: AddressValue;
  onChange: (patch: Partial<AddressValue>) => void;
  cities: MarketplaceLocation[];
  idPrefix?: string;
  showLandmark?: boolean;
}) {
  const selectedCity = useMemo(
    () => cities.find((city) => city.psgc_code === value.cityCode) ?? null,
    [cities, value.cityCode],
  );
  const cityOptions = useMemo(
    () =>
      cities.map((city) => ({
        value: city.psgc_code,
        label: [city.name, city.province].filter(Boolean).join(", "),
        hint: city.region ?? undefined,
      })),
    [cities],
  );

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <div className="border-t border-stone-200 pt-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Physical address
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Use the same detailed address shown on your Google Business Profile.
            Adding an address is optional, but street, city, barangay, and postal
            code must be complete together. Street-level details stay private and
            are only shared when you place a booking.
          </p>
        </div>
      </div>
      <div className="sm:col-span-2">
        <Field
          label="Street address"
          htmlFor={`${idPrefix}-line1`}
          hint="Building number and street name. Required when adding an address."
        >
          <input
            id={`${idPrefix}-line1`}
            className={inputClass}
            value={value.address}
            onChange={(event) => onChange({ address: event.target.value })}
            placeholder="e.g. 123 Rizal Street"
            autoComplete="address-line1"
            maxLength={300}
          />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field
          label="Apartment, suite, floor, or building"
          htmlFor={`${idPrefix}-line2`}
          hint="Optional. Add a unit, floor, building, or landmark detail."
        >
          <input
            id={`${idPrefix}-line2`}
            className={inputClass}
            value={value.addressLine2}
            onChange={(event) => onChange({ addressLine2: event.target.value })}
            placeholder="e.g. Unit 2B, 3rd Floor, Rizal Commercial Center"
            autoComplete="address-line2"
            maxLength={200}
          />
        </Field>
      </div>
      <Field
        label="Barangay"
        htmlFor={`${idPrefix}-barangay`}
        hint="Required when adding an address."
      >
        <input
          id={`${idPrefix}-barangay`}
          className={inputClass}
          value={value.barangay}
          onChange={(event) => onChange({ barangay: event.target.value })}
          placeholder="e.g. Barangay San Antonio"
          autoComplete="address-level3"
          maxLength={120}
        />
      </Field>
      <Field label="City or municipality" htmlFor={`${idPrefix}-city`}>
        <SearchableSelect
          id={`${idPrefix}-city`}
          value={value.cityCode}
          onChange={(cityCode) => onChange({ cityCode })}
          options={cityOptions}
          placeholder="Search a city"
        />
      </Field>
      <Field
        label="Province"
        htmlFor={`${idPrefix}-province`}
        hint="Filled automatically from the selected city."
      >
        <input
          id={`${idPrefix}-province`}
          className={inputClass}
          value={
            selectedCity?.province ??
            (value.cityCode ? "No province recorded" : "")
          }
          placeholder="Select a city first"
          readOnly
        />
      </Field>
      <Field
        label="Postal code"
        htmlFor={`${idPrefix}-postal`}
        hint="4-digit Philippine postal code. Required when adding an address."
      >
        <input
          id={`${idPrefix}-postal`}
          className={inputClass}
          value={value.postalCode}
          onChange={(event) =>
            onChange({ postalCode: event.target.value.replace(/\D/g, "") })
          }
          placeholder="e.g. 1000"
          autoComplete="postal-code"
          inputMode="numeric"
          maxLength={4}
          pattern="[0-9]{4}"
        />
      </Field>
      <Field label="Country or region" htmlFor={`${idPrefix}-country`}>
        <input
          id={`${idPrefix}-country`}
          className={inputClass}
          value="Philippines"
          readOnly
        />
      </Field>
      <div className="sm:col-span-2">
        <Field
          label="Google Maps link"
          htmlFor={`${idPrefix}-maps`}
          hint="Optional. Paste a Google Maps share link for an exact pin. This is private and never shown on your public profile."
        >
          <input
            id={`${idPrefix}-maps`}
            className={inputClass}
            value={value.googleMapsUrl}
            onChange={(event) => onChange({ googleMapsUrl: event.target.value })}
            placeholder="https://maps.app.goo.gl/…"
            maxLength={500}
          />
        </Field>
      </div>
      {showLandmark ? (
        <div className="sm:col-span-2">
          <Field
            label="Landmark or access notes"
            htmlFor={`${idPrefix}-landmark`}
            hint="Optional. Shared with your service provider when you book."
          >
            <textarea
              id={`${idPrefix}-landmark`}
              className={textareaClass}
              value={value.landmarkNote}
              onChange={(event) => onChange({ landmarkNote: event.target.value })}
              rows={3}
              maxLength={500}
            />
          </Field>
        </div>
      ) : null}
    </div>
  );
}
