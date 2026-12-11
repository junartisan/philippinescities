"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CalendarCheck, CheckCircle2, Clock, MapPin, ShieldCheck, Star } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Avatar, Badge, buttonClass, inputClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  formatPrice,
  fulfillmentLabels,
  profileName,
  verificationLabels,
  type FulfillmentMode,
  type ServiceCard,
} from "@/lib/marketplace";
import { cn } from "@/lib/utils";

function defaultSchedule(): string {
  const date = new Date();
  date.setDate(date.getDate() + 2);
  date.setHours(10, 0, 0, 0);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function ProviderCard({
  card,
  compact = false,
}: {
  card: ServiceCard;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [bookingOpen, setBookingOpen] = useState(false);
  const [mode, setMode] = useState<FulfillmentMode>(
    card.fulfillment_modes[0] ?? "HOME_SERVICE",
  );
  const [scheduledAt, setScheduledAt] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [booked, setBooked] = useState(false);

  function openBooking() {
    setError("");
    setScheduledAt(defaultSchedule());
    setBookingOpen(true);
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scheduledAt) {
      setError("Choose a date and time.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api("/api/v1/bookings", {
        method: "POST",
        body: {
          service_card_id: card.id,
          fulfillment_mode: mode,
          scheduled_at: new Date(scheduledAt).toISOString(),
          location_details: {
            address: address || undefined,
            notes: notes || undefined,
          },
        },
      });
      setBooked(true);
      setBookingOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article
      className={cn(
        "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm",
        compact ? "" : "sm:p-6",
      )}
    >
      <div className="flex items-start gap-4">
        <Avatar
          name={profileName(card.provider)}
          seed={card.provider.id}
          url={card.provider.avatar_url}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold tracking-tight text-slate-900">
                {card.title}
              </h3>
              <Link
                href={`/services/providers/${card.provider.id}`}
                className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800"
              >
                {profileName(card.provider)}
              </Link>
            </div>
            {card.is_available_today ? (
              <Badge tone="emerald">
                <Clock className="h-3 w-3" />
                Available today
              </Badge>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {[card.provider.primary_city, card.provider.province]
                .filter(Boolean)
                .join(", ") || "Philippines"}
            </span>
            <span>{card.category_name}</span>
            {card.provider.verified_badges.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {card.provider.verified_badges
                  .slice(0, 2)
                  .map((badge) => verificationLabels[badge as keyof typeof verificationLabels] ?? badge)
                  .join(" · ")}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {card.bio ? (
        <p className="mt-4 line-clamp-3 text-sm leading-6 text-slate-600">{card.bio}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {card.fulfillment_modes.map((item) => (
          <Badge key={item} tone="sky">
            {fulfillmentLabels[item]}
          </Badge>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-stone-100 pt-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">{formatPrice(card)}</p>
          {card.price_notes ? (
            <p className="mt-0.5 text-xs text-slate-500">{card.price_notes}</p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Link
            href={`/services/providers/${card.provider.id}`}
            className={buttonClass("secondary", "sm")}
          >
            View profile
          </Link>
          <button type="button" onClick={openBooking} className={buttonClass("primary", "sm")}>
            <CalendarCheck className="h-4 w-4" />
            Book
          </button>
        </div>
      </div>

      {booked ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            Request sent. Track it in{" "}
            <Link href="/services/account" className="font-semibold underline">
              your service account
            </Link>
            .
          </div>
        </div>
      ) : null}

      {bookingOpen ? (
        <form onSubmit={submitBooking} className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4">
          {!user ? (
            <div className="text-sm text-slate-700">
              <p className="font-medium">Log in to request this booking.</p>
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className={buttonClass("primary", "sm", "mt-3")}
              >
                Log in to book
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Service mode
                </label>
                <select
                  value={mode}
                  onChange={(event) => setMode(event.target.value as FulfillmentMode)}
                  className={inputClass}
                >
                  {card.fulfillment_modes.map((item) => (
                    <option key={item} value={item}>
                      {fulfillmentLabels[item]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Preferred schedule
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Address or meeting point
                </label>
                <input
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  className={inputClass}
                  placeholder={
                    mode === "ONLINE_REMOTE"
                      ? "Video call link or platform"
                      : "House, street, barangay, city"
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Notes for the provider
                </label>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  className={inputClass}
                  rows={3}
                  placeholder="Skill level, equipment, accessibility needs, etc."
                />
              </div>
              {error ? (
                <p className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {error}
                </p>
              ) : null}
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" disabled={submitting} className={buttonClass("primary", "sm")}>
                  {submitting ? "Sending…" : "Send booking request"}
                </button>
                <button
                  type="button"
                  onClick={() => setBookingOpen(false)}
                  className={buttonClass("ghost", "sm")}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </form>
      ) : null}

      {card.provider.verified_badges.length > 0 && !compact ? (
        <div className="mt-4 flex items-center gap-1 text-xs text-slate-500">
          <Star className="h-3.5 w-3.5 text-amber-500" />
          Verified credentials: {card.provider.verified_badges.join(", ")}
        </div>
      ) : null}
    </article>
  );
}
