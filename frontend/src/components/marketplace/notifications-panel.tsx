"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Badge, buttonClass, EmptyState, PageLoader } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  notificationTypeLabels,
  type NotificationType,
  type ServiceNotification,
} from "@/lib/marketplace";
import { cn, formatDateTime } from "@/lib/utils";

function typeTone(type: NotificationType) {
  if (type === "ADMIN_MESSAGE") return "amber" as const;
  if (type === "BOOKING_REQUESTED" || type === "CLAIM_SUBMITTED" || type === "BUSINESS_MESSAGE") return "emerald" as const;
  if (type === "REVIEW_RECEIVED" || type === "ARTICLE_EVENT_RESPONSE") return "sky" as const;
  return "stone" as const;
}

export function NotificationsPanel({
  onUnreadChange,
}: {
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<ServiceNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const data = await api<ServiceNotification[]>(
      "/api/notifications?limit=100",
    );
    setItems(data);
    onUnreadChange?.(data.filter((item) => !item.is_read).length);
  }, [onUnreadChange]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void load()
        .catch((err) => {
          if (active) setError(errorMessage(err));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function markRead(item: ServiceNotification) {
    if (item.is_read) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/notifications/${item.id}/read`, { method: "POST" });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    setBusy(true);
    setError("");
    try {
      await api("/api/notifications/read-all", { method: "POST" });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PageLoader label="Loading notifications…" />;

  const unread = items.filter((item) => !item.is_read).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Notifications
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Updates for bookings, listings, claims, reviews, and messages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void markAllRead()}
          disabled={busy || unread === 0}
          className={buttonClass("secondary", "sm")}
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </button>
      </div>

      {error ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No notifications yet"
          description="When there is activity on your bookings, listings, or messages, it will appear here."
        />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={cn(
                "rounded-2xl border bg-white p-4 shadow-sm",
                item.is_read ? "border-stone-200" : "border-emerald-200",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.is_read ? (
                      <span
                        className="h-2 w-2 rounded-full bg-emerald-500"
                        aria-label="Unread"
                      />
                    ) : null}
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h3>
                    <Badge tone={typeTone(item.type)}>
                      {notificationTypeLabels[item.type]}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {item.body}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {formatDateTime(item.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.link ? (
                    <Link
                      href={item.link}
                      className={buttonClass("secondary", "sm")}
                    >
                      Open
                    </Link>
                  ) : null}
                  {!item.is_read ? (
                    <button
                      type="button"
                      onClick={() => void markRead(item)}
                      disabled={busy}
                      className={buttonClass("ghost", "sm")}
                    >
                      Mark read
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
