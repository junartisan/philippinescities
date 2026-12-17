"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { RequireAuth } from "@/components/guards";
import { useAuth } from "@/components/auth-provider";
import { buttonClass } from "@/components/ui";
import { api } from "@/lib/api";
import { hasRole } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { AccountBilling } from "@/lib/types";

type Tab = {
  href: string;
  label: string;
  exact?: boolean;
};

const baseTabs: Tab[] = [
  { href: "/dashboard", label: "Overview", exact: true },
  { href: "/dashboard/profile", label: "Profile & address" },
  { href: "/dashboard/listings", label: "My listings" },
];

const listingTabs: Tab[] = [
  { href: "/dashboard/listings", label: "My listings" },
  { href: "/dashboard/claims", label: "My claims" },
  { href: "/dashboard/invitations", label: "Invitations" },
];

function isActive(pathname: string, href: string, exact = false) {
  return exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

function hasBillingAccess(account: AccountBilling | null): boolean {
  if (!account) return false;
  return (
    account.has_stripe_customer ||
    account.active_article_subscriptions > 0 ||
    account.active_featured_listings > 0 ||
    account.pending_payments > 0 ||
    account.businesses.some(
      (item) =>
        item.article.is_paid ||
        item.article.manual_payment_pending ||
        item.article.subscription_status !== null ||
        item.featured.is_featured ||
        item.featured.pending_request !== null ||
        item.manual_payments.length > 0 ||
        item.featured_requests.length > 0,
    )
  );
}

export function DashboardConsoleLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [showBilling, setShowBilling] = useState(false);
  const listingsActive =
    isActive(pathname, "/dashboard/listings") ||
    listingTabs.some((tab) => isActive(pathname, tab.href));

  useEffect(() => {
    if (!user) return;
    let active = true;
    void api<AccountBilling>("/api/billing/account")
      .then((account) => {
        if (active) setShowBilling(hasBillingAccess(account));
      })
      .catch(() => {
        if (active) setShowBilling(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const tabs: Tab[] = [
    ...baseTabs,
    ...(showBilling ? [{ href: "/dashboard/billing", label: "Billing & payments" }] : []),
    ...(hasRole(user, "editor") ? [{ href: "/dashboard/blog-profile", label: "Writer profile" }] : []),
  ];

  return (
    <RequireAuth>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Business workspace
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Dashboard
            </h1>
          </div>
          <Link
            href="/dashboard/listings/new"
            className={buttonClass("primary", "sm")}
          >
            <Plus className="h-4 w-4" />
            Add listing
          </Link>
        </div>

        <nav className="mt-6 flex flex-wrap gap-1 border-b border-stone-200">
          {tabs.map((tab) => {
            const active =
              tab.href === "/dashboard/listings"
                ? listingsActive
                : isActive(pathname, tab.href, tab.exact);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "border-emerald-600 text-emerald-700"
                    : "border-transparent text-slate-500 hover:text-slate-800",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {listingsActive ? (
          <div className="mt-3 flex flex-wrap gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1">
            {listingTabs.map((tab) => {
              const active = isActive(pathname, tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-white text-emerald-700 shadow-sm ring-1 ring-stone-200"
                      : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        ) : null}

        <div className="mt-8">{children}</div>
      </div>
    </RequireAuth>
  );
}
