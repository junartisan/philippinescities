"use client";

import { createContext, useContext } from "react";
import type { SiteSettings } from "@/lib/types";

const empty: SiteSettings = {
  google_analytics_id: null,
  google_adsense_enabled: null,
  google_adsense_client: null,
  google_adsense_slot: null,
  google_adsense_header_slot: null,
  google_adsense_in_article_slot: null,
  google_adsense_sidebar_slot: null,
  google_adsense_auto_ads: null,
  site_logo_url: null,
  site_favicon_url: null,
  landing_banner_url: null,
};

const SiteSettingsContext = createContext<SiteSettings>(empty);

export function SiteSettingsProvider({
  value,
  children,
}: {
  value: SiteSettings;
  children: React.ReactNode;
}) {
  return (
    <SiteSettingsContext.Provider value={value}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
