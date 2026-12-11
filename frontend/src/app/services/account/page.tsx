"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, CalendarDays, IdCard, LayoutGrid, UserRound } from "lucide-react";
import { RequireAuth } from "@/components/guards";
import { BookingsPanel } from "@/components/marketplace/bookings-panel";
import { NotificationsPanel } from "@/components/marketplace/notifications-panel";
import { ProfileEditor } from "@/components/marketplace/profile-editor";
import { ServiceCardManager } from "@/components/marketplace/service-card-manager";
import { Badge, PageLoader, buttonClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type {
  MarketplaceLocation,
  ServiceCategory,
  UnifiedProfile,
} from "@/lib/marketplace";
import { cn } from "@/lib/utils";

type Tab = "profile" | "services" | "bookings" | "notifications";

const tabs: Array<{ id: Tab; label: string; icon: typeof UserRound }> = [
  { id: "profile", label: "Profile & verification", icon: UserRound },
  { id: "services", label: "Service cards", icon: LayoutGrid },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "notifications", label: "Notifications", icon: Bell },
];

function AccountContent() {
  const [profile, setProfile] = useState<UnifiedProfile | null>(null);
  const [cities, setCities] = useState<MarketplaceLocation[]>([]);
  const [catalog, setCatalog] = useState<ServiceCategory[]>([]);
  const [tab, setTab] = useState<Tab>("profile");
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadProfile = useCallback(async () => {
    const data = await api<UnifiedProfile>("/api/v1/profile");
    setProfile(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api<UnifiedProfile>("/api/v1/profile"),
      api<MarketplaceLocation[]>("/api/v1/locations/cities?limit=100", { auth: false }),
      api<ServiceCategory[]>("/api/v1/catalog", { auth: false }),
      api<{ count: number }>("/api/v1/notifications/unread-count"),
    ])
      .then(([profileData, cityData, catalogData, unreadData]) => {
        if (cancelled) return;
        setProfile(profileData);
        setCities(cityData);
        setCatalog(catalogData);
        setUnreadCount(unreadData.count);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshProfile() {
    setRefreshing(true);
    setError("");
    try {
      await loadProfile();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  if (loading) return <PageLoader label="Loading your service account…" />;
  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          {error || "Unable to load your service account."}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/services" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800">
            <ArrowLeft className="h-4 w-4" />
            Back to personal services
          </Link>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Unified service account
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            My services
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Book trusted providers as a seeker, switch on provider mode, publish
            service cards, and manage structured reviews from one account.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="stone">User #{profile.user.user_id}</Badge>
          {profile.user.is_provider_active ? (
            <Badge tone="emerald">Provider mode on</Badge>
          ) : (
            <Badge tone="amber">Seeker only</Badge>
          )}
          {profile.review_summary.review_count > 0 ? (
            <Badge tone="sky">
              ⭐ {profile.review_summary.overall?.toFixed(2)} ·{" "}
              {profile.review_summary.review_count} review
              {profile.review_summary.review_count === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="mt-5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      ) : null}

      <nav className="mt-7 flex gap-1 overflow-x-auto border-b border-stone-200">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                tab === item.id
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
              {item.id === "notifications" && unreadCount > 0 ? (
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {unreadCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {refreshing ? (
        <p className="mt-4 text-xs text-slate-500">Refreshing account…</p>
      ) : null}

      <div className="mt-6">
        {tab === "profile" ? (
          <ProfileEditor
            profile={profile}
            cities={cities}
            onSaved={(next) => {
              setProfile(next);
              setError("");
            }}
          />
        ) : null}
        {tab === "services" ? (
          profile.user.is_provider_active ? (
            <ServiceCardManager
              profile={profile}
              catalog={catalog}
              cities={cities}
              onChanged={() => void refreshProfile()}
            />
          ) : (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <IdCard className="mx-auto h-8 w-8 text-emerald-700" />
              <h2 className="mt-3 text-lg font-semibold text-slate-900">
                Turn on provider mode first
              </h2>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
                Add your city and switch on “Also offer services” in your profile,
                then come back to publish service cards.
              </p>
              <button
                type="button"
                onClick={() => setTab("profile")}
                className={buttonClass("primary", "sm", "mt-5")}
              >
                Edit profile
              </button>
            </div>
          )
        ) : null}
        {tab === "bookings" ? (
          <BookingsPanel
            profile={profile}
            onChanged={() => void refreshProfile()}
          />
        ) : null}
        {tab === "notifications" ? (
          <NotificationsPanel onUnreadChange={setUnreadCount} />
        ) : null}
      </div>
    </div>
  );
}

export default function ServiceAccountPage() {
  return (
    <RequireAuth>
      <AccountContent />
    </RequireAuth>
  );
}
