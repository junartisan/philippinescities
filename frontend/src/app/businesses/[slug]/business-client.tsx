"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Globe,
  ImageIcon,
  Mail,
  MapPin,
  MessageSquare,
  Network,
  Newspaper,
  Pencil,
  Phone,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Users,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { hasRole } from "@/lib/roles";
import { AdSlot } from "@/components/adsense";
import { BusinessArticles } from "@/components/business-articles";
import { BusinessCard } from "@/components/business-card";
import { BusinessPhotoGallery } from "@/components/business-photo-gallery";
import { BusinessVerificationBox } from "@/components/business-verification-box";
import { BusinessContactForm } from "@/components/business-contact-form";
import { ClaimBox } from "@/components/claim-box";
import { ReviewSection } from "@/components/review-section";
import {
  Alert,
  Avatar,
  Badge,
  BusinessLogo,
  buttonClass,
  EmptyState,
  PageLoader,
  Stars,
} from "@/components/ui";
import { formatBusinessAddress, formatDate } from "@/lib/utils";
import {
  businessGoogleMapsDirectionsUrl,
  businessGoogleMapsEmbedUrl,
  businessGoogleMapsUrl,
} from "@/lib/maps";
import type { Business, BusinessVerificationStatus } from "@/lib/types";

function ActionMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        ref.current.open = false;
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && ref.current) ref.current.open = false;
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <details ref={ref} className="group relative">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-stone-50 [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-56 rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
        {children}
      </div>
    </details>
  );
}

function MenuLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={(event) => {
        const details = event.currentTarget.closest("details");
        if (details) details.open = false;
      }}
      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-slate-700 transition hover:bg-stone-100 hover:text-slate-900"
    >
      <span className="text-slate-400">{icon}</span>
      {children}
    </Link>
  );
}

function roleLabel(role: Business["my_role"]) {
  if (role === "corporate_admin") return "Corporate admin";
  if (role === "branch_manager") return "Branch manager";
  if (role === "staff") return "Branch staff";
  if (role === "owner") return "Owner";
  return null;
}

function websiteHref(value: string) {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

type BusinessClientProps = {
  initialBusiness?: Business;
  initialRelatedBusinesses?: Business[];
};

export default function BusinessDetailPage({
  initialBusiness,
  initialRelatedBusinesses = [],
}: BusinessClientProps) {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();
  const hasInitial = useRef(Boolean(initialBusiness));
  const hasInitialRelated = useRef(
    Boolean(initialBusiness) && initialRelatedBusinesses.length > 0,
  );
  const [business, setBusiness] = useState<Business | null>(
    initialBusiness ?? null,
  );
  const [relatedBusinesses, setRelatedBusinesses] = useState<Business[]>(
    initialRelatedBusinesses,
  );
  const [loading, setLoading] = useState(!initialBusiness);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    if (hasInitial.current) {
      hasInitial.current = false;
      return;
    }
    let active = true;
    setLoading(true);
    api<Business>(`/api/businesses/slug/${encodeURIComponent(slug)}`)
      .then((data) => {
        if (active) {
          setBusiness(data);
          setError("");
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
  }, [slug]);

  useEffect(() => {
    if (hasInitialRelated.current) {
      hasInitialRelated.current = false;
      return;
    }
    if (!business) return;
    let active = true;
    Promise.all([
      api<{ items: Business[] }>(
        `/api/businesses?category_id=${business.category.id}&page_size=8`,
      ),
      api<{ items: Business[] }>(
        `/api/businesses?city_id=${business.city.id}&page_size=8`,
      ),
    ])
      .then(([categoryData, cityData]) => {
        if (!active) return;
        const seen = new Set<number>([business.id]);
        setRelatedBusinesses(
          [...categoryData.items, ...cityData.items]
            .filter((item) => {
              if (seen.has(item.id)) return false;
              seen.add(item.id);
              return true;
            })
            .slice(0, 4),
        );
      })
      .catch(() => {
        if (active) setRelatedBusinesses([]);
      });
    return () => {
      active = false;
    };
  }, [business]);

  if (loading) return <PageLoader label="Loading business…" />;

  if (error || !business) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          icon={<Store className="h-5 w-5" />}
          title="Business not found"
          description={error || "This listing may have been removed or is not public yet."}
          action={
            <Link href="/businesses" className={buttonClass("primary", "sm")}>
              Back to directory
            </Link>
          }
        />
      </div>
    );
  }

  const role = business.my_role;
  const canManage =
    Boolean(user) &&
    (Boolean(role) ||
      user?.id === business.owner?.id ||
      hasRole(user, "admin"));
  const canManageTeam = role === "owner" || role === "corporate_admin";
  const canManagePhotos =
    Boolean(user) &&
    (role === "owner" || role === "corporate_admin" || hasRole(user, "admin"));
  const mapsUrl = businessGoogleMapsUrl(business);
  const mapsDirectionsUrl = businessGoogleMapsDirectionsUrl(business);
  const mapsEmbedUrl = businessGoogleMapsEmbedUrl(business);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <li>
            <Link href="/" className="transition hover:text-emerald-700">
              Home
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <li>
            <Link
              href="/businesses"
              className="transition hover:text-emerald-700"
            >
              Business Directory
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <li>
            <Link
              href={`/cities/${business.city.slug}`}
              className="transition hover:text-emerald-700"
            >
              {business.city.name}
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <li>
            <Link
              href={`/businesses?city_id=${business.city.id}&category_id=${business.category.id}`}
              className="transition hover:text-emerald-700"
            >
              {business.category.name}
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <li aria-current="page" className="font-medium text-slate-700">
            {business.name}
          </li>
        </ol>
      </nav>

      {business.lineage.length > 1 ? (
        <nav
          aria-label="Brand hierarchy"
          className="mt-4 flex flex-wrap items-center gap-1.5 text-sm text-slate-500"
        >
          {business.lineage.map((item, index) => {
            const last = index === business.lineage.length - 1;
            return (
              <span key={item.id} className="inline-flex items-center gap-1.5">
                {last ? (
                  <span className="font-medium text-slate-700">{item.name}</span>
                ) : (
                  <Link
                    href={`/businesses/${item.slug}`}
                    className="hover:text-emerald-700"
                  >
                    {item.name}
                  </Link>
                )}
                {!last ? <ChevronRight className="h-3.5 w-3.5" /> : null}
              </span>
            );
          })}
        </nav>
      ) : null}

      <div className="mt-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <BusinessLogo
            name={business.name}
            seed={business.id}
            logoUrl={business.logo_url}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {business.is_featured ? (
                <Badge tone="amber">Featured listing</Badge>
              ) : null}
              <Badge tone="emerald">{business.category.name}</Badge>
              {business.extra_categories.map((category) => (
                <Link
                  key={category.id}
                  href={`/businesses?city_id=${business.city.id}&category_id=${category.id}`}
                  className="transition hover:opacity-80"
                >
                  <Badge>{category.name}</Badge>
                </Link>
              ))}
              <Badge>
                <MapPin className="h-3 w-3" />
                {business.city.name}
              </Badge>
              {business.is_claimed ? (
                <Badge tone="sky">
                  <CheckCircle2 className="h-3 w-3" />
                  Claimed
                </Badge>
              ) : (
                <Badge>Unclaimed</Badge>
              )}
              {role ? <Badge tone="violet">{roleLabel(role)}</Badge> : null}
              {business.verification_status === "verified" ? (
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" />
                  Verified
                </Badge>
              ) : business.verification_status === "pending" ? (
                <Badge tone="amber">Verification pending</Badge>
              ) : null}
              {canManage ? <Badge tone="violet">You can manage this</Badge> : null}
            </div>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              {business.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
              <Stars
                rating={business.average_rating}
                count={business.review_count}
              />
              {business.address ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-500">
                  <MapPin className="h-4 w-4" />
                  {formatBusinessAddress(business)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2">
            <a
              href={mapsDirectionsUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary", "sm")}
            >
              <MapPin className="h-4 w-4" />
              Directions
            </a>
            {canManage || canManagePhotos || canManageTeam ? (
              <ActionMenu label="Manage">
                {canManage ? (
                  <MenuLink
                    href={`/dashboard/listings/${business.id}/edit`}
                    icon={<Pencil className="h-4 w-4" />}
                  >
                    Edit listing
                  </MenuLink>
                ) : null}
                {business.status === "approved" ? (
                  <MenuLink
                    href="#reviews"
                    icon={<MessageSquare className="h-4 w-4" />}
                  >
                    Read reviews
                  </MenuLink>
                ) : null}
                {canManagePhotos ? (
                  <MenuLink
                    href={`/dashboard/listings/${business.id}/photos`}
                    icon={<ImageIcon className="h-4 w-4" />}
                  >
                    Manage photos
                  </MenuLink>
                ) : null}
                {canManageTeam ? (
                  <MenuLink
                    href={`/dashboard/listings/${business.id}/team`}
                    icon={<Users className="h-4 w-4" />}
                  >
                    Manage team
                  </MenuLink>
                ) : null}
              </ActionMenu>
            ) : null}
            {canManage ? (
              <ActionMenu label="Subscription">
                <MenuLink
                  href={`/dashboard/listings/${business.id}/articles`}
                  icon={<Newspaper className="h-4 w-4" />}
                >
                  Manage updates
                </MenuLink>
                <MenuLink
                  href={`/dashboard/listings/${business.id}/featured`}
                  icon={<Sparkles className="h-4 w-4" />}
                >
                  Featured listing
                </MenuLink>
              </ActionMenu>
            ) : business.status === "approved" ? (
              <a
                href="#reviews"
                className={buttonClass("secondary", "sm")}
              >
                Read reviews
              </a>
            ) : null}
          </div>
        </div>

        {business.status !== "approved" ? (
          <div className="mt-5">
            <Alert tone={business.status === "rejected" ? "error" : "warning"}>
              This listing is <strong>{business.status}</strong> and only visible
              to its owner and admins.
              {business.rejection_reason
                ? ` Admin note: ${business.rejection_reason}`
                : ""}
            </Alert>
          </div>
        ) : null}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <BusinessPhotoGallery photos={business.photos} name={business.name} />

          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">About</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">
              {business.description || "This business has not added a description yet."}
            </p>
          </section>

          <section
            aria-labelledby="business-location-heading"
            className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 p-6 pb-4">
              <div>
                <h2
                  id="business-location-heading"
                  className="text-lg font-semibold text-slate-900"
                >
                  Location
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {formatBusinessAddress(business)}
                </p>
                {!business.address ? (
                  <p className="mt-1 text-xs text-slate-500">
                    The map marker is approximate until a full address is added.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={mapsDirectionsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass("primary", "sm")}
                >
                  <MapPin className="h-4 w-4" />
                  Directions
                </a>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass("secondary", "sm")}
                >
                  <Globe className="h-4 w-4" />
                  Open in Google Maps
                </a>
              </div>
            </div>
            <iframe
              title={`Google Map of ${business.name}`}
              src={mapsEmbedUrl}
              loading="lazy"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
              className="block h-72 w-full border-0 sm:h-80"
            />
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Details</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Category
                </dt>
                <dd className="mt-1">
                  <Link
                    href={`/categories/${business.category.slug}`}
                    className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    {business.category.name}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Location
                </dt>
                <dd className="mt-1">
                  <Link
                    href={`/cities/${business.city.slug}`}
                    className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    {business.city.name}
                    {business.city.province ? `, ${business.city.province}` : ""}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Listed since
                </dt>
                <dd className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-600">
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                  {formatDate(business.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Last updated
                </dt>
                <dd className="mt-1 text-sm text-slate-600">
                  {formatDate(business.updated_at)}
                </dd>
              </div>
            </dl>
          </section>

          {business.branches.length > 0 ? (
            <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Network className="h-5 w-5 text-emerald-600" />
                <h2 className="text-lg font-semibold text-slate-900">
                  Branches under this brand
                </h2>
              </div>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {business.branches.map((branch) => (
                  <li key={branch.id}>
                    <Link
                      href={`/businesses/${branch.slug}`}
                      className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                    >
                      <Store className="h-4 w-4 text-slate-400" />
                      {branch.name}
                      <ChevronRight className="ml-auto h-4 w-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {business.hours || business.promo_headline || business.promo_details ? (
            <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Hours and local offers
              </h2>
              {business.hours ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                  <Clock3 className="h-4 w-4 text-slate-400" />
                  {business.hours}
                </p>
              ) : null}
              {business.promo_headline ? (
                <div className="mt-4 rounded-xl bg-emerald-50 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                    <Tag className="h-4 w-4" />
                    {business.promo_headline}
                  </p>
                  {business.promo_details ? (
                    <p className="mt-2 whitespace-pre-line text-sm text-emerald-700">
                      {business.promo_details}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {business.status === "approved" ? (
            <BusinessArticles business={business} />
          ) : null}

          {business.status === "approved" ? (
            <ReviewSection business={business} />
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Explore</h2>
            <div className="mt-3 space-y-2.5">
              <Link
                href={`/categories/${business.category.slug}`}
                className="flex items-center gap-2.5 text-sm text-slate-600 hover:text-emerald-700"
              >
                <Store className="h-4 w-4 text-slate-400" />
                More in {business.category.name}
              </Link>
              <Link
                href={`/cities/${business.city.slug}`}
                className="flex items-center gap-2.5 text-sm text-slate-600 hover:text-emerald-700"
              >
                <MapPin className="h-4 w-4 text-slate-400" />
                Explore {business.city.name}
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">Contact</h2>
            <div className="mt-3 space-y-3 text-sm">
              {business.phone ? (
                <a
                  href={`tel:${business.phone}`}
                  className="flex items-center gap-2.5 text-slate-600 hover:text-emerald-700"
                >
                  <Phone className="h-4 w-4 text-slate-400" />
                  {business.phone}
                </a>
              ) : null}
              {business.email ? (
                <a
                  href={`mailto:${business.email}`}
                  className="flex items-center gap-2.5 break-all text-slate-600 hover:text-emerald-700"
                >
                  <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                  {business.email}
                </a>
              ) : null}
              {business.website ? (
                <a
                  href={websiteHref(business.website)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 break-all text-slate-600 hover:text-emerald-700"
                >
                  <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                  {business.website}
                </a>
              ) : null}
              {!business.phone && !business.email && !business.website ? (
                <p className="text-sm text-slate-500">
                  No contact details have been added yet.
                </p>
              ) : null}
            </div>
          </div>

          {business.status === "approved" ? (
            <BusinessContactForm business={business} />
          ) : null}

          {business.status === "approved" ? (
            <ClaimBox business={business} />
          ) : null}

          {role ? (
            <BusinessVerificationBox
              business={business}
              onSubmitted={(status: BusinessVerificationStatus) =>
                setBusiness((previous) =>
                  previous
                    ? { ...previous, verification_status: status }
                    : previous,
                )
              }
            />
          ) : null}

          <AdSlot
            slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_BUSINESS_DETAIL}
            kind="sidebar"
            format="rectangle"
            minHeight={250}
          />

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Listing status
              </h2>
            </div>
            {business.owner ? (
              <div className="mt-3 flex items-center gap-3">
                <Avatar
                  name={business.owner.full_name}
                  seed={business.owner.id}
                  size="sm"
                />
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {business.owner.full_name}
                  </p>
                  <p className="text-xs text-slate-500">Verified owner</p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                This listing is not claimed by an owner yet.
              </p>
            )}
          </div>
        </aside>
      </div>

      {relatedBusinesses.length > 0 ? (
        <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
                More places to explore
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                Related listings
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                More {business.category.name} businesses people also browse.
              </p>
            </div>
            <Link
              href={`/businesses?category_id=${business.category.id}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:text-emerald-800"
            >
              More in {business.category.name}
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {relatedBusinesses.map((item) => (
              <BusinessCard key={item.id} business={item} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
