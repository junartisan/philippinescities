"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Clock3,
  MapPin,
  Newspaper,
  Pencil,
  UserRound,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import { AdSlot } from "@/components/adsense";
import { useAuth } from "@/components/auth-provider";
import { hasAnyRole } from "@/lib/roles";
import { ShareButtons } from "@/components/share-buttons";
import {
  Alert,
  Avatar,
  Badge,
  BusinessLogo,
  buttonClass,
  EmptyState,
  PageLoader,
} from "@/components/ui";
import { ARTICLE_TYPE_LABELS, articleTypeTone } from "@/lib/articles";
import { formatDate } from "@/lib/utils";
import type { Article, ArticleEventResponse } from "@/lib/types";

type ArticleClientProps = {
  initialArticle?: Article;
};

export default function ArticleDetailPage({
  initialArticle,
}: ArticleClientProps) {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();
  const hasInitial = useRef(Boolean(initialArticle));
  const [article, setArticle] = useState<Article | null>(initialArticle ?? null);
  const [loading, setLoading] = useState(!initialArticle);
  const [error, setError] = useState("");
  const [responses, setResponses] = useState<ArticleEventResponse[]>([]);
  const [responsesLoading, setResponsesLoading] = useState(false);
  const [responseBody, setResponseBody] = useState("");
  const [responseError, setResponseError] = useState("");
  const [responseSending, setResponseSending] = useState(false);
  const [replyBody, setReplyBody] = useState<Record<number, string>>({});
  const [replySending, setReplySending] = useState<number | null>(null);

  const loadResponses = useCallback(async (articleId: number) => {
    setResponsesLoading(true);
    try {
      const data = await api<ArticleEventResponse[]>(`/api/articles/${articleId}/responses`);
      setResponses(data);
    } catch {
      setResponses([]);
    } finally {
      setResponsesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!slug) return;
    if (hasInitial.current) {
      hasInitial.current = false;
      if (initialArticle?.article_type === "event") void loadResponses(initialArticle.id);
      return;
    }
    let active = true;
    setLoading(true);
    api<Article>(`/api/articles/${encodeURIComponent(slug)}`)
      .then((data) => {
        if (active) {
          setArticle(data);
          setError("");
          if (data.article_type === "event") void loadResponses(data.id);
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, loadResponses, initialArticle]);

  if (loading) return <PageLoader label="Loading update…" />;

  if (error || !article) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          icon={<Newspaper className="h-5 w-5" />}
          title="Update not found"
          description={
            error ||
            "This update may have been removed, or its listing no longer has an active subscription."
          }
          action={
            <Link href="/articles" className={buttonClass("primary", "sm")}>
              Browse business updates
            </Link>
          }
        />
      </div>
    );
  }

  const canEdit =
    hasAnyRole(user, ["admin", "editor", "supervisor"]) ||
    article.author?.id === user?.id;
  const canReplyToResponses =
    hasAnyRole(user, ["admin", "editor", "supervisor"]) ||
    article.business.my_role === "owner" ||
    article.business.my_role === "corporate_admin" ||
    article.business.my_role === "branch_manager" ||
    article.business.my_role === "staff";
  const editHref = `/dashboard/listings/${article.business_id}/articles?edit=${article.id}`;

  async function submitResponse() {
    if (!article) return;
    const body = responseBody.trim();
    if (!body) return;
    setResponseSending(true);
    setResponseError("");
    try {
      await api(`/api/articles/${article.id}/responses`, { method: "POST", body: { body } });
      setResponseBody("");
      await loadResponses(article.id);
    } catch (err) {
      setResponseError(errorMessage(err));
    } finally {
      setResponseSending(false);
    }
  }

  async function submitReply(responseId: number) {
    if (!article) return;
    const body = (replyBody[responseId] || "").trim();
    if (!body) return;
    setReplySending(responseId);
    try {
      await api(`/api/articles/${article.id}/responses/${responseId}/reply`, { method: "POST", body: { body } });
      setReplyBody((p) => ({ ...p, [responseId]: "" }));
      await loadResponses(article.id);
    } catch (err) {
      setResponseError(errorMessage(err));
    } finally {
      setReplySending(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" />
          All business updates
        </Link>
        {canEdit ? (
          <Link href={editHref} className={buttonClass("secondary", "sm")}>
            <Pencil className="h-4 w-4" />
            Edit update
          </Link>
        ) : null}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <article className="lg:col-span-2">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={articleTypeTone(article.article_type)}>
                {ARTICLE_TYPE_LABELS[article.article_type]}
              </Badge>
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <Clock3 className="h-3.5 w-3.5" />
                Published {formatDate(article.published_at)}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              {article.title}
            </h1>
            {article.summary ? (
              <p className="mt-3 text-lg leading-8 text-slate-600">
                {article.summary}
              </p>
            ) : null}

            {article.article_type === "event" && article.event_starts_at ? (
              <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-800">
                <p className="flex items-center gap-2 font-semibold">
                  <CalendarDays className="h-4 w-4" />
                  {formatDateTime(article.event_starts_at)}
                  {article.event_ends_at
                    ? ` – ${formatDateTime(article.event_ends_at)}`
                    : ""}
                </p>
              </div>
            ) : null}

            {article.cover_image_url ? (
              <div
                role="img"
                aria-label={`Cover image for ${article.title}`}
                className="mt-6 aspect-[4/3] w-full rounded-2xl bg-stone-200 bg-contain bg-center bg-no-repeat ring-1 ring-black/5 sm:aspect-[16/9]"
                style={{ backgroundImage: `url("${article.cover_image_url}")` }}
              />
            ) : null}

            <div className="mt-6 whitespace-pre-line text-base leading-8 text-slate-700">
              {article.body}
            </div>

            <div className="mt-8 flex items-center gap-3 border-t border-stone-100 pt-5">
              <Avatar
                name={article.author?.full_name ?? article.business.name}
                seed={article.author?.id ?? article.business.id}
                size="sm"
              />
              <div>
                <p className="text-sm font-medium text-slate-800">
                  {article.author?.full_name ?? article.business.name}
                </p>
                <p className="text-xs text-slate-500">
                  {article.author ? "Listing owner" : "Business listing"}
                </p>
              </div>
            </div>

            <ShareButtons
              title={article.title}
              path={`/articles/${article.slug}`}
              heading="Share this update"
            />
          </div>

          {article.article_type === "event" ? (
            <section id="responses" className="mt-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-lg font-semibold text-slate-900">Event responses</h2>
              <p className="mt-1 text-sm text-slate-500">
                Respond to this event post. The business owner and team will be notified.
              </p>

              {user ? (
                <div className="mt-4">
                  <textarea
                    value={responseBody}
                    onChange={(e) => setResponseBody(e.target.value)}
                    className="min-h-[100px] w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    placeholder="Write your response / RSVP message..."
                    maxLength={2000}
                  />
                  {responseError ? <p className="mt-2 text-sm text-rose-600">{responseError}</p> : null}
                  <div className="mt-2 flex justify-end">
                    <button type="button" onClick={() => void submitResponse()} disabled={responseSending || !responseBody.trim()} className={buttonClass("primary", "sm")}>
                      {responseSending ? "Sending…" : "Send response"}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">
                  <Link href={`/login?next=${encodeURIComponent(`/articles/${article.slug}`)}`} className="font-medium text-emerald-700 hover:text-emerald-800">Log in</Link> to respond.
                </p>
              )}

              <div className="mt-6 space-y-4">
                {responsesLoading ? <p className="text-sm text-slate-500">Loading responses…</p> : null}
                {!responsesLoading && responses.length === 0 ? (
                  <p className="text-sm text-slate-500">No responses yet.</p>
                ) : null}
                {responses.map((response) => (
                  <div key={response.id} className="rounded-2xl border border-stone-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">{response.user.full_name}</p>
                      <p className="text-xs text-slate-400">{formatDateTime(response.created_at)}</p>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{response.body}</p>
                    {response.replies.length > 0 ? (
                      <div className="mt-3 space-y-2 border-l-2 border-emerald-100 pl-3">
                        {response.replies.map((reply) => (
                          <div key={reply.id} className="rounded-lg bg-stone-50 px-3 py-2">
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-xs font-semibold text-slate-700">{reply.user.full_name}</p>
                              <p className="text-xs text-slate-400">{formatDateTime(reply.created_at)}</p>
                            </div>
                            <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{reply.body}</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {canReplyToResponses ? (
                      <div className="mt-3">
                        <textarea
                          value={replyBody[response.id] || ""}
                          onChange={(e) => setReplyBody((p) => ({ ...p, [response.id]: e.target.value }))}
                          className="min-h-[72px] w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                          placeholder="Reply as business team..."
                          maxLength={2000}
                        />
                        <div className="mt-2 flex justify-end">
                          <button type="button" onClick={() => void submitReply(response.id)} disabled={replySending === response.id || !(replyBody[response.id] || "").trim()} className={buttonClass("secondary", "sm")}>
                            {replySending === response.id ? "Sending…" : "Reply"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              Published by
            </h2>
            <div className="mt-4 flex items-center gap-3">
              <BusinessLogo
                name={article.business.name}
                seed={article.business.id}
                logoUrl={article.business.logo_url}
                size="md"
              />
              <div className="min-w-0">
                <Link
                  href={`/businesses/${article.business.slug}`}
                  className="block truncate text-sm font-semibold text-slate-900 hover:text-emerald-700"
                >
                  {article.business.name}
                </Link>
                <Link
                  href={`/categories/${article.business.category.slug}`}
                  className="mt-0.5 block text-xs text-slate-500 hover:text-emerald-700"
                >
                  {article.business.category.name}
                </Link>
              </div>
            </div>
            <Link
              href={`/cities/${article.business.city.slug}`}
              className="mt-4 flex items-center gap-1.5 text-xs text-slate-500 hover:text-emerald-700"
            >
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              {article.business.city.name}
              {article.business.city.province
                ? `, ${article.business.city.province}`
                : ""}
            </Link>
            <div className="mt-4 flex flex-col gap-2">
              <Link
                href={`/businesses/${article.business.slug}`}
                className={buttonClass("secondary", "sm", "w-full")}
              >
                View business profile
              </Link>
              <Link
                href={`/articles?business_id=${article.business.id}`}
                className={buttonClass("ghost", "sm", "w-full")}
              >
                <Newspaper className="h-4 w-4" />
                More updates
              </Link>
            </div>
          </div>

          {article.author ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <UserRound className="h-4 w-4 text-emerald-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Article author
                </h2>
              </div>
              <p className="mt-3 text-sm text-slate-600">
                {article.author.full_name}
              </p>
            </div>
          ) : null}

          <AdSlot
            slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_DETAIL}
            kind="sidebar"
            format="rectangle"
            minHeight={250}
          />

          <Alert tone="info">
            Updates are published by paid business owners and stay public
            while the listing is approved and the subscription is active.
          </Alert>
        </aside>
      </div>
    </div>
  );
}
