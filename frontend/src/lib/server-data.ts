import { INTERNAL_API_URL } from "@/lib/api";

export async function fetchSeoData<T>(path: string): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`${INTERNAL_API_URL}${path}`, {
        headers: { Accept: "application/json" },
        next: { revalidate: 300, tags: ["api-seo", `api-seo:${path}`] },
      });
      if (response.ok) return (await response.json()) as T;
    } catch {
      continue;
    }
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  return null;
}
