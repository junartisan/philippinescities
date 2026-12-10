"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Tags, Trash2, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import {
  Alert,
  buttonClass,
  EmptyState,
  Field,
  inputClass,
  PageLoader,
  Spinner,
} from "@/components/ui";
import type { BlogCategory } from "@/lib/types";

const empty = { name: "", description: "" };

export default function AdminBlogCategoriesPage() {
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<BlogCategory | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api<BlogCategory[]>("/api/blog-categories");
      setCategories(data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) return;
    setBusy("save");
    setNotice("");
    try {
      await api(
        editing
          ? `/api/admin/blog-categories/${editing.id}`
          : "/api/admin/blog-categories",
        {
          method: editing ? "PATCH" : "POST",
          body: { name, description: form.description.trim() || null },
        },
      );
      setNotice(editing ? "Blog category updated." : "Blog category created.");
      setForm(empty);
      setEditing(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  async function remove(category: BlogCategory) {
    if (!window.confirm(`Delete the blog category "${category.name}"? Categories still used by posts cannot be deleted.`)) return;
    setBusy(`delete-${category.id}`);
    setNotice("");
    try {
      await api(`/api/admin/blog-categories/${category.id}`, { method: "DELETE" });
      if (editing?.id === category.id) {
        setEditing(null);
        setForm(empty);
      }
      setNotice("Blog category deleted.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  if (loading) return <PageLoader label="Loading blog categories…" />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-violet-700">Blog & articles</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Blog categories</h2>
        <p className="mt-2 text-sm text-slate-600">Manage categories used by city blog posts.</p>
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
            <Tags className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Categories</h3>
            <p className="text-xs text-slate-500">{categories.length} categories</p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-4 space-y-3">
          <Field label="Name" htmlFor="blog-category-name">
            <input id="blog-category-name" className={inputClass} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Guides" maxLength={100} required minLength={2} />
          </Field>
          <Field label="Description" htmlFor="blog-category-description">
            <input id="blog-category-description" className={inputClass} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Optional short description" maxLength={500} />
          </Field>
          <div className="flex gap-2">
            <button type="submit" disabled={busy === "save"} className={buttonClass("primary", "sm")}>
              {busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : editing ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {editing ? "Save category" : "Add category"}
            </button>
            {editing ? (
              <button type="button" onClick={() => { setEditing(null); setForm(empty); }} className={buttonClass("ghost", "sm")}>
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            ) : null}
          </div>
        </form>

        {categories.length === 0 ? (
          <div className="mt-5">
            <EmptyState icon={<Tags className="h-5 w-5" />} title="No blog categories yet" description="Add the first blog category above." />
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-100">
            {categories.map((category) => (
              <li key={category.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{category.name}</p>
                  <p className="truncate text-xs text-slate-400">/{category.slug}{category.description ? ` · ${category.description}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => { setEditing(category); setForm({ name: category.name, description: category.description ?? "" }); setError(""); }} aria-label={`Edit ${category.name}`} className={buttonClass("ghost", "sm")}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => remove(category)} disabled={busy === `delete-${category.id}`} aria-label={`Delete ${category.name}`} className={buttonClass("ghost", "sm", "text-rose-600 hover:bg-rose-50 hover:text-rose-700")}>
                    {busy === `delete-${category.id}` ? <Spinner className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
