"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Mail, MessageSquare, Reply } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  buttonClass,
  EmptyState,
  PageLoader,
  textareaClass,
} from "@/components/ui";
import { formatDateTime } from "@/lib/utils";
import type { Business, BusinessMessage } from "@/lib/types";

export default function ListingMessagesPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [business, setBusiness] = useState<Business | null>(null);
  const [messages, setMessages] = useState<BusinessMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [replyText, setReplyText] = useState<Record<number, string>>({});
  const [sending, setSending] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [biz, rows] = await Promise.all([
        api<Business>(`/api/businesses/${id}`),
        api<BusinessMessage[]>(`/api/businesses/${id}/messages`),
      ]);
      setBusiness(biz);
      setMessages(rows);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendReply(messageId: number) {
    const body = (replyText[messageId] || "").trim();
    if (!body || !id) return;
    setSending(messageId);
    setError("");
    try {
      await api(`/api/businesses/${id}/messages/${messageId}/reply`, {
        method: "POST",
        body: { body },
      });
      setReplyText((prev) => ({ ...prev, [messageId]: "" }));
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(null);
    }
  }

  if (loading) return <PageLoader label="Loading messages…" />;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/dashboard/listings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my listings
        </Link>
        <h2 className="mt-3 text-lg font-semibold text-slate-900">
          Messages{business ? ` for ${business.name}` : ""}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Messages sent by users from your business listing. Replies are sent to the sender by in-app notification and email.
        </p>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {messages.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" />}
          title="No messages yet"
          description="When someone uses the contact form on your listing, their message will appear here."
        />
      ) : (
        <ul className="space-y-4">
          {messages.map((message) => (
            <li key={message.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{message.subject}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    From {message.sender_name} · {message.sender_email}
                    {message.sender_phone ? ` · ${message.sender_phone}` : ""}
                  </p>
                </div>
                <p className="text-xs text-slate-400">{formatDateTime(message.created_at)}</p>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{message.body}</p>

              {message.replies.length > 0 ? (
                <div className="mt-4 space-y-3 border-t border-stone-100 pt-4">
                  {message.replies.map((reply) => (
                    <div key={reply.id} className="rounded-xl bg-stone-50 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-700">{reply.user.full_name}</p>
                        <p className="text-xs text-slate-400">{formatDateTime(reply.created_at)}</p>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{reply.body}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 border-t border-stone-100 pt-4">
                <label className="block text-xs font-medium text-slate-700">Reply</label>
                <textarea
                  value={replyText[message.id] || ""}
                  onChange={(e) => setReplyText((prev) => ({ ...prev, [message.id]: e.target.value }))}
                  className={textareaClass + " mt-1.5 min-h-[90px]"}
                  placeholder="Write a reply to the sender…"
                  maxLength={4000}
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void sendReply(message.id)}
                    disabled={sending === message.id || !(replyText[message.id] || "").trim()}
                    className={buttonClass("primary", "sm")}
                  >
                    <Reply className="h-3.5 w-3.5" />
                    {sending === message.id ? "Sending…" : "Send reply"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
