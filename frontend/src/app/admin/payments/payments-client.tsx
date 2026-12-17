"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  Check,
  Clock3,
  Landmark,
  ReceiptText,
  X,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  Field,
  inputClass,
  PageLoader,
  Spinner,
  textareaClass,
} from "@/components/ui";
import {
  MANUAL_PAYMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  manualPaymentTone,
} from "@/lib/payments";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import type {
  ManualPayment,
  ManualPaymentDecision,
  ManualPaymentStatus,
} from "@/lib/types";

type StatusFilter = ManualPaymentStatus | "all";

const tabs: Array<{ value: StatusFilter; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

function toLocalInput(value: Date): string {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function defaultPaidUntil(): string {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return toLocalInput(date);
}

function toIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function AdminPaymentsClient() {
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [payments, setPayments] = useState<ManualPayment[]>([]);
  const [paidUntil, setPaidUntil] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = status === "all" ? "" : `?status=${status}`;
      const data = await api<ManualPayment[]>(
        `/api/admin/manual-payments${query}`,
      );
      setPayments(data);
      setPaidUntil((previous) => {
        const next = { ...previous };
        for (const payment of data) {
          if (!next[payment.id]) next[payment.id] = defaultPaidUntil();
        }
        return next;
      });
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(
    payment: ManualPayment,
    action: "approve" | "reject",
  ) {
    setBusyId(payment.id);
    setError("");
    setNotice("");
    try {
      const adminNotes = (notes[payment.id] ?? "").trim() || null;
      if (action === "approve") {
        const value = paidUntil[payment.id] ?? "";
        const iso = toIso(value);
        if (value && !iso) {
          setError("Enter a valid paid-until date and time.");
          return;
        }
        const payload: ManualPaymentDecision = {
          paid_until: iso,
          admin_notes: adminNotes,
        };
        await api(`/api/admin/manual-payments/${payment.id}/approve`, {
          method: "POST",
          body: payload,
        });
        setNotice(`Approved payment for ${payment.business.name}.`);
      } else {
        await api(`/api/admin/manual-payments/${payment.id}/reject`, {
          method: "POST",
          body: { admin_notes: adminNotes },
        });
        setNotice(`Rejected payment for ${payment.business.name}.`);
      }
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-violet-700">
          Manual payments
        </p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
          Subscription payments
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Review cash, bank transfer, and GCash requests. Approving a payment makes the
          business eligible to publish business articles.
        </p>
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              status === tab.value
                ? "bg-violet-600 text-white"
                : "bg-stone-100 text-slate-600 hover:bg-stone-200",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <PageLoader label="Loading payments…" />
      ) : payments.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" />}
          title="No payments in this view"
          description="New cash, bank transfer, and GCash requests will appear here."
        />
      ) : (
        <div className="grid gap-4">
          {payments.map((payment) => {
            const busy = busyId === payment.id;
            const isPending = payment.status === "pending";
            return (
              <article
                key={payment.id}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/businesses/${payment.business.id}`}
                        className="text-base font-semibold text-slate-900 hover:text-violet-700"
                      >
                        {payment.business.name}
                      </Link>
                      <Badge tone={manualPaymentTone(payment.status)}>
                        {MANUAL_PAYMENT_STATUS_LABELS[payment.status]}
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        {payment.method === "cash" ? (
                          <Banknote className="h-3.5 w-3.5" />
                        ) : (
                          <Landmark className="h-3.5 w-3.5" />
                        )}
                        {PAYMENT_METHOD_LABELS[payment.method]}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="h-3.5 w-3.5" />
                        Submitted {formatDateTime(payment.created_at)}
                      </span>
                      {payment.paid_until ? (
                        <span>Paid until {formatDate(payment.paid_until)}</span>
                      ) : null}
                    </div>
                    <p className="mt-3 text-sm text-slate-600">
                      <span className="font-medium text-slate-700">Submitted by:</span>{" "}
                      {payment.user?.full_name ?? "Unknown user"}
                      {payment.user?.email ? ` (${payment.user.email})` : ""}
                    </p>
                    <p className="mt-2 text-sm text-slate-600">
                      <span className="font-medium text-slate-700">Plan:</span>{" "}
                      {payment.plan_key ? `${payment.plan_key}${typeof payment.amount_php === "number" ? ` (PHP ${payment.amount_php.toLocaleString()})` : ""}` : "Not specified"}
                    </p>
                    {payment.reference ? (
                      <p className="mt-2 text-sm text-slate-600">
                        <span className="font-medium text-slate-700">Reference:</span>{" "}
                        {payment.reference}
                      </p>
                    ) : null}
                    {payment.notes ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                        <span className="font-medium text-slate-700">Customer note:</span>{" "}
                        {payment.notes}
                      </p>
                    ) : null}
                    {payment.admin_notes ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                        <span className="font-medium text-slate-700">Admin note:</span>{" "}
                        {payment.admin_notes}
                      </p>
                    ) : null}
                  </div>

                  {isPending ? (
                    <div className="w-full max-w-md space-y-3 rounded-xl border border-stone-100 bg-stone-50 p-4">
                      <Field label="Paid until" htmlFor={`paid-until-${payment.id}`}>
                        <input
                          id={`paid-until-${payment.id}`}
                          type="datetime-local"
                          className={inputClass}
                          value={paidUntil[payment.id] ?? ""}
                          onChange={(event) =>
                            setPaidUntil((prev) => ({
                              ...prev,
                              [payment.id]: event.target.value,
                            }))
                          }
                        />
                      </Field>
                      <Field label="Admin note" htmlFor={`note-${payment.id}`}>
                        <textarea
                          id={`note-${payment.id}`}
                          rows={2}
                          className={textareaClass}
                          value={notes[payment.id] ?? ""}
                          onChange={(event) =>
                            setNotes((prev) => ({
                              ...prev,
                              [payment.id]: event.target.value,
                            }))
                          }
                          placeholder="Optional note for the record"
                        />
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(payment, "approve")}
                          className={buttonClass("primary", "sm")}
                        >
                          {busy ? (
                            <Spinner className="h-4 w-4" />
                          ) : (
                            <Check className="h-4 w-4" />
                          )}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(payment, "reject")}
                          className={buttonClass("danger", "sm")}
                        >
                          <X className="h-4 w-4" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
