import type { MetadataRoute } from "next";
import { INTERNAL_API_URL } from "@/lib/api";
import { SITE_URL } from "@/lib/seo";
import type { Article, BlogCategory, Business, Category, City, CityPost } from "@/lib/types";

type Paginated<T> = {
  items?: T[];
  pages?: number;
};

type ListResponse<T> = T[] | Paginated<T>;

async function fetchList<T>(url: string): Promise<ListResponse<T> | null> {
  try {
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    return (await res.json()) as ListResponse<T>;
  } catch {
    return null;
  }
}

async function fetchAll<T>(path: string, pageSize?: number): Promise<T[]> {
  const separator = path.includes("?") ? "&" : "?";
  const items: T[] = [];
  let page = 1;
  let pages = 1;

  do {
    const query = pageSize ? `${separator}page=${page}&page_size=${pageSize}` : "";
    const data = await fetchList<T>(`${INTERNAL_API_URL}${path}${query}`);
    if (Array.isArray(data)) return data;
    if (!data) break;
    if (Array.isArray(data.items)) items.push(...data.items);
    pages = typeof data.pages === "number" && data.pages > 0 ? data.pages : 1;
    page += 1;
  } while (pageSize && page <= pages);

  return items;
}

function entry(path: string, lastModified?: string | Date | null, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] = "weekly", priority = 0.7): MetadataRoute.Sitemap[number] {
  return {
    url: `${SITE_URL}${path}`,
    lastModified: lastModified || undefined,
    changeFrequency,
    priority,
  };
}

function countBy<T>(items: T[], getKey: (item: T) => number | null | undefined): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of items) {
    const key = getKey(item);
    if (key === null || key === undefined) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cities, categories, blogCategories, businesses, posts, articles] = await Promise.all([
    fetchAll<City>("/api/cities"),
    fetchAll<Category>("/api/categories"),
    fetchAll<BlogCategory>("/api/blog-categories"),
    fetchAll<Business>("/api/businesses", 100),
    fetchAll<CityPost>("/api/city-posts", 100),
    fetchAll<Article>("/api/articles", 50),
  ]);

  const businessCityCounts = countBy(businesses, (business) => business.city?.id);
  const postCityCounts = countBy(posts, (post) => post.city?.id);
  const postCategoryCounts = countBy(posts, (post) => post.blog_category?.id);
  const hasCityContent = (city: City) =>
    (businessCityCounts.get(city.id) ?? 0) > 0 || (postCityCounts.get(city.id) ?? 0) > 0;

  const staticEntries: MetadataRoute.Sitemap = [
    entry("/", undefined, "daily", 1),
    entry("/businesses", undefined, "daily", 0.9),
    entry("/services", undefined, "weekly", 0.9),
    entry("/cities", undefined, "weekly", 0.8),
    entry("/categories", undefined, "weekly", 0.8),
    entry("/blog", undefined, "daily", 0.9),
    entry("/articles", undefined, "daily", 0.8),
    entry("/privacy-policy", undefined, "yearly", 0.3),
    entry("/terms-of-service", undefined, "yearly", 0.3),
  ];

  return [
    ...staticEntries,
    ...cities.filter(hasCityContent).map((c) => entry(`/cities/${c.slug}`, c.updated_at, "weekly", 0.7)),
    ...categories
      .filter((category) => category.business_count > 0)
      .map((category) => entry(`/categories/${category.slug}`, category.updated_at, "weekly", 0.7)),
    ...blogCategories
      .filter((category) => (postCategoryCounts.get(category.id) ?? 0) > 0)
      .map((category) => entry(`/blog/categories/${category.slug}`, category.updated_at, "weekly", 0.6)),
    ...businesses
      .filter((business) => business.status === "approved")
      .map((business) => entry(`/businesses/${business.slug}`, business.updated_at, "weekly", 0.8)),
    ...posts
      .filter((post) => post.is_published)
      .map((post) => entry(`/blog/${post.slug}`, post.updated_at || post.published_at, "weekly", 0.8)),
    ...articles
      .filter((article) => article.is_published)
      .map((article) => entry(`/articles/${article.slug}`, article.updated_at || article.published_at, "weekly", 0.7)),
  ];
}
