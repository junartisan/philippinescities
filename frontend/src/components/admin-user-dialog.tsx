"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  MailCheck,
  MailX,
  Pencil,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  Avatar,
  Badge,
  buttonClass,
  Field,
  inputClass,
  Spinner,
} from "@/components/ui";
import { userRoles } from "@/lib/roles";
import { cn, formatDate } from "@/lib/utils";
import type { AccountBilling, Business, Role, User } from "@/lib/types";

const roleLabels: Record<Role, string> = {
  user: "User",
  owner: "Business owner",
  contributor: "Contributor",
  editor: "Editor",
  supervisor: "Supervisor",
  admin: "Administrator",
};

function formFromUser(user: User) {
  return {
    full_name: user.full_name,
    email: user.email,
    phone: user.phone ?? "",
    avatar_url: user.avatar_url ?? "",
    is_active: user.is_active,
    email_verified: Boolean(user.email_verified_at),
  };
}

export function AdminUserDialog({
  user,
  isSelf,
  onClose,
  onUpdated,
  onDeleted,
}: {
  user: User;
  isSelf: boolean;
  onClose: () => void;
  onUpdated: (user: User) => void;
  onDeleted: (userId: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => formFromUser(user));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loadingBusinesses, setLoadingBusinesses] = useState(true);
  const [billing, setBilling] = useState<AccountBilling | null>(null);
  const [loadingBilling, setLoadingBilling] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingBusinesses(true);
    setLoadingBilling(true);
    Promise.all([
      api<Business[]>(`/api/admin/users/${user.id}/businesses`),
      api<AccountBilling>(`/api/admin/users/${user.id}/billing`),
    ])
      .then(([biz, bill]) => {
        if (!active) return;
        setBusinesses(biz);
        setBilling(bill);
      })
      .catch((err) => {
        if (active) setError((current) => current || errorMessage(err));
      })
      .finally(() => {
        if (active) {
          setLoadingBusinesses(false);
          setLoadingBilling(false);
        }
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  function startEditing() {
    setForm(formFromUser(user));
    setEditing(true);
    setDeleteMode(false);
    setDeleteConfirm("");
    setError("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const updated = await api<User>(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        body: {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          avatar_url: form.avatar_url.trim() || null,
          is_active: form.is_active,
          email_verified: form.email_verified,
        },
      });
      onUpdated(updated);
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setDeleting(true);
    try {
      await api(`/api/admin/users/${user.id}`, { method: "DELETE" });
      onDeleted(user.id);
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-user-dialog-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 p-5">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={user.full_name} seed={user.id} size="md" />
            <div className="min-w-0">
              <h2
                id="admin-user-dialog-title"
                className="truncate text-base font-semibold text-slate-900"
              >
                {user.full_name}
              </h2>
              <p className="truncate text-sm text-slate-500">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={buttonClass("ghost", "sm")}
            aria-label="Close profile"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {error ? <Alert>{error}</Alert> : null}

          {editing ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="admin_user_full_name">
                  <input
                    id="admin_user_full_name"
                    className={inputClass}
                    value={form.full_name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        full_name: event.target.value,
                      }))
                    }
                    required
                    minLength={2}
                    maxLength={120}
                  />
                </Field>
                <Field label="Email address" htmlFor="admin_user_email">
                  <input
                    id="admin_user_email"
                    type="email"
                    className={inputClass}
                    value={form.email}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                    required
                  />
                </Field>
                <Field label="Phone" htmlFor="admin_user_phone">
                  <input
                    id="admin_user_phone"
                    className={inputClass}
                    value={form.phone}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    maxLength={30}
                  />
                </Field>
                <Field label="Avatar URL" htmlFor="admin_user_avatar_url">
                  <input
                    id="admin_user_avatar_url"
                    type="url"
                    className={inputClass}
                    value={form.avatar_url}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        avatar_url: event.target.value,
                      }))
                    }
                    maxLength={500}
                  />
                </Field>
              </div>
              <div className="flex flex-wrap gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        is_active: event.target.checked,
                      }))
                    }
                    disabled={isSelf}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Account active
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.email_verified}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        email_verified: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Email verified
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className={buttonClass("primary", "sm")}
                  disabled={saving}
                >
                  {saving ? <Spinner className="h-4 w-4" /> : null}
                  Save changes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setError("");
                  }}
                  className={buttonClass("secondary", "sm")}
                  disabled={saving}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge tone={user.is_active ? "emerald" : "rose"}>
                  {user.is_active ? "Active" : "Inactive"}
                </Badge>
                <Badge tone={user.email_verified_at ? "sky" : "amber"}>
                  {user.email_verified_at ? (
                    <MailCheck className="h-3.5 w-3.5" />
                  ) : (
                    <MailX className="h-3.5 w-3.5" />
                  )}
                  {user.email_verified_at ? "Email verified" : "Email unverified"}
                </Badge>
                <Badge tone={user.two_factor_enabled ? "violet" : "stone"}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Two-step {user.two_factor_enabled ? "on" : "off"}
                </Badge>
              </div>

              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Email
                  </dt>
                  <dd className="mt-1 break-all text-sm text-slate-800">
                    {user.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Phone
                  </dt>
                  <dd className="mt-1 text-sm text-slate-800">
                    {user.phone || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Joined
                  </dt>
                  <dd className="mt-1 text-sm text-slate-800">
                    {formatDate(user.created_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Email verified
                  </dt>
                  <dd className="mt-1 text-sm text-slate-800">
                    {formatDate(user.email_verified_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    User ID
                  </dt>
                  <dd className="mt-1 text-sm text-slate-800">{user.id}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Roles
                  </dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {userRoles(user).map((role) => (
                      <Badge key={role}>{roleLabels[role]}</Badge>
                    ))}
                  </dd>
                </div>
                {user.avatar_url ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                      Avatar URL
                    </dt>
                    <dd className="mt-1 break-all text-sm text-slate-800">
                      {user.avatar_url}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div className="border-t border-stone-100 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Listings</p>
                    <p className="text-xs text-slate-500">Business listings owned by this user.</p>
                  </div>
                  <Badge tone="stone">{businesses.length}</Badge>
                </div>
                {loadingBusinesses ? (
                  <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                    <Spinner className="h-4 w-4" /> Loading listings...
                  </div>
                ) : businesses.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-sm text-slate-500">
                    No listings owned by this user.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {businesses.map((business) => (
                      <li key={business.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 px-3 py-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium text-slate-900">{business.name}</p>
                            <Badge tone={business.status === "approved" ? "emerald" : business.status === "pending" ? "amber" : business.status === "rejected" ? "rose" : "stone"}>
                              {business.status}
                            </Badge>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {business.city?.name || "No city"} · {business.category?.name || "No category"}
                          </p>
                        </div>
                        <Link href={`/admin/businesses/${business.id}`} className={buttonClass("secondary", "sm")}>
                          <Building2 className="h-4 w-4" /> Manage
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-stone-100 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Billing</p>
                    <p className="text-xs text-slate-500">Subscriptions and payment requests for this owner.</p>
                  </div>
                  {billing ? <Badge tone="stone">{billing.pending_payments} pending</Badge> : null}
                </div>
                {loadingBilling ? (
                  <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                    <Spinner className="h-4 w-4" /> Loading billing...
                  </div>
                ) : !billing || billing.businesses.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-sm text-slate-500">
                    No billing records for this user.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-slate-600"><span className="font-semibold text-slate-900">{billing.active_article_subscriptions}</span> active article subs</div>
                      <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-slate-600"><span className="font-semibold text-slate-900">{billing.active_featured_listings}</span> active featured</div>
                      <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs text-slate-600"><span className="font-semibold text-slate-900">{billing.pending_payments}</span> pending payments</div>
                    </div>
                    {billing.businesses.map((item) => (
                      <div key={item.business.id} className="rounded-xl border border-stone-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-slate-900">{item.business.name}</p>
                          <div className="flex flex-wrap gap-1.5">
                            <Badge tone={item.article.is_paid ? "emerald" : item.article.manual_payment_pending ? "amber" : "stone"}>
                              {item.article.is_paid ? "Article sub active" : item.article.manual_payment_pending ? "Payment pending" : "No article sub"}
                            </Badge>
                            <Badge tone={item.featured.is_featured ? "emerald" : item.featured.pending_request ? "amber" : "stone"}>
                              {item.featured.is_featured ? "Featured active" : item.featured.pending_request ? "Featured pending" : "Not featured"}
                            </Badge>
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Manual paid until: {item.article.manual_paid_until ? formatDate(item.article.manual_paid_until) : "—"} · Featured until: {item.featured.featured_until ? formatDate(item.featured.featured_until) : "—"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Link href={`/admin/businesses/${item.business.id}`} className={buttonClass("secondary", "sm")}>Manage subscription</Link>
                          <Link href="/admin/payments" className={buttonClass("ghost", "sm")}>Payments queue</Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-4">
                <button
                  type="button"
                  onClick={startEditing}
                  className={buttonClass("secondary", "sm")}
                >
                  <Pencil className="h-4 w-4" />
                  Edit profile
                </button>
                {!isSelf ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteMode(true);
                      setDeleteConfirm("");
                      setError("");
                    }}
                    className={buttonClass("danger", "sm")}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete user
                  </button>
                ) : null}
              </div>
            </>
          )}

          {deleteMode ? (
            <form
              onSubmit={handleDelete}
              className="space-y-4 rounded-xl border border-rose-200 bg-rose-50 p-4"
            >
              <div>
                <p className="text-sm font-semibold text-rose-900">
                  Delete {user.full_name}?
                </p>
                <p className="mt-1 text-sm text-rose-800">
                  This permanently deletes their account, reviews, claims,
                  comments, contributor profile, and business team access.
                </p>
              </div>
              <Field
                label={`Type ${user.email} to confirm`}
                htmlFor="admin_user_delete_confirm"
              >
                <input
                  id="admin_user_delete_confirm"
                  className={inputClass}
                  value={deleteConfirm}
                  onChange={(event) => setDeleteConfirm(event.target.value)}
                  autoComplete="off"
                  required
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className={cn(
                    buttonClass("danger", "sm"),
                    deleteConfirm.trim().toLowerCase() !==
                      user.email.toLowerCase()
                      ? "pointer-events-none opacity-60"
                      : "",
                  )}
                  disabled={
                    deleting ||
                    deleteConfirm.trim().toLowerCase() !==
                      user.email.toLowerCase()
                  }
                >
                  {deleting ? <Spinner className="h-4 w-4" /> : null}
                  Delete permanently
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteMode(false);
                    setDeleteConfirm("");
                    setError("");
                  }}
                  className={buttonClass("secondary", "sm")}
                  disabled={deleting}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
