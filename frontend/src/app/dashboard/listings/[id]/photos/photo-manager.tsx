"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { ArrowLeft, ImageIcon, Star, Trash2, UploadCloud } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { sortedBusinessPhotos } from "@/lib/photos";
import { hasRole } from "@/lib/roles";
import {
  Alert,
  buttonClass,
  EmptyState,
  Field,
  inputClass,
  PageLoader,
  Spinner,
} from "@/components/ui";
import type { Business, BusinessPhoto } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

function imageStyle(url: string) {
  return { backgroundImage: `url("${url.replace(/"/g, '\\"')}")` };
}

export function BusinessPhotoManager() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const businessId = Number(params.id);

  const [business, setBusiness] = useState<Business | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [captions, setCaptions] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api<Business>(`/api/businesses/${businessId}`);
      setBusiness(data);
      setCaptions(
        Object.fromEntries(
          data.photos.map((photo) => [photo.id, photo.caption ?? ""]),
        ),
      );
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const canManage = Boolean(
    business &&
      user &&
      (business.my_role === "owner" ||
        business.my_role === "corporate_admin" ||
        hasRole(user, "admin")),
  );

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
  }

  async function handleUpload() {
    if (!file) {
      setError("Choose an image first.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Choose an image of 5 MB or smaller.");
      return;
    }

    setUploading(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (caption.trim()) formData.append("caption", caption.trim());
      await api<BusinessPhoto>(`/api/businesses/${businessId}/photos`, { formData });
      setFile(null);
      setCaption("");
      const input = document.getElementById("business-photo-file") as HTMLInputElement | null;
      if (input) input.value = "";
      setNotice("Photo uploaded.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveCaption(photo: BusinessPhoto) {
    setBusyId(photo.id);
    setError("");
    setNotice("");
    try {
      await api<BusinessPhoto>(`/api/businesses/${businessId}/photos/${photo.id}`, {
        method: "PATCH",
        body: { caption: captions[photo.id]?.trim() || null },
      });
      setNotice("Caption saved.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleMakePrimary(photo: BusinessPhoto) {
    setBusyId(photo.id);
    setError("");
    setNotice("");
    try {
      await api<BusinessPhoto>(`/api/businesses/${businessId}/photos/${photo.id}`, {
        method: "PATCH",
        body: { is_primary: true },
      });
      setNotice("Cover photo updated.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(photo: BusinessPhoto) {
    if (!window.confirm("Remove this photo?")) return;
    setBusyId(photo.id);
    setError("");
    setNotice("");
    try {
      await api(`/api/businesses/${businessId}/photos/${photo.id}`, {
        method: "DELETE",
      });
      setNotice("Photo removed.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <PageLoader label="Loading business photos…" />;
  if (!business || !canManage) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <EmptyState
          icon={<ImageIcon className="h-5 w-5" />}
          title="Photos unavailable"
          description="Only listing owners and corporate admins can manage these photos."
          action={
            <Link href="/dashboard/listings" className={buttonClass("primary", "sm")}>
              Back to listings
            </Link>
          }
        />
      </div>
    );
  }

  const photos = sortedBusinessPhotos(business.photos);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <Link
        href="/dashboard/listings"
        className="inline-flex items-center gap-2 text-sm text-slate-500 transition hover:text-emerald-700"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to listings
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Business photos
          </h1>
          <p className="mt-1 text-sm text-slate-500">{business.name}</p>
        </div>
        <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-slate-600">
          {photos.length} / 12 photos
        </span>
      </div>

      {error ? <div className="mt-5"><Alert tone="error">{error}</Alert></div> : null}
      {notice ? <div className="mt-5"><Alert tone="success">{notice}</Alert></div> : null}

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Photo" htmlFor="business-photo-file" hint="JPG, PNG, WebP, or GIF up to 5 MB.">
            <input
              id="business-photo-file"
              type="file"
              accept={ACCEPT}
              onChange={handleFileChange}
              className={inputClass}
            />
          </Field>
          <Field label="Caption" htmlFor="business-photo-caption" hint="Optional.">
            <input
              id="business-photo-caption"
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              placeholder="Front entrance"
              className={inputClass}
            />
          </Field>
          <button
            type="button"
            onClick={handleUpload}
            disabled={!file || uploading || photos.length >= 12}
            className={buttonClass("primary")}
          >
            {uploading ? <Spinner /> : <UploadCloud className="h-4 w-4" />}
            {uploading ? "Uploading…" : "Upload photo"}
          </button>
        </div>
      </section>

      {photos.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<ImageIcon className="h-5 w-5" />}
            title="No photos yet"
            description="Upload a few images to build a bento-style gallery for this listing."
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {photos.map((photo) => {
            const busy = busyId === photo.id;
            return (
              <section
                key={photo.id}
                className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
              >
                <div
                  role="img"
                  aria-label={photo.caption ?? "Business photo"}
                  style={imageStyle(photo.url)}
                  className="h-48 bg-cover bg-center"
                />
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      {photo.is_primary ? "Cover photo" : `Photo ${photo.sort_order + 1}`}
                    </span>
                    {photo.is_primary ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                        <Star className="h-3 w-3 fill-current" />
                        Primary
                      </span>
                    ) : null}
                  </div>
                  <Field label="Caption" htmlFor={`caption-${photo.id}`}>
                    <input
                      id={`caption-${photo.id}`}
                      value={captions[photo.id] ?? ""}
                      onChange={(event) =>
                        setCaptions((current) => ({
                          ...current,
                          [photo.id]: event.target.value,
                        }))
                      }
                      className={inputClass}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveCaption(photo)}
                      disabled={busy}
                      className={buttonClass("secondary", "sm")}
                    >
                      Save caption
                    </button>
                    {!photo.is_primary ? (
                      <button
                        type="button"
                        onClick={() => handleMakePrimary(photo)}
                        disabled={busy}
                        className={buttonClass("secondary", "sm")}
                      >
                        Make cover
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleDelete(photo)}
                      disabled={busy}
                      className={buttonClass("danger", "sm")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
