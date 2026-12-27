import { cacheLife, cacheTag } from "next/cache";
import { INTERNAL_API_URL } from "@/lib/api";

export async function fetchSeoData<T>(path: string): Promise<T | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag("api-seo", `api-seo:${path}`);

  try {
    const response = await fetch(`${INTERNAL_API_URL}${path}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
