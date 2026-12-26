"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Eye, Globe, MousePointerClick, Users } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { Alert, PageLoader } from "@/components/ui";
import { useAuth } from "@/components/auth-provider";
import { hasRole } from "@/lib/roles";

type TopItem = { value: string; count: number };
type DailyItem = { day: string; visitors: number; sessions: number; pageviews: number; api_hits: number };
type Overview = {
  days: number;
  totals: { events: number; unique_visitors: number; sessions: number; pageviews: number; api_hits: number };
  daily: DailyItem[];
  top_pages: TopItem[];
  top_referrers: TopItem[];
  top_countries: TopItem[];
  devices: TopItem[];
  browsers: TopItem[];
  top_api_paths: TopItem[];
};

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">{icon}</span>
      </div>
      <p className="mt-3 text-2xl font-semibold text-slate-900">{value.toLocaleString()}</p>
    </div>
  );
}

function Bars({ data }: { data: DailyItem[] }) {
  const max = Math.max(1, ...data.map((d) => d.pageviews));
  return (
    <div className="mt-4">
      <div className="flex h-40 items-end gap-1">
        {data.map((d) => (
          <div key={d.day} className="group flex flex-1 flex-col items-center gap-1">
            <div
              className="w-full rounded-t bg-emerald-500/80 transition group-hover:bg-emerald-600"
              style={{ height: `${Math.max(4, (d.pageviews / max) * 100)}%` }}
              title={`${d.day}: ${d.pageviews} pageviews`}
            />
          </div>
        ))}
        {data.length === 0 ? <div className="text-sm text-slate-400">No data yet.</div> : null}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-slate-400">
        <span>{data[0]?.day ?? ""}</span>
        <span>{data[data.length - 1]?.day ?? ""}</span>
      </div>
    </div>
  );
}

function Table({ title, items, empty }: { title: string; items: TopItem[]; empty: string }) {
  const total = items.reduce((s, i) => s + i.count, 0) || 1;
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? <p className="text-sm text-slate-400">{empty}</p> : null}
        {items.map((item) => (
          <div key={item.value}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate text-slate-700" title={item.value}>{item.value}</span>
              <span className="shrink-0 font-medium text-slate-900">{item.count.toLocaleString()}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full rounded-full bg-violet-500" style={{ width: `${(item.count / total) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const { user } = useAuth();
  const isAdmin = hasRole(user, "admin");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setLoading(true);
    setError("");
    api<Overview>(`/api/admin/analytics/overview?days=${days}`)
      .then((res) => { if (active) setData(res); })
      .catch((err) => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days, isAdmin]);

  const maxDayLabel = useMemo(() => {
    if (!data?.daily?.length) return "";
    return `${data.daily[0].day} to ${data.daily[data.daily.length - 1].day}`;
  }, [data]);

  if (!isAdmin) return <Alert>Admin access required.</Alert>;
  if (loading && !data) return <PageLoader label="Loading analytics…" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-violet-700">Visitors tracker</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Website analytics</h2>
          <p className="mt-1 text-sm text-slate-500">First-party traffic (no raw IPs stored). Bot traffic excluded from totals.</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${days === d ? "bg-violet-600 text-white" : "bg-white text-slate-600 ring-1 ring-stone-200 hover:bg-stone-50"}`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Unique visitors" value={data.totals.unique_visitors} icon={<Users className="h-4 w-4" />} />
            <Stat label="Sessions" value={data.totals.sessions} icon={<MousePointerClick className="h-4 w-4" />} />
            <Stat label="Page views" value={data.totals.pageviews} icon={<Eye className="h-4 w-4" />} />
            <Stat label="API hits" value={data.totals.api_hits} icon={<Activity className="h-4 w-4" />} />
            <Stat label="Tracked events" value={data.totals.events} icon={<Globe className="h-4 w-4" />} />
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">Daily page views</h3>
              <span className="text-xs text-slate-400">{maxDayLabel}</span>
            </div>
            <Bars data={data.daily} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Table title="Top pages" items={data.top_pages} empty="No page views yet." />
            <Table title="Top referrers" items={data.top_referrers} empty="No referrer data yet." />
            <Table title="Countries" items={data.top_countries} empty="No country data yet (needs CF-IPCountry header)." />
            <Table title="Devices" items={data.devices} empty="No device data yet." />
            <Table title="Browsers" items={data.browsers} empty="No browser data yet." />
            <Table title="Top API endpoints" items={data.top_api_paths} empty="No API hits yet." />
          </div>
        </>
      ) : null}
    </div>
  );
}
