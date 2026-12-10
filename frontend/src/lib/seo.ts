import type { Metadata } from "next";
import { API_URL } from "@/lib/api";

export const SITE_NAME = "Philippines Cities";
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://philippinescities.com"
).replace(/\/$/, "");
export const SITE_DESCRIPTION =
  "Discover local businesses, city guides, travel ideas, and community stories across the Philippines.";

type BusinessDirectoryTitleInput = {
  city?: string | null;
  province?: string | null;
  category?: string | null;
};

export function businessDirectoryTitle({
  city,
  province,
  category,
}: BusinessDirectoryTitleInput): string {
  const location = [city, province].filter(Boolean).join(" ");

  if (category && location) {
    return `${category} in ${location} Business Directory - ${SITE_NAME}`;
  }
  if (category) {
    return `${category} Business Directory - ${SITE_NAME}`;
  }
  if (location) {
    return `${location} Business Directory - ${SITE_NAME}`;
  }
  return `Business Directory - ${SITE_NAME}`;
}

type PageSeo = {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  type?: "website" | "article";
  publishedTime?: string | null;
  modifiedTime?: string | null;
  section?: string;
  tags?: string[];
  keywords?: string[];
  index?: boolean;
  follow?: boolean;
  absoluteTitle?: boolean;
};

export function absoluteUrl(path: string): string {
  return new URL(path, `${SITE_URL}/`).toString();
}

function imageUrl(image: string): string {
  return image.startsWith("http://") || image.startsWith("https://")
    ? image
    : absoluteUrl(image);
}

export function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function excerpt(value: string | null | undefined, limit = 160): string {
  const text = plainText(value ?? "");
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}

export function buildMetadata({
  title,
  description,
  path,
  image,
  type = "website",
  publishedTime,
  modifiedTime,
  section,
  tags = [],
  keywords: extraKeywords = [],
  index = true,
  follow = true,
  absoluteTitle = false,
}: PageSeo): Metadata {
  const url = absoluteUrl(path);
  const images = image ? [imageUrl(image)] : undefined;
  const keywords = [
    "Philippines",
    "Philippine cities",
    "business directory",
    "city blog",
    "local businesses",
    "travel guides",
    ...tags,
    ...extraKeywords,
  ];

  return {
    metadataBase: new URL(SITE_URL),
    title: absoluteTitle ? { absolute: title } : title,
    description,
    applicationName: SITE_NAME,
    referrer: "origin-when-cross-origin",
    keywords,
    authors: [{ name: SITE_NAME, url: SITE_URL }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    alternates: { canonical: path },
    openGraph: {
      type,
      url,
      siteName: SITE_NAME,
      title,
      description,
      locale: "en_PH",
      images,
      publishedTime: publishedTime ?? undefined,
      modifiedTime: modifiedTime ?? undefined,
      section,
      tags,
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title,
      description,
      images,
    },
    robots: {
      index,
      follow,
      nocache: !index,
      googleBot: {
        index,
        follow,
        noimageindex: !index,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    other: {
      "ai-crawlers": `${index ? "index" : "noindex"}, ${follow ? "follow" : "nofollow"}`,
    },
  };
}

export function privateMetadata(title: string, path: string): Metadata {
  return {
    ...buildMetadata({
      title,
      description: title,
      path,
      index: false,
      follow: false,
    }),
    referrer: "no-referrer",
  };
}

export async function fetchSeoData<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
