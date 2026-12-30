"use client";

import { useState, type FormEvent } from "react";
import {
  AddressFields,
  addressFromProfile,
  validateAddress,
} from "@/components/address-fields";
import {
  AdditionalMobileNumbers,
  MobileNumberInput,
} from "@/components/mobile-numbers";
import { useProfileConfirmation } from "@/components/profile-confirmation";
import {
  Badge,
  buttonClass,
  Field,
  inputClass,
  selectClass,
} from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import {
  verificationLabels,
  type MarketplaceLocation,
  type UnifiedProfile,
  type VerificationType,
} from "@/lib/marketplace";
import { buildMobilePayload, localMobileDigits } from "@/lib/phone";

type Props = {
  profile: UnifiedProfile;
  cities: MarketplaceLocation[];
  onSaved: (profile: UnifiedProfile) => void;
};

export function ProfileEditor({ profile, cities, onSaved }: Props) {
  const { ensureConfirmation, clearConfirmation } = useProfileConfirmation();
  const [displayName, setDisplayName] = useState(profile.user.display_name ?? "");
  const [phone, setPhone] = useState(() =>
    localMobileDigits(profile.user.phone_e164 ?? profile.user.phone),
  );
  const [additionalPhones, setAdditionalPhones] = useState<string[]>(() =>
    (profile.user.additional_phones ?? []).map(localMobileDigits),
  );
  const [address, setAddress] = useState(() => addressFromProfile(profile.user));
  const [providerActive, setProviderActive] = useState(profile.user.is_provider_active);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [verificationType, setVerificationType] = useState<VerificationType>("GOV_ID");
  const [credential, setCredential] = useState("");
  const [documentUrl, setDocumentUrl] = useState("");
  const [verificationSaving, setVerificationSaving] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const mobile = buildMobilePayload(phone, additionalPhones);
    if (mobile.error) {
      setError(mobile.error);
      return;
    }
    const addressError = validateAddress(address);
    if (addressError) {
      setError(addressError);
      return;
    }
    const phoneChanged =
      mobile.primary !==
        (profile.user.phone_e164 ?? profile.user.phone) ||
      JSON.stringify(mobile.additional) !==
        JSON.stringify(profile.user.additional_phones ?? []);
    const needsConfirmation =
      profile.user.has_password !== false && phoneChanged;
    setSaving(true);
    try {
      const body = {
        display_name: displayName || null,
        phone: mobile.primary,
        additional_phones: mobile.additional,
        primary_psgc_code: address.cityCode || null,
        address: address.address || null,
        address_line2: address.addressLine2 || null,
        barangay: address.barangay || null,
        postal_code: address.postalCode || null,
        google_maps_url: address.googleMapsUrl || null,
        landmark_note: address.landmarkNote || null,
        is_provider_active: providerActive,
      };
      let next: UnifiedProfile;
      if (!needsConfirmation) {
        next = await api<UnifiedProfile>("/api/v1/profile", {
          method: "PATCH",
          body,
        });
      } else {
        let confirmation = await ensureConfirmation();
        try {
          next = await api<UnifiedProfile>("/api/v1/profile", {
            method: "PATCH",
            headers: { "X-Profile-Confirmation": confirmation },
            body,
          });
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 428) throw err;
          clearConfirmation();
          confirmation = await ensureConfirmation();
          next = await api<UnifiedProfile>("/api/v1/profile", {
            method: "PATCH",
            headers: { "X-Profile-Confirmation": confirmation },
            body,
          });
        }
      }
      onSaved(next);
      setMessage("Profile updated.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function submitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerificationSaving(true);
    setVerificationError("");
    setVerificationMessage("");
    try {
      await api("/api/v1/profile/verifications", {
        method: "POST",
        body: {
          type: verificationType,
          credential_number: credential || null,
          document_url: documentUrl || null,
        },
      });
      setCredential("");
      setDocumentUrl("");
      setVerificationMessage("Verification submitted for review.");
      const next = await api<UnifiedProfile>("/api/v1/profile");
      onSaved(next);
    } catch (err) {
      setVerificationError(errorMessage(err));
    } finally {
      setVerificationSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
      <form onSubmit={saveProfile} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Unified profile</h2>
        <p className="mt-1 text-sm text-slate-500">
          One account can book services as a seeker and offer services as a
          provider at the same time.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Display name" htmlFor="display-name">
            <input
              id="display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className={inputClass}
              placeholder="How customers see you"
            />
          </Field>
          <Field
            label="Mobile number"
            htmlFor="phone"
            hint="Required. Enter the 10 digits after +63."
          >
            <MobileNumberInput id="phone" value={phone} onChange={setPhone} />
          </Field>
          <AdditionalMobileNumbers
            values={additionalPhones}
            onChange={setAdditionalPhones}
            idPrefix="service-additional-phone"
          />
          <div className="sm:col-span-2">
            <AddressFields
              value={address}
              onChange={(patch) =>
                setAddress((current) => ({ ...current, ...patch }))
              }
              cities={cities}
              idPrefix="service-address"
            />
          </div>
          <label className="sm:col-span-2 flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={providerActive}
              onChange={(event) => setProviderActive(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-600"
            />
            <span>
              <span className="block font-semibold text-slate-900">Also offer services</span>
              <span className="block text-xs text-slate-500">
                Enable provider mode when you are ready to publish service cards.
              </span>
            </span>
          </label>
        </div>
        {error ? (
          <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        ) : null}
        {message ? (
          <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
        ) : null}
        <div className="mt-5">
          <button type="submit" disabled={saving} className={buttonClass("primary", "sm")}>
            {saving ? "Saving…" : "Save profile"}
          </button>
        </div>
      </form>

      <div className="space-y-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Verification & badges</h2>
          <p className="mt-1 text-sm text-slate-500">
            Submit government IDs, clearances, licenses, or sports
            certifications. Pending items stay private until approved.
          </p>
          <form onSubmit={submitVerification} className="mt-4 space-y-3">
            <Field label="Credential type" htmlFor="verification-type">
              <select
                id="verification-type"
                value={verificationType}
                onChange={(event) => setVerificationType(event.target.value as VerificationType)}
                className={selectClass}
              >
                {Object.entries(verificationLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Credential number" htmlFor="credential-number">
              <input
                id="credential-number"
                value={credential}
                onChange={(event) => setCredential(event.target.value)}
                className={inputClass}
                placeholder="Optional"
              />
            </Field>
            <Field label="Document URL" htmlFor="document-url">
              <input
                id="document-url"
                value={documentUrl}
                onChange={(event) => setDocumentUrl(event.target.value)}
                className={inputClass}
                placeholder="https://…"
              />
            </Field>
            {verificationError ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{verificationError}</p>
            ) : null}
            {verificationMessage ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{verificationMessage}</p>
            ) : null}
            <button
              type="submit"
              disabled={verificationSaving}
              className={buttonClass("secondary", "sm")}
            >
              {verificationSaving ? "Submitting…" : "Submit verification"}
            </button>
          </form>
          <div className="mt-5 space-y-2">
            {profile.verifications.length === 0 ? (
              <p className="text-sm text-slate-500">No verification records yet.</p>
            ) : (
              profile.verifications.map((verification) => (
                <div
                  key={verification.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                >
                  <span className="text-slate-700">{verificationLabels[verification.type]}</span>
                  <Badge
                    tone={
                      verification.status === "VERIFIED"
                        ? "emerald"
                        : verification.status === "REJECTED"
                          ? "rose"
                          : "amber"
                    }
                  >
                    {verification.status.toLowerCase()}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
