import { API_URL } from "@/lib/api";
import type { SiteSettings } from "@/lib/types";

const empty: SiteSettings = {
  google_analytics_id: null,
  google_adsense_client: null,
  google_adsense_slot: null,
};

export async function getPublicSiteSettings(): Promise<SiteSettings> {
  try {
    const response = await fetch(`${API_URL}/api/settings/public`, {
      next: { revalidate: 300 },
    });
    if (!response.ok) return empty;
    return (await response.json()) as SiteSettings;
  } catch {
    return empty;
  }
}
