"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ImageIcon, Trash2, Upload } from "lucide-react";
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
import type { AdminSiteSettings, FeaturedPlan, SubscriptionPlan } from "@/lib/types";
import { AdminPaymentsClient } from "../payments/payments-client";

type Tab = "analytics" | "adsense" | "facebook" | "branding" | "banner" | "payments" | "plans";

const tabs: Array<{ value: Tab; label: string }> = [
  { value: "analytics", label: "Google Analytics" },
  { value: "adsense", label: "Google AdSense" },
  { value: "facebook", label: "Social login" },
  { value: "branding", label: "Logo & favicon" },
  { value: "banner", label: "Landing banner" },
  { value: "payments", label: "Payments" },
  { value: "plans", label: "Subscription plans" },
];

export function AdminSettingsClient({ initialTab = "analytics" }: { initialTab?: Tab }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab =
    tabParam === "analytics" ||
    tabParam === "adsense" ||
    tabParam === "branding" ||
    tabParam === "banner" ||
    tabParam === "payments" ||
    tabParam === "plans" ||
    tabParam === "facebook"
      ? tabParam
      : tabParam === "integrations"
        ? "analytics"
        : initialTab;

  const [form, setForm] = useState({
    google_analytics_id: "",
    google_adsense_enabled: true,
    google_adsense_client: "",
    google_adsense_slot: "",
    google_adsense_header_slot: "",
    google_adsense_in_article_slot: "",
    google_adsense_sidebar_slot: "",
    google_adsense_auto_ads: false,
    site_logo_url: "",
    site_favicon_url: "",
    landing_banner_url: "",
    facebook_app_id: "",
    facebook_app_secret: "",
    facebook_graph_version: "v23.0",
    social_login_enabled: true,
    google_login_enabled: true,
    facebook_login_enabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "favicon" | "banner" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [plansBusy, setPlansBusy] = useState(false);
  const [featuredPlans, setFeaturedPlans] = useState<FeaturedPlan[]>([]);
  const [featuredPlansBusy, setFeaturedPlansBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<AdminSiteSettings>("/api/admin/settings"),
      api<SubscriptionPlan[]>("/api/admin/subscription-plans").catch(() => [] as SubscriptionPlan[]),
      api<FeaturedPlan[]>("/api/admin/featured-plans").catch(() => [] as FeaturedPlan[]),
    ])
      .then(([data, planData, featuredPlanData]) => {
        if (!active) return;
        setForm({
          google_analytics_id: data.google_analytics_id ?? "",
          google_adsense_enabled: data.google_adsense_enabled ?? true,
          google_adsense_client: data.google_adsense_client ?? "",
          google_adsense_slot: data.google_adsense_slot ?? "",
          google_adsense_header_slot: data.google_adsense_header_slot ?? "",
          google_adsense_in_article_slot: data.google_adsense_in_article_slot ?? "",
          google_adsense_sidebar_slot: data.google_adsense_sidebar_slot ?? "",
          google_adsense_auto_ads: data.google_adsense_auto_ads ?? false,
          site_logo_url: data.site_logo_url ?? "",
          site_favicon_url: data.site_favicon_url ?? "",
          landing_banner_url: data.landing_banner_url ?? "",
          facebook_app_id: data.facebook_app_id ?? "",
          facebook_app_secret: data.facebook_app_secret ?? "",
          facebook_graph_version: data.facebook_graph_version ?? "v23.0",
          social_login_enabled: data.social_login_enabled ?? true,
          google_login_enabled: data.google_login_enabled ?? true,
          facebook_login_enabled: data.facebook_login_enabled ?? true,
        });
        setPlans(planData);
        setFeaturedPlans(featuredPlanData);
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

  async function uploadBranding(kind: "logo" | "favicon" | "banner", file: File) {
    setUploading(kind);
    setError("");
    setNotice("");
    const formData = new FormData();
    formData.append("file", file);
    try {
      const result = await api<{ url: string }>("/api/uploads/branding", {
        method: "POST",
        formData,
      });
      const key =
        kind === "logo"
          ? "site_logo_url"
          : kind === "favicon"
            ? "site_favicon_url"
            : "landing_banner_url";
      const label = kind === "logo" ? "Logo" : kind === "favicon" ? "Favicon" : "Landing banner";
      setForm((current) => ({ ...current, [key]: result.url }));
      setNotice(`${label} uploaded. Click “Save settings” to apply.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(null);
    }
  }

  function clearBranding(kind: "logo" | "favicon" | "banner") {
    const key =
      kind === "logo"
        ? "site_logo_url"
        : kind === "favicon"
          ? "site_favicon_url"
          : "landing_banner_url";
    setForm((current) => ({ ...current, [key]: "" }));
    setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await api<AdminSiteSettings>("/api/admin/settings", {
        method: "PATCH",
        body: {
          google_analytics_id: form.google_analytics_id.trim() || null,
          google_adsense_enabled: form.google_adsense_enabled,
          google_adsense_client: form.google_adsense_client.trim() || null,
          google_adsense_slot: form.google_adsense_slot.trim() || null,
          google_adsense_header_slot: form.google_adsense_header_slot.trim() || null,
          google_adsense_in_article_slot: form.google_adsense_in_article_slot.trim() || null,
          google_adsense_sidebar_slot: form.google_adsense_sidebar_slot.trim() || null,
          google_adsense_auto_ads: form.google_adsense_auto_ads,
          site_logo_url: form.site_logo_url.trim() || null,
          site_favicon_url: form.site_favicon_url.trim() || null,
          landing_banner_url: form.landing_banner_url.trim() || null,
          facebook_app_id: form.facebook_app_id.trim() || null,
          facebook_app_secret: form.facebook_app_secret.trim() || null,
          facebook_graph_version: form.facebook_graph_version.trim() || null,
          social_login_enabled: form.social_login_enabled,
          google_login_enabled: form.google_login_enabled,
          facebook_login_enabled: form.facebook_login_enabled,
        },
      });
      setForm({
        google_analytics_id: saved.google_analytics_id ?? "",
        google_adsense_enabled: saved.google_adsense_enabled ?? true,
        google_adsense_client: saved.google_adsense_client ?? "",
        google_adsense_slot: saved.google_adsense_slot ?? "",
        google_adsense_header_slot: saved.google_adsense_header_slot ?? "",
        google_adsense_in_article_slot: saved.google_adsense_in_article_slot ?? "",
        google_adsense_sidebar_slot: saved.google_adsense_sidebar_slot ?? "",
        google_adsense_auto_ads: saved.google_adsense_auto_ads ?? false,
        site_logo_url: saved.site_logo_url ?? "",
        site_favicon_url: saved.site_favicon_url ?? "",
        landing_banner_url: saved.landing_banner_url ?? "",
        facebook_app_id: saved.facebook_app_id ?? "",
        facebook_app_secret: saved.facebook_app_secret ?? "",
        facebook_graph_version: saved.facebook_graph_version ?? "v23.0",
        social_login_enabled: saved.social_login_enabled ?? true,
        google_login_enabled: saved.google_login_enabled ?? true,
        facebook_login_enabled: saved.facebook_login_enabled ?? true,
      });
      setNotice("Settings saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function savePlan(plan: SubscriptionPlan) {
    setPlansBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await api<SubscriptionPlan>(`/api/admin/subscription-plans/${plan.key}`, {
        method: "PATCH",
        body: {
          amount_php: Number(plan.amount_php) || 0,
          max_categories: Number(plan.max_categories) || 1,
          is_active: plan.is_active,
          name: plan.name,
        },
      });
      setPlans((prev) => prev.map((p) => (p.key === saved.key ? saved : p)));
      setNotice(`${saved.name} saved.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPlansBusy(false);
    }
  }

  async function saveFeaturedPlan(plan: FeaturedPlan) {
    setFeaturedPlansBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await api<FeaturedPlan>(`/api/admin/featured-plans/${plan.key}`, {
        method: "PATCH",
        body: { amount_php: Number(plan.amount_php) || 0, is_active: plan.is_active, name: plan.name },
      });
      setFeaturedPlans((prev) => prev.map((p) => (p.key === saved.key ? saved : p)));
      setNotice(`${saved.name} saved.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setFeaturedPlansBusy(false);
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
      ) : tab === "facebook" ? (
        <div className="mx-auto max-w-3xl space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}
          <form onSubmit={submit} className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Social login</h3>
              <p className="mt-1 text-sm text-slate-500">
                Turn social sign-in on or off. A provider also needs valid credentials configured to appear on the login page.
              </p>
            </div>
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Enable social login</p>
                  <p className="mt-0.5 text-xs text-slate-500">Master switch for Google and Facebook sign-in.</p>
                </div>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-stone-300 text-violet-600"
                  checked={form.social_login_enabled}
                  onChange={(e) => setForm((c) => ({ ...c, social_login_enabled: e.target.checked }))}
                />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Google login</p>
                  <p className="mt-0.5 text-xs text-slate-500">Uses the server&apos;s Google OAuth credentials.</p>
                </div>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-stone-300 text-violet-600"
                  checked={form.google_login_enabled}
                  onChange={(e) => setForm((c) => ({ ...c, google_login_enabled: e.target.checked }))}
                  disabled={!form.social_login_enabled}
                />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Facebook login</p>
                  <p className="mt-0.5 text-xs text-slate-500">Uses the Facebook app credentials below.</p>
                </div>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-stone-300 text-violet-600"
                  checked={form.facebook_login_enabled}
                  onChange={(e) => setForm((c) => ({ ...c, facebook_login_enabled: e.target.checked }))}
                  disabled={!form.social_login_enabled}
                />
              </label>
            </div>

            <div className="border-t border-stone-200 pt-5">
              <h4 className="text-sm font-semibold text-slate-900">Facebook app credentials</h4>
              <p className="mt-1 text-sm text-slate-500">
                Used by “Continue with Facebook”. Leave blank to fall back to server environment values.
              </p>
            </div>
            <Field label="Facebook App ID" htmlFor="facebook_app_id">
              <input id="facebook_app_id" className={inputClass} value={form.facebook_app_id} onChange={(e)=>setForm((c)=>({...c,facebook_app_id:e.target.value}))} placeholder="1234567890" />
            </Field>
            <Field label="Facebook App Secret" htmlFor="facebook_app_secret" hint="Stored in site settings; only admins can view this page.">
              <input id="facebook_app_secret" type="password" className={inputClass} value={form.facebook_app_secret} onChange={(e)=>setForm((c)=>({...c,facebook_app_secret:e.target.value}))} placeholder="App secret" />
            </Field>
            <Field label="Graph API version" htmlFor="facebook_graph_version" hint="Example: v23.0">
              <input id="facebook_graph_version" className={inputClass} value={form.facebook_graph_version} onChange={(e)=>setForm((c)=>({...c,facebook_graph_version:e.target.value}))} placeholder="v23.0" />
            </Field>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Facebook app checklist</p>
              <p className="mt-1">Valid OAuth Redirect URI: <code className="rounded bg-white/70 px-1">https://api.philippinescities.com/api/auth/oauth/facebook/callback</code></p>
              <p className="mt-1">Also set App Domains/Site URL in Facebook and make the app available to users (Live mode or allowed testers) to avoid “feature unavailable”.</p>
            </div>
            <div className="flex justify-end">
              <button type="submit" className={buttonClass("primary")} disabled={saving}>
                {saving ? <Spinner className="h-4 w-4" /> : null}
                Save settings
              </button>
            </div>
          </form>
        </div>
      ) : tab === "plans" ? (
        <div className="mx-auto max-w-3xl space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">Subscription plans</h3>
            <p className="mt-1 text-sm text-slate-500">Set amounts (PHP) and category limits for Basic, Standard, and Premium tiers. Listings without an active subscription get 1 category.</p>
            <div className="mt-5 space-y-4">
              {plans.map((plan) => (
                <div key={plan.key} className="grid gap-3 rounded-xl border border-stone-200 p-4 sm:grid-cols-[1fr_150px_150px_120px_auto] sm:items-end">
                  <Field label="Plan name" htmlFor={`plan-name-${plan.key}`}>
                    <input id={`plan-name-${plan.key}`} className={inputClass} value={plan.name} onChange={(e)=>setPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,name:e.target.value}:x))} />
                  </Field>
                  <Field label="Amount (PHP)" htmlFor={`plan-amount-${plan.key}`} hint={plan.interval}>
                    <input id={`plan-amount-${plan.key}`} type="number" min={0} className={inputClass} value={plan.amount_php} onChange={(e)=>setPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,amount_php:Number(e.target.value)}:x))} />
                  </Field>
                  <Field label="Max categories" htmlFor={`plan-categories-${plan.key}`} hint="Including primary">
                    <input id={`plan-categories-${plan.key}`} type="number" min={1} max={20} className={inputClass} value={plan.max_categories} onChange={(e)=>setPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,max_categories:Number(e.target.value)}:x))} />
                  </Field>
                  <label className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm text-slate-700">
                    <input type="checkbox" checked={plan.is_active} onChange={(e)=>setPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,is_active:e.target.checked}:x))} />
                    Active
                  </label>
                  <button type="button" className={buttonClass("primary","sm")} disabled={plansBusy} onClick={()=>void savePlan(plan)}>
                    {plansBusy ? <Spinner className="h-4 w-4" /> : null}
                    Save
                  </button>
                </div>
              ))}
              {plans.length === 0 ? <p className="text-sm text-slate-500">No plans found.</p> : null}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">Featured listing plans</h3>
            <p className="mt-1 text-sm text-slate-500">Set monthly featured-listing amount (PHP) shown to owners when requesting featured placement.</p>
            <div className="mt-5 space-y-4">
              {featuredPlans.map((plan) => (
                <div key={plan.key} className="grid gap-3 rounded-xl border border-stone-200 p-4 sm:grid-cols-[1fr_180px_120px_auto] sm:items-end">
                  <Field label="Plan name" htmlFor={`featured-plan-name-${plan.key}`}>
                    <input id={`featured-plan-name-${plan.key}`} className={inputClass} value={plan.name} onChange={(e)=>setFeaturedPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,name:e.target.value}:x))} />
                  </Field>
                  <Field label="Amount (PHP)" htmlFor={`featured-plan-amount-${plan.key}`} hint={plan.interval}>
                    <input id={`featured-plan-amount-${plan.key}`} type="number" min={0} className={inputClass} value={plan.amount_php} onChange={(e)=>setFeaturedPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,amount_php:Number(e.target.value)}:x))} />
                  </Field>
                  <label className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm text-slate-700">
                    <input type="checkbox" checked={plan.is_active} onChange={(e)=>setFeaturedPlans((prev)=>prev.map((x)=>x.key===plan.key?{...x,is_active:e.target.checked}:x))} />
                    Active
                  </label>
                  <button type="button" className={buttonClass("primary","sm")} disabled={featuredPlansBusy} onClick={()=>void saveFeaturedPlan(plan)}>
                    {featuredPlansBusy ? <Spinner className="h-4 w-4" /> : null}
                    Save
                  </button>
                </div>
              ))}
              {featuredPlans.length === 0 ? <p className="text-sm text-slate-500">No featured plans found.</p> : null}
            </div>
          </div>
        </div>
      ) : loading ? (
        <PageLoader label="Loading settings…" />
      ) : (
        <div className="mx-auto max-w-3xl space-y-6">
          {error ? <Alert>{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}

          {tab === "banner" ? (
            <form onSubmit={submit} className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Landing page banner</h3>
                <p className="mt-1 text-sm text-slate-500">Upload the hero banner image shown on the home page. Leave empty to use the default banner.</p>
              </div>
              <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
                <div className="aspect-[21/9] bg-cover bg-center" style={{ backgroundImage: `url('${(form.landing_banner_url || "/hero-philippines.svg").replace(/'/g, "\\'")}')` }} aria-label="Landing banner preview" role="img" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className={cn(buttonClass("secondary", "sm"), uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
                  {uploading === "banner" ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  {form.landing_banner_url ? "Replace banner" : "Upload banner"}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={uploading !== null}
                    onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBranding("banner", file); event.target.value = ""; }} />
                </label>
                {form.landing_banner_url ? (
                  <button type="button" onClick={() => clearBranding("banner")} className={buttonClass("ghost", "sm")}>
                    <Trash2 className="h-4 w-4" />Remove
                  </button>
                ) : null}
              </div>
              <div className="flex items-center gap-3">
                <button type="submit" className={buttonClass("primary")} disabled={saving || uploading !== null}>
                  {saving ? <Spinner className="h-4 w-4" /> : null}
                  Save settings
                </button>
                <p className="text-xs text-slate-500">Changes apply on the next page load.</p>
              </div>
            </form>
          ) : tab === "branding" ? (
            <form
              onSubmit={submit}
              className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Logo & favicon
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Upload the site logo shown in the header and the favicon shown
                  in browser tabs. Accepts PNG, JPG, WebP, GIF, or ICO up to 5
                  MB.
                </p>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Site logo
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Displayed next to the site name in the header.
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
                      {form.site_logo_url ? (
                        <span
                          role="img"
                          aria-label="Logo preview"
                          className="h-full w-full bg-cover bg-center"
                          style={{
                            backgroundImage: `url(${form.site_logo_url})`,
                          }}
                        />
                      ) : (
                        <ImageIcon className="h-6 w-6 text-slate-400" />
                      )}
                    </span>
                    <div className="flex flex-col gap-2">
                      <label
                        className={cn(
                          buttonClass("secondary", "sm"),
                          uploading
                            ? "cursor-not-allowed opacity-60"
                            : "cursor-pointer",
                        )}
                      >
                        {uploading === "logo" ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        {form.site_logo_url ? "Replace logo" : "Upload logo"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
                          className="sr-only"
                          disabled={uploading !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void uploadBranding("logo", file);
                            event.target.value = "";
                          }}
                        />
                      </label>
                      {form.site_logo_url ? (
                        <button
                          type="button"
                          onClick={() => clearBranding("logo")}
                          className={buttonClass("ghost", "sm")}
                        >
                          <Trash2 className="h-4 w-4" />
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    Favicon
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Shown in browser tabs and bookmarks.
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
                      {form.site_favicon_url ? (
                        <span
                          role="img"
                          aria-label="Favicon preview"
                          className="h-8 w-8 bg-contain bg-center bg-no-repeat"
                          style={{
                            backgroundImage: `url(${form.site_favicon_url})`,
                          }}
                        />
                      ) : (
                        <ImageIcon className="h-6 w-6 text-slate-400" />
                      )}
                    </span>
                    <div className="flex flex-col gap-2">
                      <label
                        className={cn(
                          buttonClass("secondary", "sm"),
                          uploading
                            ? "cursor-not-allowed opacity-60"
                            : "cursor-pointer",
                        )}
                      >
                        {uploading === "favicon" ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        {form.site_favicon_url
                          ? "Replace favicon"
                          : "Upload favicon"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
                          className="sr-only"
                          disabled={uploading !== null}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void uploadBranding("favicon", file);
                            event.target.value = "";
                          }}
                        />
                      </label>
                      {form.site_favicon_url ? (
                        <button
                          type="button"
                          onClick={() => clearBranding("favicon")}
                          className={buttonClass("ghost", "sm")}
                        >
                          <Trash2 className="h-4 w-4" />
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className={buttonClass("primary")}
                  disabled={saving || uploading !== null}
                >
                  {saving ? <Spinner className="h-4 w-4" /> : null}
                  Save settings
                </button>
                <p className="text-xs text-slate-500">
                  Changes apply on the next page load.
                </p>
              </div>
            </form>
          ) : tab === "analytics" ? (
            <form
              onSubmit={submit}
              className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900">Google Analytics</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Track visits with Google Analytics. Leave the measurement ID blank to disable it.
                </p>
              </div>

              <Field label="Measurement ID" htmlFor="google_analytics_id" hint="Example: G-XXXXXXXXXX">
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

              <div className="flex items-center gap-3">
                <button type="submit" className={buttonClass("primary")} disabled={saving}>
                  {saving ? <Spinner className="h-4 w-4" /> : null}
                  Save Analytics settings
                </button>
                <p className="text-xs text-slate-500">Changes apply on the next page load.</p>
              </div>
            </form>
          ) : (
            <form
              onSubmit={submit}
              className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
              <div>
                <h3 className="text-base font-semibold text-slate-900">Google AdSense</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Control AdSense loading and ad placements separately from Analytics.
                </p>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <input
                  type="checkbox"
                  checked={form.google_adsense_enabled}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      google_adsense_enabled: event.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">Enable Google AdSense</span>
                  <span className="mt-1 block text-sm text-slate-500">
                    Turn ads off everywhere without deleting your IDs and slot settings.
                  </span>
                </span>
              </label>

              <Field label="AdSense client ID" htmlFor="google_adsense_client" hint="Publisher ID from AdSense, e.g. ca-pub-1234567890123456">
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

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default slot ID" htmlFor="google_adsense_slot" hint="Fallback slot used when a placement-specific slot is empty.">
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
                <Field label="Header / banner slot ID" htmlFor="google_adsense_header_slot" hint="Used for top/header placements. Falls back to default slot.">
                  <input
                    id="google_adsense_header_slot"
                    className={inputClass}
                    value={form.google_adsense_header_slot}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        google_adsense_header_slot: event.target.value,
                      }))
                    }
                    placeholder="1234567890"
                  />
                </Field>
                <Field label="In-article slot ID" htmlFor="google_adsense_in_article_slot" hint="Used for in-content placements. Falls back to default slot.">
                  <input
                    id="google_adsense_in_article_slot"
                    className={inputClass}
                    value={form.google_adsense_in_article_slot}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        google_adsense_in_article_slot: event.target.value,
                      }))
                    }
                    placeholder="1234567890"
                  />
                </Field>
                <Field label="Sidebar slot ID" htmlFor="google_adsense_sidebar_slot" hint="Used for sidebar placements. Falls back to default slot.">
                  <input
                    id="google_adsense_sidebar_slot"
                    className={inputClass}
                    value={form.google_adsense_sidebar_slot}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        google_adsense_sidebar_slot: event.target.value,
                      }))
                    }
                    placeholder="1234567890"
                  />
                </Field>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                <input
                  type="checkbox"
                  checked={form.google_adsense_auto_ads}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      google_adsense_auto_ads: event.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">Enable Auto ads</span>
                  <span className="mt-1 block text-sm text-slate-500">
                    Also lets Google place Auto ads. Manual ad slots still render where configured.
                  </span>
                </span>
              </label>

              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                AdSense also requires <code className="font-mono">/ads.txt</code> to contain your publisher line (already deployed) and site approval in your AdSense account.
              </p>

              <div className="flex items-center gap-3">
                <button type="submit" className={buttonClass("primary")} disabled={saving}>
                  {saving ? <Spinner className="h-4 w-4" /> : null}
                  Save AdSense settings
                </button>
                <p className="text-xs text-slate-500">Changes apply on the next page load.</p>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
