"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Eye, Globe, MousePointerClick, Users } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { Alert, PageLoader } from "@/components/ui";
import { useAuth } from "@/components/auth-provider";
import { hasRole } from "@/lib/roles";

type TopItem = { value: string; count: number };
type DailyMetric = "pageviews" | "visitors" | "sessions" | "api_hits" | "events";
type DailyItem = {
  day: string;
  events: number;
  visitors: number;
  sessions: number;
  pageviews: number;
  api_hits: number;
};
type TodayStats = DailyItem & {
  day: string;
  change: Record<DailyMetric, number>;
};
type Overview = {
  days: number;
  totals: { events: number; unique_visitors: number; sessions: number; pageviews: number; api_hits: number };
  today: TodayStats;
  daily: DailyItem[];
  top_pages: TopItem[];
  top_referrers: TopItem[];
  top_countries: TopItem[];
  devices: TopItem[];
  browsers: TopItem[];
  top_api_paths: TopItem[];
};

const METRIC_LABELS: Record<DailyMetric, string> = {
  pageviews: "Page views",
  visitors: "Visitors",
  sessions: "Sessions",
  api_hits: "API hits",
  events: "Events",
};

function Stat({ label, value, icon, change }: { label: string; value: number; icon: React.ReactNode; change?: number }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">{icon}</span>
      </div>
      <p className="mt-3 text-2xl font-semibold text-slate-900">{value.toLocaleString()}</p>
      {change !== undefined ? (
        <p className={`mt-1 text-xs font-medium ${change > 0 ? "text-emerald-600" : change < 0 ? "text-rose-600" : "text-slate-400"}`}>
          {change > 0 ? "+" : ""}{change}% vs yesterday
        </p>
      ) : null}
    </div>
  );
}

function Bars({ data, metric }: { data: DailyItem[]; metric: DailyMetric }) {
  const max = Math.max(1, ...data.map((d) => d[metric]));
  return (
    <div className="mt-4">
      <div className="flex h-40 items-end gap-1">
        {data.map((d) => (
          <div key={d.day} className="group flex flex-1 flex-col items-center gap-1">
            <div
              className="w-full rounded-t bg-emerald-500/80 transition group-hover:bg-emerald-600"
              style={{ height: `${d[metric] > 0 ? Math.max(4, (d[metric] / max) * 100) : 2}%` }}
              title={`${d.day}: ${d[metric].toLocaleString()} ${METRIC_LABELS[metric].toLowerCase()}`}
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

function DailyTable({ data }: { data: DailyItem[] }) {
  const rows = [...data].reverse();
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-900">Daily traffic breakdown</h3>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-xs uppercase tracking-wide text-slate-400">
              <th className="pb-2 font-medium">Date</th>
              <th className="pb-2 text-right font-medium">Visitors</th>
              <th className="pb-2 text-right font-medium">Sessions</th>
              <th className="pb-2 text-right font-medium">Page views</th>
              <th className="pb-2 text-right font-medium">API hits</th>
              <th className="pb-2 text-right font-medium">Events</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((d) => (
              <tr key={d.day} className="text-slate-700">
                <td className="py-2 font-medium text-slate-900">{d.day}</td>
                <td className="py-2 text-right">{d.visitors.toLocaleString()}</td>
                <td className="py-2 text-right">{d.sessions.toLocaleString()}</td>
                <td className="py-2 text-right">{d.pageviews.toLocaleString()}</td>
                <td className="py-2 text-right">{d.api_hits.toLocaleString()}</td>
                <td className="py-2 text-right">{d.events.toLocaleString()}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-3 text-slate-400">No daily traffic yet.</td></tr>
            ) : null}
          </tbody>
        </table>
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
  const [metric, setMetric] = useState<DailyMetric>("pageviews");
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
            <Stat label="Today's visitors" value={data.today.visitors} icon={<Users className="h-4 w-4" />} change={data.today.change.visitors} />
            <Stat label="Today's sessions" value={data.today.sessions} icon={<MousePointerClick className="h-4 w-4" />} change={data.today.change.sessions} />
            <Stat label="Today's page views" value={data.today.pageviews} icon={<Eye className="h-4 w-4" />} change={data.today.change.pageviews} />
            <Stat label="Today's API hits" value={data.today.api_hits} icon={<Activity className="h-4 w-4" />} change={data.today.change.api_hits} />
            <Stat label="Today's events" value={data.today.events} icon={<Globe className="h-4 w-4" />} change={data.today.change.events} />
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Daily {METRIC_LABELS[metric].toLowerCase()}</h3>
                <span className="text-xs text-slate-400">{maxDayLabel}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(Object.keys(METRIC_LABELS) as DailyMetric[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMetric(key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${metric === key ? "bg-emerald-600 text-white" : "bg-white text-slate-600 ring-1 ring-stone-200 hover:bg-stone-50"}`}
                  >
                    {METRIC_LABELS[key]}
                  </button>
                ))}
              </div>
            </div>
            <Bars data={data.daily} metric={metric} />
          </div>

          <DailyTable data={data.daily} />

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
