"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  buttonClass,
  Field,
  inputClass,
  PageLoader,
  Spinner,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import type { SiteSettings } from "@/lib/types";
import { AdminPaymentsClient } from "../payments/payments-client";

type Tab = "integrations" | "payments";

const tabs: Array<{ value: Tab; label: string }> = [
  { value: "integrations", label: "Google Analytics & Ads" },
  { value: "payments", label: "Payments" },
];

export function AdminSettingsClient({ initialTab = "integrations" }: { initialTab?: Tab }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab = tabParam === "payments" ? "payments" : initialTab === "payments" && !tabParam ? "payments" : "integrations";

  const [form, setForm] = useState({
    google_analytics_id: "",
    google_adsense_client: "",
    google_adsense_slot: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api<SiteSettings>("/api/admin/settings")
      .then((data) => {
        if (!active) return;
        setForm({
          google_analytics_id: data.google_analytics_id ?? "",
          google_adsense_client: data.google_adsense_client ?? "",
          google_adsense_slot: data.google_adsense_slot ?? "",
        });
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
  }, []);

  function setTab(next: Tab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await api<SiteSettings>("/api/admin/settings", {
        method: "PATCH",
        body: {
          google_analytics_id: form.google_analytics_id.trim() || null,
          google_adsense_client: form.google_adsense_client.trim() || null,
          google_adsense_slot: form.google_adsense_slot.trim() || null,
        },
      });
      setForm({
        google_analytics_id: saved.google_analytics_id ?? "",
        google_adsense_client: saved.google_adsense_client ?? "",
        google_adsense_slot: saved.google_adsense_slot ?? "",
      });
      setNotice("Settings saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-violet-700">
          Admin settings
        </p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
          Settings
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Manage integrations and payment operations.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setTab(item.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              tab === item.value
                ? "bg-violet-600 text-white"
                : "bg-stone-100 text-slate-600 hover:bg-stone-200",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "payments" ? (
        <AdminPaymentsClient />
      ) : loading ? (
        <PageLoader label="Loading settings…" />
      ) : (
        <div className="mx-auto max-w-3xl space-y-6">
          {error ? <Alert>{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}

          <form
            onSubmit={submit}
            className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
          >
            <Field label="Google Analytics Measurement ID" htmlFor="google_analytics_id" hint="Example: G-XXXXXXXXXX">
              <input
                id="google_analytics_id"
                className={inputClass}
                value={form.google_analytics_id}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    google_analytics_id: event.target.value,
                  }))
                }
                placeholder="G-XXXXXXXXXX"
              />
            </Field>

            <Field label="Google AdSense client ID" htmlFor="google_adsense_client" hint="Example: ca-pub-1234567890123456">
              <input
                id="google_adsense_client"
                className={inputClass}
                value={form.google_adsense_client}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    google_adsense_client: event.target.value,
                  }))
                }
                placeholder="ca-pub-..."
              />
            </Field>

            <Field label="Default AdSense slot ID" htmlFor="google_adsense_slot" hint="Used when a page slot is not configured.">
              <input
                id="google_adsense_slot"
                className={inputClass}
                value={form.google_adsense_slot}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    google_adsense_slot: event.target.value,
                  }))
                }
                placeholder="1234567890"
              />
            </Field>

            <div className="flex items-center gap-3">
              <button type="submit" className={buttonClass("primary")} disabled={saving}>
                {saving ? <Spinner className="h-4 w-4" /> : null}
                Save settings
              </button>
              <p className="text-xs text-slate-500">Changes apply on the next page load.</p>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
