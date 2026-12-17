"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  LayoutDashboard,
  ListPlus,
  LogOut,
  PenSquare,
  ReceiptText,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { isNavLinkActive } from "@/components/nav-dropdown";
import { Avatar } from "@/components/ui";
import { api } from "@/lib/api";
import { hasRole } from "@/lib/roles";
import type { AccountBilling, User } from "@/lib/types";
import { cn } from "@/lib/utils";

type MenuLink = {
  href: string;
  label: string;
  icon: typeof UserRound;
};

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

export function AccountMenu({
  user,
  canAccessAdmin,
  consoleTitle,
  onLogout,
}: {
  user: User;
  canAccessAdmin: boolean;
  consoleTitle: string;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const [showBilling, setShowBilling] = useState(false);

  useEffect(() => {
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
  }, [user.id]);

  const links: MenuLink[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/services/account", label: "Services", icon: UserRound },
    ...(showBilling
      ? [{ href: "/dashboard/billing", label: "Billing & payments", icon: ReceiptText }]
      : []),
    ...(hasRole(user, "editor")
      ? [{ href: "/dashboard/blog-profile", label: "Writer profile", icon: PenSquare }]
      : []),
    ...(canAccessAdmin
      ? [{ href: "/admin", label: consoleTitle, icon: ShieldCheck }]
      : []),
    { href: "/dashboard/listings/new", label: "List business", icon: ListPlus },
  ];

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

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

  function close() {
    if (ref.current) ref.current.open = false;
  }

  return (
    <details ref={ref} className="group relative">
      <summary
        className="flex cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-stone-100 [&::-webkit-details-marker]:hidden"
        aria-label="Account menu"
      >
        <Avatar name={user.full_name} seed={user.id} size="sm" />
        <span className="max-w-[120px] truncate text-sm font-medium text-slate-700">
          {user.full_name}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-stone-200 bg-white p-1 shadow-lg">
        <div className="border-b border-stone-100 px-3 py-2.5">
          <p className="truncate text-sm font-semibold text-slate-900">
            {user.full_name}
          </p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
        </div>
        <div className="py-1">
          {links.map((link) => {
            const Icon = link.icon;
            const active = isNavLinkActive(pathname, link);
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={close}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-600 hover:bg-stone-100 hover:text-slate-900",
                )}
              >
                <Icon className="h-4 w-4" />
                {link.label}
              </Link>
            );
          })}
        </div>
        <div className="border-t border-stone-100 pt-1">
          <button
            type="button"
            onClick={() => {
              close();
              onLogout();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>
        </div>
      </div>
    </details>
  );
}
