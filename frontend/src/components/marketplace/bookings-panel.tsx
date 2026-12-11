"use client";

import { useState, type FormEvent } from "react";
import { CalendarClock, CheckCircle2, Star, XCircle } from "lucide-react";
import { Badge, buttonClass, inputClass, selectClass } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  bookingStatusLabels,
  fulfillmentLabels,
  type Booking,
  type BookingStatus,
  type UnifiedProfile,
} from "@/lib/marketplace";
import { cn } from "@/lib/utils";

const scoreFields = [
  ["punctuality_score", "Punctuality"],
  ["skill_score", "Skill"],
  ["communication_score", "Communication"],
  ["value_score", "Value"],
] as const;

type ScoreField = (typeof scoreFields)[number][0];
type Scores = Record<ScoreField, number>;

const emptyScores: Scores = {
  punctuality_score: 5,
  skill_score: 5,
  communication_score: 5,
  value_score: 5,
};

export function BookingsPanel({
  profile,
  onChanged,
}: {
  profile: UnifiedProfile;
  onChanged: () => void;
}) {
  const [role, setRole] = useState<"seeker" | "provider">("seeker");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewingId, setReviewingId] = useState("");
  const [scores, setScores] = useState<Scores>(emptyScores);
  const [comment, setComment] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  const bookings = role === "seeker" ? profile.bookings_as_seeker : profile.bookings_as_provider;

  async function updateStatus(booking: Booking, status: BookingStatus) {
    setBusyId(booking.id);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/bookings/${booking.id}/status`, {
        method: "PATCH",
        body: { status },
      });
      setMessage(`Booking ${bookingStatusLabels[status].toLowerCase()}.`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  function startReview(booking: Booking) {
    setReviewingId(booking.id);
    setScores(emptyScores);
    setComment("");
    setError("");
    setMessage("");
  }

  async function submitReview(event: FormEvent<HTMLFormElement>, booking: Booking) {
    event.preventDefault();
    setSavingReview(true);
    setError("");
    setMessage("");
    try {
      await api(`/api/v1/bookings/${booking.id}/review`, {
        method: "POST",
        body: { ...scores, comment: comment || null },
      });
      setReviewingId("");
      setMessage("Review submitted.");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingReview(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bookings</h2>
          <p className="mt-1 text-sm text-slate-500">
            Track requests as a seeker and manage incoming work as a provider.
          </p>
        </div>
        <div className="inline-flex rounded-full border border-stone-200 bg-white p-1">
          {(["seeker", "provider"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRole(item)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition",
                role === item ? "bg-emerald-600 text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
      ) : null}
      {message ? (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
      ) : null}

      <div className="mt-5 space-y-3">
        {bookings.length === 0 ? (
          <p className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-slate-500">
            No {role} bookings yet.
          </p>
        ) : (
          bookings.map((booking) => (
            <article key={booking.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{booking.service_title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {booking.category_name} ·{" "}
                    {role === "seeker" ? `Provider: ${booking.provider_name}` : `Seeker: ${booking.seeker_name}`}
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
                  {new Date(booking.scheduled_at).toLocaleString("en-PH", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                <span>{fulfillmentLabels[booking.fulfillment_mode]}</span>
                {booking.agreed_price_php ? (
                  <span>
                    ₱{Number(booking.agreed_price_php).toLocaleString("en-PH")}
                  </span>
                ) : null}
              </div>

              {typeof booking.location_details.address === "string" &&
              booking.location_details.address ? (
                <p className="mt-2 text-xs text-slate-500">
                  Location: {String(booking.location_details.address)}
                </p>
              ) : null}

              {booking.review ? (
                <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-xs text-amber-900">
                  <p className="flex items-center gap-1 font-semibold">
                    <Star className="h-3.5 w-3.5" />
                    Reviewed · overall{" "}
                    {(
                      (booking.review.punctuality_score +
                        booking.review.skill_score +
                        booking.review.communication_score +
                        booking.review.value_score) /
                      4
                    ).toFixed(2)}
                  </p>
                  {booking.review.comment ? (
                    <p className="mt-1 leading-5">{booking.review.comment}</p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                {role === "provider" && booking.status === "REQUESTED" ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === booking.id}
                      onClick={() => void updateStatus(booking, "CONFIRMED")}
                      className={buttonClass("primary", "sm")}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm
                    </button>
                    <button
                      type="button"
                      disabled={busyId === booking.id}
                      onClick={() => void updateStatus(booking, "CANCELLED")}
                      className={buttonClass("secondary", "sm")}
                    >
                      <XCircle className="h-4 w-4" />
                      Decline
                    </button>
                  </>
                ) : null}
                {role === "provider" && booking.status === "CONFIRMED" ? (
                  <button
                    type="button"
                    disabled={busyId === booking.id}
                    onClick={() => void updateStatus(booking, "COMPLETED")}
                    className={buttonClass("primary", "sm")}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark complete
                  </button>
                ) : null}
                {role === "seeker" &&
                (booking.status === "REQUESTED" || booking.status === "CONFIRMED") ? (
                  <button
                    type="button"
                    disabled={busyId === booking.id}
                    onClick={() => void updateStatus(booking, "CANCELLED")}
                    className={buttonClass("secondary", "sm")}
                  >
                    <XCircle className="h-4 w-4" />
                    Cancel
                  </button>
                ) : null}
                {role === "seeker" && booking.can_review ? (
                  <button
                    type="button"
                    onClick={() => startReview(booking)}
                    className={buttonClass("primary", "sm")}
                  >
                    <Star className="h-4 w-4" />
                    Leave structured review
                  </button>
                ) : null}
              </div>

              {reviewingId === booking.id ? (
                <form
                  onSubmit={(event) => void submitReview(event, booking)}
                  className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-4">
                    {scoreFields.map(([field, label]) => (
                      <label key={field} className="text-xs font-medium text-slate-600">
                        {label}
                        <select
                          value={scores[field]}
                          onChange={(event) =>
                            setScores((current) => ({
                              ...current,
                              [field]: Number(event.target.value),
                            }))
                          }
                          className={selectClass}
                        >
                          {[5, 4, 3, 2, 1].map((score) => (
                            <option key={score} value={score}>
                              {score} star{score === 1 ? "" : "s"}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <label className="mt-3 block text-xs font-medium text-slate-600">
                    Comment
                    <textarea
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      className={cn(inputClass, "mt-1 min-h-20")}
                      placeholder="What went well? What should other seekers know?"
                    />
                  </label>
                  <div className="mt-3 flex gap-2">
                    <button type="submit" disabled={savingReview} className={buttonClass("primary", "sm")}>
                      {savingReview ? "Submitting…" : "Submit review"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewingId("")}
                      className={buttonClass("ghost", "sm")}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
