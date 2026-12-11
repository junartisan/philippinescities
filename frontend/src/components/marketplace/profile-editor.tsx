"use client";

import { useState, type FormEvent } from "react";
import { Badge, buttonClass, Field, inputClass, selectClass, textareaClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  verificationLabels,
  type MarketplaceLocation,
  type UnifiedProfile,
  type VerificationType,
} from "@/lib/marketplace";

type Props = {
  profile: UnifiedProfile;
  cities: MarketplaceLocation[];
  onSaved: (profile: UnifiedProfile) => void;
};

export function ProfileEditor({ profile, cities, onSaved }: Props) {
  const [displayName, setDisplayName] = useState(profile.user.display_name ?? "");
  const [phone, setPhone] = useState(profile.user.phone_e164 ?? "");
  const [cityCode, setCityCode] = useState(profile.user.primary_psgc_code ?? "");
  const [barangay, setBarangay] = useState(profile.user.barangay ?? "");
  const [landmark, setLandmark] = useState(profile.user.landmark_note ?? "");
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
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const next = await api<UnifiedProfile>("/api/v1/profile", {
        method: "PATCH",
        body: {
          display_name: displayName || null,
          phone_e164: phone || null,
          primary_psgc_code: cityCode || null,
          barangay: barangay || null,
          landmark_note: landmark || null,
          is_provider_active: providerActive,
        },
      });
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
          <Field label="Phone (E.164)" htmlFor="phone">
            <input
              id="phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className={inputClass}
              placeholder="+639171234567"
            />
          </Field>
          <Field label="Primary city" htmlFor="primary-city">
            <select
              id="primary-city"
              value={cityCode}
              onChange={(event) => setCityCode(event.target.value)}
              className={selectClass}
            >
              <option value="">Select a city</option>
              {cities.map((city) => (
                <option key={city.psgc_code} value={city.psgc_code}>
                  {[city.name, city.province].filter(Boolean).join(", ")}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Barangay" htmlFor="barangay">
            <input
              id="barangay"
              value={barangay}
              onChange={(event) => setBarangay(event.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Landmark or access notes"
              htmlFor="landmark"
              hint="Optional. Only share what you are comfortable showing publicly."
            >
              <textarea
                id="landmark"
                value={landmark}
                onChange={(event) => setLandmark(event.target.value)}
                className={textareaClass}
                rows={3}
              />
            </Field>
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
