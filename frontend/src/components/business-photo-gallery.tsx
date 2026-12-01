"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { sortedBusinessPhotos } from "@/lib/photos";
import type { BusinessPhoto } from "@/lib/types";
import { cn } from "@/lib/utils";

interface BusinessPhotoGalleryProps {
  photos: BusinessPhoto[];
  name: string;
}

function imageStyle(url: string) {
  return { backgroundImage: `url("${url.replace(/"/g, '\\"')}")` };
}

function tileClass(index: number, count: number): string {
  if (count === 1) {
    return "col-span-2 h-72 sm:col-span-4 sm:h-[19rem]";
  }
  if (index === 0) {
    return "col-span-2 row-span-2 min-h-[16rem] sm:col-span-2";
  }
  if (count < 4 || index === 1) {
    return "col-span-2 min-h-[8rem] sm:col-span-2";
  }
  if (index === 4) {
    return "col-span-2 min-h-[8rem] sm:col-span-2";
  }
  return "col-span-1 min-h-[8rem] sm:col-span-1";
}

export function BusinessPhotoGallery({ photos, name }: BusinessPhotoGalleryProps) {
  const ordered = sortedBusinessPhotos(photos);
  const preview = ordered.slice(0, 5);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    if (activeIndex === null) return;
    const currentIndex = activeIndex;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setActiveIndex(null);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setActiveIndex((currentIndex - 1 + ordered.length) % ordered.length);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setActiveIndex((currentIndex + 1) % ordered.length);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeIndex, ordered.length]);

  if (ordered.length === 0) return null;

  const activePhoto = activeIndex === null ? null : ordered[activeIndex];

  return (
    <>
      <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-lg font-semibold text-slate-900">Photos</h2>
          <span className="text-xs text-slate-500">
            {photos.length} {photos.length === 1 ? "photo" : "photos"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:auto-rows-[9rem] sm:grid-cols-4">
          {preview.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={photo.caption ?? `${name} photo ${index + 1}`}
              style={imageStyle(photo.url)}
              className={cn(
                "group relative overflow-hidden rounded-2xl bg-cover bg-center ring-1 ring-black/5 transition duration-300 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                tileClass(index, preview.length),
              )}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" />
              {photo.caption ? (
                <span className="absolute bottom-2 left-2 right-2 line-clamp-1 text-left text-xs font-medium text-white">
                  {photo.caption}
                </span>
              ) : null}
              {index === preview.length - 1 && photos.length > preview.length ? (
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-2xl font-semibold text-white">
                  +{photos.length - preview.length}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </section>

      {activeIndex !== null && activePhoto ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 text-white sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${name} photos`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setActiveIndex(null);
          }}
        >
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
            <p className="text-sm font-medium text-white/80">
              {name} · {activeIndex + 1} of {ordered.length}
            </p>
            <button
              type="button"
              onClick={() => setActiveIndex(null)}
              autoFocus
              aria-label="Close photos"
              className="rounded-full bg-white/10 p-2 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center py-3">
            <div
              role="img"
              aria-label={activePhoto.caption ?? `${name} photo ${activeIndex + 1}`}
              style={imageStyle(activePhoto.url)}
              className="h-full w-full rounded-xl bg-contain bg-center bg-no-repeat"
            />
            <button
              type="button"
              onClick={() => setActiveIndex((activeIndex - 1 + ordered.length) % ordered.length)}
              aria-label="Previous photo"
              className="absolute left-1 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2.5 text-white transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:left-4 sm:p-3"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((activeIndex + 1) % ordered.length)}
              aria-label="Next photo"
              className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2.5 text-white transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:right-4 sm:p-3"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="mx-auto w-full max-w-6xl">
            {activePhoto.caption ? (
              <p className="pb-2 text-center text-sm text-white/80">{activePhoto.caption}</p>
            ) : null}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {ordered.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Show photo ${index + 1}`}
                  aria-current={index === activeIndex ? "true" : undefined}
                  style={imageStyle(photo.url)}
                  className={cn(
                    "h-14 w-20 shrink-0 rounded-lg bg-cover bg-center ring-1 ring-white/20 transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400",
                    index === activeIndex && "ring-2 ring-amber-300",
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
