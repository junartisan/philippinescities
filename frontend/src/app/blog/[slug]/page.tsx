import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { BlogCategory, CityPost } from "@/lib/types";
import BlogPostClient from "./blog-post-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function CityPostDetailPage({ params }: Props) {
  const { slug } = await params;
  const [post, categories] = await Promise.all([
    fetchSeoData<CityPost>(`/api/city-posts/${encodeURIComponent(slug)}`),
    fetchSeoData<BlogCategory[]>("/api/blog-categories"),
  ]);

  if (!post) notFound();

  return (
    <BlogPostClient initialPost={post} initialCategories={categories ?? []} />
  );
}
