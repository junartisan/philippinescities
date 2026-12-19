"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileText, ReceiptText, Search, Users, Wallet } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  inputClass,
  PageLoader,
} from "@/components/ui";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

type Invoice = {
  id: string;
  kind: string;
  business_id: number;
  business_name: string;
  owner_id: number | null;
  owner_name: string | null;
  owner_email: string | null;
  plan_key: string | null;
  amount_php: number | null;
  method: string;
  status: string;
  reference: string | null;
  notes: string | null;
  admin_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
  paid_until: string | null;
};

type Summary = {
  subscribers: number;
  active_subscriptions: number;
  pending_invoices: number;
  approved_invoices: number;
  total_collected_php: number;
  invoices: Invoice[];
};

const tabs = [
  { value: "all", label: "All invoices" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

function peso(v: number | null | undefined) {
  return `PHP ${(v ?? 0).toLocaleString()}`;
}

function tone(status: string): "emerald" | "amber" | "rose" | "stone" {
  if (status === "approved" || status === "paid") return "emerald";
  if (status === "pending") return "amber";
  if (status === "rejected" || status === "cancelled") return "rose";
  return "stone";
}

export default function AdminAccountingPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status !== "all") params.set("status", status);
      if (appliedSearch) params.set("search", appliedSearch);
      const q = params.toString();
      setData(await api<Summary>(`/api/admin/accounting/subscribers${q ? `?${q}` : ""}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, appliedSearch]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Subscriber accounting</h2>
        <p className="mt-1 text-sm text-slate-500">Track subscribers, subscription invoices, and collected payments.</p>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500"><Users className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Subscribers</span></div><p className="mt-2 text-2xl font-semibold text-slate-900">{data.subscribers}</p></div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500"><Wallet className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Active subs</span></div><p className="mt-2 text-2xl font-semibold text-slate-900">{data.active_subscriptions}</p></div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500"><ReceiptText className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Pending invoices</span></div><p className="mt-2 text-2xl font-semibold text-slate-900">{data.pending_invoices}</p></div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500"><FileText className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Approved invoices</span></div><p className="mt-2 text-2xl font-semibold text-slate-900">{data.approved_invoices}</p></div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500"><Wallet className="h-4 w-4" /><span className="text-xs font-medium uppercase tracking-wide">Collected</span></div><p className="mt-2 text-2xl font-semibold text-slate-900">{peso(data.total_collected_php)}</p></div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((tab) => (
          <button key={tab.value} type="button" onClick={() => setStatus(tab.value)}
            className={cn("rounded-full px-4 py-2 text-sm font-medium transition-colors", status === tab.value ? "bg-[#0038A8] text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-stone-200 hover:text-slate-900")}>
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); setAppliedSearch(search.trim()); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputClass, "pl-9")} placeholder="Search owner, business, email, reference, invoice" />
        </div>
        <button type="submit" className={buttonClass("secondary")}>Search</button>
      </form>

      {loading ? <PageLoader label="Loading accounting..." /> : !data || data.invoices.length === 0 ? (
        <EmptyState icon={<ReceiptText className="h-5 w-5" />} title="No invoices found" description="Subscriber invoices will appear here." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-stone-100 text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Subscriber / Business</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {data.invoices.map((inv) => (
                <tr key={inv.id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{inv.id}</p>
                    <p className="text-xs text-slate-500">{inv.kind === "featured_placement" ? "Featured placement" : "Article subscription"}</p>
                    {inv.reference ? <p className="mt-1 text-xs text-slate-400">Ref: {inv.reference}</p> : null}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{inv.owner_name || "Unassigned owner"}</p>
                    <p className="text-xs text-slate-500">{inv.owner_email || "—"}</p>
                    <p className="mt-1 text-xs text-slate-600">{inv.business_name}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <p>{inv.plan_key || "—"}</p>
                    <p className="text-xs text-slate-500">{inv.method}</p>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{inv.amount_php != null ? peso(inv.amount_php) : "—"}</td>
                  <td className="px-4 py-3"><Badge tone={tone(inv.status)}>{inv.status}</Badge></td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <p>Created: {formatDateTime(inv.created_at)}</p>
                    <p>Reviewed: {formatDate(inv.reviewed_at)}</p>
                    <p>Valid until: {formatDate(inv.paid_until)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-2">
                      <Link href={`/admin/businesses/${inv.business_id}`} className={buttonClass("secondary", "sm")}>Manage business</Link>
                      {inv.owner_id ? <Link href="/admin/users" className={buttonClass("ghost", "sm")}>Users</Link> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
