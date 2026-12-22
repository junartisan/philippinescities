"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft, Store } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { BusinessForm } from "@/components/business-form";
import { RequireAuth } from "@/components/guards";
import { buttonClass, EmptyState, PageLoader } from "@/components/ui";
import type { Business } from "@/lib/types";

export default function AdminEditBusinessPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    let active = true;
    void api<Business>(`/api/businesses/${id}`)
      .then((data) => {
        if (!active) return;
        setBusiness(data);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <RequireAuth roles={["admin"]}>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Link
          href={business ? `/admin/businesses/${business.id}` : "/admin/businesses"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Admin
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {business ? `Edit ${business.name}` : "Edit listing"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Update listing details on behalf of the business owner.
          </p>
        </div>

        <div className="mt-8">
          {loading ? (
            <PageLoader label="Loading listing…" />
          ) : error || !business ? (
            <EmptyState
              icon={<Store className="h-5 w-5" />}
              title="Listing not available"
              description={error || "This listing could not be found."}
              action={
                <Link href="/admin/businesses" className={buttonClass("primary", "sm")}>
                  Back to listings
                </Link>
              }
            />
          ) : (
            <Suspense fallback={<PageLoader label="Loading form…" />}>
              <BusinessForm key={business.id} business={business} adminMode />
            </Suspense>
          )}
        </div>
      </div>
    </RequireAuth>
  );
}
