"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { API_URL } from "@/lib/api";

function shouldTrack(path: string): boolean {
  if (!path) return false;
  if (
    path.startsWith("/admin") ||
    path.startsWith("/dashboard") ||
    path.startsWith("/login") ||
    path.startsWith("/register") ||
    path.startsWith("/forgot-password") ||
    path.startsWith("/reset-password") ||
    path.startsWith("/auth")
  ) {
    return false;
  }
  return true;
}

export function VisitorTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!pathname || !shouldTrack(pathname)) return;
    const query = searchParams?.toString();
    const path = query ? `${pathname}?${query}` : pathname;
    const referrer = document.referrer || null;
    const payload = {
      path,
      referrer,
      utm_source: searchParams?.get("utm_source") ?? null,
      utm_medium: searchParams?.get("utm_medium") ?? null,
      utm_campaign: searchParams?.get("utm_campaign") ?? null,
      screen: typeof window !== "undefined" ? `${window.screen.width}x${window.screen.height}` : null,
    };
    const body = JSON.stringify(payload);
    try {
      const url = `${API_URL}/api/track/pageview`;
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon(url, blob);
      } else {
        void fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: true,
          credentials: "omit",
        });
      }
    } catch {
      // ignore tracking failures
    }
  }, [pathname, searchParams]);

  return null;
}
