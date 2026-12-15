import { notFound, permanentRedirect } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { BlogCategory, CityPostList } from "@/lib/types";
import BlogCategoryClient from "./blog-category-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function BlogCategoryDetailPage({ params }: Props) {
  const { slug } = await params;
  const category = await fetchSeoData<BlogCategory>(
    `/api/blog-categories/slug/${encodeURIComponent(slug)}`,
  );

  if (!category) notFound();
  if (category.slug !== slug) permanentRedirect(`/blog/categories/${category.slug}`);

  const postList = await fetchSeoData<CityPostList>(
    `/api/city-posts?blog_category_id=${category.id}&page_size=12`,
  );

  return (
    <BlogCategoryClient
      initialCategory={category}
      initialPosts={postList?.items ?? []}
    />
  );
}
