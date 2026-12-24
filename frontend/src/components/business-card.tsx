import Link from "next/link";
import { MapPin } from "lucide-react";
import { primaryBusinessPhoto } from "@/lib/photos";
import type { Business } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, BusinessLogo, Stars } from "@/components/ui";

function imageStyle(url: string) {
  return { backgroundImage: `url("${url.replace(/"/g, '\\"')}")` };
}

export function BusinessCard({ business }: { business: Business }) {
  const photo = primaryBusinessPhoto(business.photos);

  return (
    <Link
      href={`/businesses/${business.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
    >
      <div
        role="img"
        aria-label={photo?.caption ?? `${business.name} listing photo`}
        style={photo ? imageStyle(photo.url) : undefined}
        className={cn(
          "relative h-40 w-full bg-gradient-to-br from-emerald-100 via-teal-50 to-amber-50",
          photo ? "bg-cover bg-center" : "",
        )}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        <span className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm">
          {business.category.name}
          {business.extra_categories?.length ? ` +${business.extra_categories.length}` : ""}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start gap-3.5">
          <BusinessLogo
            name={business.name}
            seed={business.id}
            logoUrl={business.logo_url}
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold text-slate-900 group-hover:text-emerald-700">
              {business.name}
            </h3>
            <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {business.city.name}
                {business.city.province ? `, ${business.city.province}` : ""}
              </span>
            </div>
          </div>
        </div>
        <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-500">
          {business.description || "No description provided yet."}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-5">
          <Stars
            rating={business.average_rating}
            count={business.review_count}
          />
          <div className="flex items-center gap-1.5">
            {business.is_featured ? <Badge tone="amber">Featured</Badge> : null}
            {business.is_claimed ? (
              <Badge tone="emerald">Claimed</Badge>
            ) : (
              <Badge>Unclaimed</Badge>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
