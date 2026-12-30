"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AddressFields,
  addressFromProfile,
  validateAddress,
  type AddressValue,
} from "@/components/address-fields";
import { useAuth } from "@/components/auth-provider";
import {
  AdditionalMobileNumbers,
  MobileNumberInput,
} from "@/components/mobile-numbers";
import { useProfileConfirmation } from "@/components/profile-confirmation";
import { TwoFactorSettings } from "@/components/two-factor-settings";
import {
  Alert,
  Avatar,
  buttonClass,
  Field,
  inputClass,
  PageLoader,
} from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import type { MarketplaceLocation, UnifiedProfile } from "@/lib/marketplace";
import type { User } from "@/lib/types";
import {
  buildMobilePayload,
  localMobileDigits,
} from "@/lib/phone";
import { formatProfileAddress } from "@/lib/utils";

export default function ProfileClient() {
  const { user, updateUser } = useAuth();
  const { ensureConfirmation, clearConfirmation } = useProfileConfirmation();
  const [profile, setProfile] = useState<UnifiedProfile | null>(null);
  const [cities, setCities] = useState<MarketplaceLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [phone, setPhone] = useState(() =>
    localMobileDigits(user?.phone_e164 ?? user?.phone),
  );
  const [additionalPhones, setAdditionalPhones] = useState<string[]>(() =>
    (user?.additional_phones ?? []).map(localMobileDigits),
  );
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url ?? "");
  const [address, setAddress] = useState<AddressValue>(() =>
    addressFromProfile(user ?? {}),
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      api<UnifiedProfile>("/api/v1/profile"),
      api<MarketplaceLocation[]>("/api/v1/locations/cities?limit=100", {
        auth: false,
      }),
    ])
      .then(([profileData, cityData]) => {
        if (!active) return;
        setProfile(profileData);
        setCities(cityData);
        setDisplayName(profileData.user.display_name ?? "");
        setPhone(
          localMobileDigits(
            profileData.user.phone_e164 ?? profileData.user.phone,
          ),
        );
        setAdditionalPhones(
          (profileData.user.additional_phones ?? []).map(localMobileDigits),
        );
        setAddress(addressFromProfile(profileData.user));
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) return null;
  if (loading || !profile) {
    return <PageLoader label="Loading your profile…" />;
  }

  async function withConfirmation<T>(
    needsConfirmation: boolean,
    run: (headers: Record<string, string>) => Promise<T>,
  ): Promise<T> {
    if (!needsConfirmation) return run({});
    let token = await ensureConfirmation();
    try {
      return await run({ "X-Profile-Confirmation": token });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 428) throw err;
      clearConfirmation();
      token = await ensureConfirmation();
      return run({ "X-Profile-Confirmation": token });
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setError("");
    setNotice("");
    if (!fullName.trim()) {
      setError("Full name is required.");
      return;
    }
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
      mobile.primary !== (user.phone_e164 ?? user.phone) ||
      JSON.stringify(mobile.additional) !==
        JSON.stringify(user.additional_phones ?? []);
    const needsConfirmation = user.has_password !== false && phoneChanged;
    setSaving(true);
    try {
      const result = await withConfirmation(needsConfirmation, async (headers) => {
        const updatedUser = await api<User>("/api/auth/me", {
          method: "PATCH",
          headers,
          body: {
            full_name: fullName.trim(),
            display_name: displayName.trim() || null,
            phone: mobile.primary,
            additional_phones: mobile.additional,
            avatar_url: avatarUrl || null,
          },
        });
        const updatedProfile = await api<UnifiedProfile>("/api/v1/profile", {
          method: "PATCH",
          headers,
          body: {
            primary_psgc_code: address.cityCode || null,
            address: address.address || null,
            address_line2: address.addressLine2 || null,
            barangay: address.barangay || null,
            postal_code: address.postalCode || null,
            google_maps_url: address.googleMapsUrl || null,
            landmark_note: address.landmarkNote || null,
          },
        });
        return { updatedUser, updatedProfile };
      });
      updateUser(result.updatedUser);
      setProfile(result.updatedProfile);
      setNotice("Profile updated.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarSaving(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const result = await withConfirmation(false, async (headers) => {
        const upload = await api<{ url: string }>("/api/uploads/avatar", {
          method: "POST",
          formData,
        });
        const updatedUser = await api<User>("/api/auth/me", {
          method: "PATCH",
          headers,
          body: { avatar_url: upload.url },
        });
        return { url: upload.url, updatedUser };
      });
      setAvatarUrl(result.url);
      updateUser(result.updatedUser);
      setNotice("Avatar updated.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAvatarSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[a-zA-Z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      setPasswordError(
        "Use at least 8 characters with at least one letter and one number.",
      );
      return;
    }
    setPasswordSaving(true);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
      clearConfirmation();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice("Password updated.");
    } catch (err) {
      setPasswordError(errorMessage(err));
    } finally {
      setPasswordSaving(false);
    }
  }

  const addressPreview = formatProfileAddress(profile.user, false);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
      <div className="space-y-6">
        <form
          onSubmit={saveProfile}
          className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Profile details
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Update the name, contact details, avatar, and address shown across
            your business dashboard and personal services account.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="profile-full-name">
              <input
                id="profile-full-name"
                className={inputClass}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                minLength={2}
                required
              />
            </Field>
            <Field label="Display name" htmlFor="profile-display-name">
              <input
                id="profile-display-name"
                className={inputClass}
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="How customers see you"
              />
            </Field>
            <Field
              label="Mobile number"
              htmlFor="profile-phone"
              hint="Required. Enter the 10 digits after +63."
            >
              <MobileNumberInput
                id="profile-phone"
                value={phone}
                onChange={setPhone}
              />
            </Field>
            <AdditionalMobileNumbers
              values={additionalPhones}
              onChange={setAdditionalPhones}
              idPrefix="profile-additional-phone"
            />
            <Field
              label="Email"
              htmlFor="profile-email"
              hint="Email changes are not supported yet."
            >
              <input
                id="profile-email"
                className={inputClass}
                value={user.email}
                disabled
              />
            </Field>
            <div className="sm:col-span-2">
              <AddressFields
                value={address}
                onChange={(patch) =>
                  setAddress((current) => ({ ...current, ...patch }))
                }
                cities={cities}
                idPrefix="dashboard-address"
              />
            </div>
          </div>
          {addressPreview ? (
            <p className="mt-4 rounded-xl bg-stone-50 px-4 py-3 text-xs leading-5 text-slate-500">
              Saved address: {addressPreview}
            </p>
          ) : null}
          {error ? (
            <div className="mt-4">
              <Alert>{error}</Alert>
            </div>
          ) : null}
          {notice ? (
            <div className="mt-4">
              <Alert tone="success">{notice}</Alert>
            </div>
          ) : null}
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              className={buttonClass("primary", "sm")}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>

        <form
          onSubmit={changePassword}
          className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Change password
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Enter your current password, then choose a new one. Changing your
            password signs out any profile confirmations.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="Current password"
                htmlFor="profile-current-password"
              >
                <input
                  id="profile-current-password"
                  type="password"
                  className={inputClass}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
              </Field>
            </div>
            <Field label="New password" htmlFor="profile-new-password">
              <input
                id="profile-new-password"
                type="password"
                className={inputClass}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <Field label="Confirm new password" htmlFor="profile-confirm-password">
              <input
                id="profile-confirm-password"
                type="password"
                className={inputClass}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
          </div>
          {passwordError ? (
            <div className="mt-4">
              <Alert>{passwordError}</Alert>
            </div>
          ) : null}
          {passwordNotice ? (
            <div className="mt-4">
              <Alert tone="success">{passwordNotice}</Alert>
            </div>
          ) : null}
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              className={buttonClass("secondary", "sm")}
              disabled={passwordSaving}
            >
              {passwordSaving ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </div>

      <div className="space-y-6">
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Avatar</h2>
          <p className="mt-1 text-sm text-slate-500">
            Square images work best. Maximum 5 MB.
          </p>
          <div className="mt-5 flex items-center gap-4">
            <Avatar
              name={fullName || user.full_name}
              seed={user.id}
              url={avatarUrl || undefined}
              size="lg"
            />
            <div>
              <label
                htmlFor="profile-avatar"
                className={buttonClass("secondary", "sm", "cursor-pointer")}
              >
                {avatarSaving ? "Uploading…" : "Upload avatar"}
              </label>
              <input
                id="profile-avatar"
                type="file"
                accept="image/gif,image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={uploadAvatar}
                disabled={avatarSaving}
              />
            </div>
          </div>
        </section>

        <TwoFactorSettings />
      </div>
    </div>
  );
}
