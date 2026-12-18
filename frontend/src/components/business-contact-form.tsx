"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { api, errorMessage } from "@/lib/api";
import type { Business, BusinessMessage } from "@/lib/types";
import { Alert, buttonClass, inputClass, textareaClass } from "@/components/ui";

export function BusinessContactForm({ business }: { business: Business }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    sender_name: "",
    sender_email: "",
    sender_phone: "",
    subject: "",
    body: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  if (!user) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Send a message</h2>
        <p className="mt-2 text-sm text-slate-500">
          Log in to send information or an inquiry to this business.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(`/businesses/${business.slug}`)}`}
          className={buttonClass("secondary", "sm", "mt-3 w-full")}
        >
          Log in to message
        </Link>
      </div>
    );
  }

  if (business.owner?.id === user.id || business.my_role) {
    return null;
  }

  if (!business.owner) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Send a message</h2>
        <p className="mt-2 text-sm text-slate-500">
          This listing is not claimed yet. Messaging is available once the business owner claims the listing.
        </p>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setError("");
    setSubmitting(true);
    try {
      await api<BusinessMessage>(`/api/businesses/${business.id}/messages`, {
        method: "POST",
        body: {
          sender_name: (form.sender_name || user.full_name).trim(),
          sender_email: (form.sender_email || user.email).trim(),
          sender_phone: form.sender_phone.trim() || null,
          subject: form.subject.trim(),
          body: form.body.trim(),
        },
      });
      setSent(true);
      setForm({ sender_name: "", sender_email: "", sender_phone: "", subject: "", body: "" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">Send a message</h2>
      <p className="mt-2 text-sm text-slate-500">
        Send information or an inquiry to {business.name}. The business owner and team will be notified.
      </p>
      {sent ? (
        <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Message sent. The business can reply to you by notification and email.
        </div>
      ) : null}
      {error ? <div className="mt-3"><Alert>{error}</Alert></div> : null}
      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Your name</span>
          <input
            className={inputClass}
            value={form.sender_name}
            onChange={(e) => setForm((p) => ({ ...p, sender_name: e.target.value }))}
            placeholder={user.full_name}
            maxLength={120}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Email</span>
          <input
            type="email"
            className={inputClass}
            value={form.sender_email}
            onChange={(e) => setForm((p) => ({ ...p, sender_email: e.target.value }))}
            placeholder={user.email}
            maxLength={255}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Phone (optional)</span>
          <input
            className={inputClass}
            value={form.sender_phone}
            onChange={(e) => setForm((p) => ({ ...p, sender_phone: e.target.value }))}
            placeholder="+639..."
            maxLength={30}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Subject</span>
          <input
            className={inputClass}
            value={form.subject}
            onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
            placeholder="Inquiry about..."
            required
            minLength={3}
            maxLength={200}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Message</span>
          <textarea
            className={textareaClass + " min-h-[120px]"}
            value={form.body}
            onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
            placeholder="Write your message..."
            required
            minLength={5}
            maxLength={4000}
          />
        </label>
        <button type="submit" disabled={submitting} className={buttonClass("primary", "sm", "w-full")}>
          <Send className="h-3.5 w-3.5" />
          {submitting ? "Sending…" : "Send message"}
        </button>
      </form>
    </div>
  );
}
