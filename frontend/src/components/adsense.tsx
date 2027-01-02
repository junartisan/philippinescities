"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useSiteSettings } from "@/components/site-settings-provider";

const ADSENSE_CLIENT_ENV = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

function resolveAdsenseClient(client: string | null | undefined, settingClient: string | null) {
  return (client ?? settingClient ?? ADSENSE_CLIENT_ENV)?.trim() || "";
}

export function AdsenseScript({ client }: { client?: string | null }) {
  const settings = useSiteSettings();
  const adsenseClient = resolveAdsenseClient(client, settings.google_adsense_client);
  const enabled = settings.google_adsense_enabled !== false;
  if (!enabled || !adsenseClient) return null;

  return (
    <>
      <Script
        id="google-adsense"
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsenseClient)}`}
        strategy="afterInteractive"
        crossOrigin="anonymous"
      />
      {settings.google_adsense_auto_ads ? (
        <Script id="google-adsense-auto-ads" strategy="afterInteractive">
          {`(adsbygoogle=window.adsbygoogle||[]).push({google_ad_client:${JSON.stringify(adsenseClient)},enable_page_level_ads:true});`}
        </Script>
      ) : null}
    </>
  );
}

type SlotKind = "default" | "header" | "in_article" | "sidebar";

interface AdSlotProps {
  slot?: string;
  kind?: SlotKind;
  className?: string;
  format?: "auto" | "rectangle" | "horizontal" | "vertical" | "fluid";
  layout?: string;
  minHeight?: number;
  label?: string;
  client?: string | null;
}

function slotForKind(kind: SlotKind, settings: ReturnType<typeof useSiteSettings>) {
  if (kind === "header") return settings.google_adsense_header_slot || settings.google_adsense_slot;
  if (kind === "in_article") return settings.google_adsense_in_article_slot || settings.google_adsense_slot;
  if (kind === "sidebar") return settings.google_adsense_sidebar_slot || settings.google_adsense_slot;
  return settings.google_adsense_slot;
}

export function AdSlot({
  slot,
  kind = "default",
  className,
  format = "auto",
  layout,
  minHeight = 120,
  label = "Advertisement",
  client,
}: AdSlotProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const settings = useSiteSettings();
  const enabled = settings.google_adsense_enabled !== false;
  const adsenseClient = resolveAdsenseClient(client, settings.google_adsense_client);
  const adSlot = (slot ?? slotForKind(kind, settings) ?? undefined)?.trim();

  useEffect(() => {
    if (!enabled || !adsenseClient || !adSlot) return;
    const container = containerRef.current;
    if (!container || container.dataset.pushed === "true") return;
    try {
      window.adsbygoogle = window.adsbygoogle ?? [];
      window.adsbygoogle.push({});
      container.dataset.pushed = "true";
    } catch {
      container.dataset.pushed = "error";
    }
  }, [enabled, adsenseClient, adSlot]);

  if (!enabled || !adsenseClient || !adSlot) return null;

  return (
    <div
      ref={containerRef}
      className={cn(
        "overflow-hidden rounded-2xl border border-dashed border-stone-200 bg-white px-2 py-3",
        className,
      )}
    >
      <span className="mb-1 block text-center text-[10px] font-medium uppercase tracking-widest text-stone-400">
        {label}
      </span>
      <ins
        className="adsbygoogle block"
        style={{ display: "block", minHeight }}
        data-ad-client={adsenseClient}
        data-ad-slot={adSlot}
        data-ad-format={format}
        data-full-width-responsive="true"
        {...(layout ? { "data-ad-layout": layout } : {})}
      />
    </div>
  );
}
