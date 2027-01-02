import { cacheLife, cacheTag } from "next/cache";
import { INTERNAL_API_URL } from "@/lib/api";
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

export async function getPublicSiteSettings(): Promise<SiteSettings> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag("site-settings");

  try {
    const response = await fetch(`${INTERNAL_API_URL}/api/settings/public`, {
      cache: "no-store",
    });
    if (!response.ok) return empty;
    return (await response.json()) as SiteSettings;
  } catch {
    return empty;
  }
}
