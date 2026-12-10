"use client";

import Script from "next/script";
import { useSiteSettings } from "@/components/site-settings-provider";

const GA_ID_ENV = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();

export function AnalyticsScript({ measurementId }: { measurementId?: string | null }) {
  const settings = useSiteSettings();
  const gaId = (measurementId ?? settings.google_analytics_id ?? GA_ID_ENV)?.trim();
  if (!gaId) return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaId.replace(/'/g, "\'")}');`}
      </Script>
    </>
  );
}
