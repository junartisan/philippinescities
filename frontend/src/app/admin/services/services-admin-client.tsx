"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CalendarClock,
  Check,
  ExternalLink,
  Layers,
  Send,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { hasRole } from "@/lib/roles";
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  inputClass,
  PageLoader,
  selectClass,
  Spinner,
  textareaClass,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  bookingStatusLabels,
  fulfillmentLabels,
  profileName,
  verificationLabels,
  type AdminServiceVerification,
  type Booking,
  type BookingStatus,
  type ServiceCard,
  type ServiceCardStatus,
  type ServiceMarketplaceStats,
  type VerificationStatus,
} from "@/lib/marketplace";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

type Tab = "overview" | "verifications" | "bookings" | "cards" | "notify";

const tabs: Array<{ id: Tab; label: string; icon: typeof ShieldCheck }> = [
  { id: "overview", label: "Overview", icon: Layers },
  { id: "verifications", label: "Verifications", icon: ShieldCheck },
  { id: "bookings", label: "Bookings", icon: CalendarClock },
  { id: "cards", label: "Service cards", icon: Store },
  { id: "notify", label: "Send notification", icon: Send },
];

function verificationTone(status: VerificationStatus) {
  if (status === "VERIFIED") return "emerald" as const;
  if (status === "REJECTED") return "rose" as const;
  return "amber" as const;
}

export function ServicesAdminClient() {
  const { user, loading: authLoading } = useAuth();
  const isAdmin = hasRole(user, "admin");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab =
    tabParam === "verifications" ||
    tabParam === "bookings" ||
    tabParam === "cards" ||
    tabParam === "notify"
      ? tabParam
      : "overview";

  const [stats, setStats] = useState<ServiceMarketplaceStats | null>(null);
  const [verifications, setVerifications] = useState<AdminServiceVerification[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [cards, setCards] = useState<ServiceCard[]>([]);

  const [verificationStatus, setVerificationStatus] = useState<
    VerificationStatus | "all"
  >("PENDING");
  const [bookingStatus, setBookingStatus] = useState<BookingStatus | "all">("all");
  const [cardStatus, setCardStatus] = useState<ServiceCardStatus | "all">("all");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notifyTarget, setNotifyTarget] = useState<"broadcast" | "owners" | "email">(
    "owners",
  );
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");
  const [notifyLink, setNotifyLink] = useState("");
  const [notifyResult, setNotifyResult] = useState<number | null>(null);
  const [notifyError, setNotifyError] = useState("");
  const [notifyBusy, setNotifyBusy] = useState(false);
  const firstLoad = useRef(true);

  const loadStats = useCallback(async () => {
    const data = await api<ServiceMarketplaceStats>("/api/admin/services/overview");
    setStats(data);
  }, []);

  const loadVerifications = useCallback(async () => {
    const path =
      verificationStatus === "all"
        ? "/api/admin/services/verifications"
        : `/api/admin/services/verifications?status=${verificationStatus}`;
    const data = await api<AdminServiceVerification[]>(path);
    setVerifications(data);
  }, [verificationStatus]);

  const loadBookings = useCallback(async () => {
    const path =
      bookingStatus === "all"
        ? "/api/admin/services/bookings"
        : `/api/admin/services/bookings?status=${bookingStatus}`;
    const data = await api<Booking[]>(path);
    setBookings(data);
  }, [bookingStatus]);

  const loadCards = useCallback(async () => {
    const path =
      cardStatus === "all"
        ? "/api/admin/services/cards"
        : `/api/admin/services/cards?status=${cardStatus}`;
    const data = await api<ServiceCard[]>(path);
    setCards(data);
  }, [cardStatus]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (authLoading) return;
      if (!isAdmin) {
        setLoading(false);
        return;
      }
      if (firstLoad.current) setLoading(true);
      setError("");
      void Promise.all([
        loadStats(),
        loadVerifications(),
        loadBookings(),
        loadCards(),
      ])
        .then(() => {
          if (active) setError("");
        })
        .catch((err) => {
          if (active) setError(errorMessage(err));
        })
        .finally(() => {
          if (active) {
            firstLoad.current = false;
            setLoading(false);
          }
        });
    });
    return () => {
      active = false;
    };
  }, [
    authLoading,
    isAdmin,
    loadStats,
    loadVerifications,
    loadBookings,
    loadCards,
  ]);

  function setTab(next: Tab) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") {
      params.delete("tab");
    } else {
      params.set("tab", next);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }

  async function decide(
    verificationId: string,
    decision: "approve" | "reject",
  ) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/services/verifications/${verificationId}/${decision}`, {
        method: "POST",
        body: { admin_notes: notes[verificationId]?.trim() || null },
      });
      setNotes((current) => {
        const next = { ...current };
        delete next[verificationId];
        return next;
      });
      await Promise.all([loadVerifications(), loadStats()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function updateCardStatus(card: ServiceCard, status: ServiceCardStatus) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/services/cards/${card.id}`, {
        method: "PATCH",
        body: { status },
      });
      await Promise.all([loadCards(), loadStats()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotifyBusy(true);
    setNotifyError("");
    setNotifyResult(null);
    try {
      const body: Record<string, unknown> = {
        title: notifyTitle.trim(),
        body: notifyBody.trim(),
        link: notifyLink.trim() || null,
      };
      if (notifyTarget === "broadcast") {
        body.broadcast_providers = true;
      } else if (notifyTarget === "owners") {
        body.broadcast_business_owners = true;
      } else {
        body.email = notifyEmail.trim();
      }
      const result = await api<{ recipients: number }>(
        "/api/admin/services/notifications",
        { method: "POST", body },
      );
      setNotifyResult(result.recipients);
      setNotifyTitle("");
      setNotifyBody("");
      setNotifyLink("");
      setNotifyEmail("");
    } catch (err) {
      setNotifyError(errorMessage(err));
    } finally {
      setNotifyBusy(false);
    }
  }

  if (authLoading || loading) {
    return <PageLoader label="Loading service marketplace…" />;
  }

  if (!isAdmin) {
    return (
      <Alert>Only admins can manage the personal services marketplace.</Alert>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Personal services marketplace
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Review provider credentials, monitor bookings, and moderate service
          cards.
        </p>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      <nav className="flex flex-wrap gap-1 border-b border-stone-200">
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
                  ? "border-violet-600 text-violet-700"
                  : "border-transparent text-slate-500 hover:text-slate-800",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {tab === "overview" && stats ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Pending verifications", stats.pending_verifications],
            ["Verified providers", stats.verified_verifications],
            ["Active cards", stats.active_cards],
            ["Total cards", stats.total_cards],
            ["Requested bookings", stats.requested_bookings],
            ["Confirmed bookings", stats.confirmed_bookings],
            ["Completed bookings", stats.completed_bookings],
            ["Cancelled bookings", stats.cancelled_bookings],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {label}
              </p>
              <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "verifications" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Approve or reject provider credential submissions.
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Status
              <select
                className={selectClass}
                value={verificationStatus}
                onChange={(event) =>
                  setVerificationStatus(
                    event.target.value as VerificationStatus | "all",
                  )
                }
              >
                <option value="PENDING">Pending</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
                <option value="all">All</option>
              </select>
            </label>
          </div>

          {verifications.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-5 w-5" />}
              title="No verification requests"
              description="Provider credential submissions will appear here for review."
            />
          ) : (
            <ul className="space-y-3">
              {verifications.map((record) => (
                <li
                  key={record.id}
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">
                          {verificationLabels[record.type]}
                        </h3>
                        <Badge tone={verificationTone(record.status)}>
                          {record.status.toLowerCase()}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {record.user_name} · {record.user_email}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Submitted {formatDate(record.created_at)}
                        {record.verified_at
                          ? ` · Reviewed ${formatDate(record.verified_at)}`
                          : ""}
                      </p>
                    </div>
                    <Link
                      href={`/services/providers/${record.user_id}`}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      View provider
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="mt-3 space-y-1 text-sm text-slate-600">
                    {record.credential_number ? (
                      <p>
                        <span className="font-medium text-slate-700">
                          Credential number:
                        </span>{" "}
                        {record.credential_number}
                      </p>
                    ) : null}
                    {record.document_url ? (
                      <a
                        href={record.document_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-700 hover:underline"
                      >
                        View supporting document
                      </a>
                    ) : null}
                    {record.admin_notes ? (
                      <p>
                        <span className="font-medium text-slate-700">
                          Admin notes:
                        </span>{" "}
                        {record.admin_notes}
                      </p>
                    ) : null}
                  </div>

                  {record.status === "PENDING" ? (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <input
                        className="min-w-56 flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                        placeholder="Admin notes (optional)"
                        value={notes[record.id] ?? ""}
                        onChange={(event) =>
                          setNotes((current) => ({
                            ...current,
                            [record.id]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className={buttonClass("primary", "sm")}
                        disabled={busy}
                        onClick={() => void decide(record.id, "approve")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        className={buttonClass("secondary", "sm")}
                        disabled={busy}
                        onClick={() => void decide(record.id, "reject")}
                      >
                        {busy ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <X className="h-3.5 w-3.5" />
                        )}
                        Reject
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === "bookings" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Monitor marketplace booking requests between seekers and providers.
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Status
              <select
                className={selectClass}
                value={bookingStatus}
                onChange={(event) =>
                  setBookingStatus(event.target.value as BookingStatus | "all")
                }
              >
                <option value="all">All</option>
                <option value="REQUESTED">Requested</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>
          </div>

          {bookings.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No bookings yet"
              description="Booking requests will appear here as they are created."
            />
          ) : (
            <ul className="space-y-3">
              {bookings.map((booking) => (
                <li
                  key={booking.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {booking.service_title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {booking.category_name} · Seeker: {booking.seeker_name} ·
                        Provider: {booking.provider_name}
                      </p>
                    </div>
                    <Badge
                      tone={
                        booking.status === "COMPLETED"
                          ? "emerald"
                          : booking.status === "CANCELLED"
                            ? "rose"
                            : booking.status === "CONFIRMED"
                              ? "sky"
                              : "amber"
                      }
                    >
                      {bookingStatusLabels[booking.status]}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5" />
                      {formatDateTime(booking.scheduled_at)}
                    </span>
                    <span>{fulfillmentLabels[booking.fulfillment_mode]}</span>
                    {booking.agreed_price_php ? (
                      <span>
                        ₱{Number(booking.agreed_price_php).toLocaleString("en-PH")}
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === "cards" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Pause, draft, or republish provider service cards.
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Status
              <select
                className={selectClass}
                value={cardStatus}
                onChange={(event) =>
                  setCardStatus(event.target.value as ServiceCardStatus | "all")
                }
              >
                <option value="all">All</option>
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="DRAFT">Draft</option>
              </select>
            </label>
          </div>

          {cards.length === 0 ? (
            <EmptyState
              icon={<Store className="h-5 w-5" />}
              title="No service cards"
              description="Provider service cards will appear here for moderation."
            />
          ) : (
            <ul className="space-y-3">
              {cards.map((card) => (
                <li
                  key={card.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {card.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {card.category_name} · {profileName(card.provider)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {card.fulfillment_modes.map((mode) => (
                          <Badge key={mode} tone="sky">
                            {fulfillmentLabels[mode]}
                          </Badge>
                        ))}
                        <Badge
                          tone={
                            card.status === "ACTIVE"
                              ? "emerald"
                              : card.status === "DRAFT"
                                ? "amber"
                                : "stone"
                          }
                        >
                          {card.status.toLowerCase()}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        className={selectClass}
                        value={card.status}
                        disabled={busy}
                        onChange={(event) =>
                          void updateCardStatus(
                            card,
                            event.target.value as ServiceCardStatus,
                          )
                        }
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="PAUSED">Paused</option>
                        <option value="DRAFT">Draft</option>
                      </select>
                      <Link
                        href={`/services/providers/${card.provider_id}`}
                        className={buttonClass("secondary", "sm")}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Provider
                      </Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === "notify" ? (
        <form
          onSubmit={sendNotification}
          className="max-w-2xl space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Send a notification
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Message business owners by in-app notification and email, or target
              providers by email/broadcast. Notifications appear in their account.
            </p>
          </div>

          {notifyError ? <Alert>{notifyError}</Alert> : null}
          {notifyResult !== null ? (
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              Sent to {notifyResult} recipient{notifyResult === 1 ? "" : "s"}.
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Audience
              <select
                className={selectClass}
                value={notifyTarget}
                onChange={(event) =>
                  setNotifyTarget(event.target.value as "broadcast" | "owners" | "email")
                }
              >
                <option value="owners">All business owners</option>
                <option value="broadcast">All active providers</option>
                <option value="email">One user (by email)</option>
              </select>
            </label>
            {notifyTarget === "email" ? (
              <label className="text-sm font-medium text-slate-700">
                User email
                <input
                  type="email"
                  required
                  className={inputClass}
                  value={notifyEmail}
                  onChange={(event) => setNotifyEmail(event.target.value)}
                  placeholder="user@example.com"
                />
              </label>
            ) : null}
          </div>

          <label className="block text-sm font-medium text-slate-700">
            Title
            <input
              required
              minLength={3}
              maxLength={200}
              className={inputClass}
              value={notifyTitle}
              onChange={(event) => setNotifyTitle(event.target.value)}
              placeholder="Service profile updates"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Message
            <textarea
              required
              minLength={3}
              maxLength={4000}
              className={textareaClass}
              value={notifyBody}
              onChange={(event) => setNotifyBody(event.target.value)}
              placeholder="Share an update with providers…"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Link (optional)
            <input
              type="text"
              maxLength={500}
              className={inputClass}
              value={notifyLink}
              onChange={(event) => setNotifyLink(event.target.value)}
              placeholder="/services/account"
            />
          </label>

          <button
            type="submit"
            disabled={notifyBusy}
            className={buttonClass("primary", "sm")}
          >
            <Send className="h-4 w-4" />
            {notifyBusy ? "Sending…" : "Send notification"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
