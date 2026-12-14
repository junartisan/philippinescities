import { notFound } from "next/navigation";
import { fetchSeoData } from "@/lib/server-data";
import type { Article } from "@/lib/types";
import ArticleClient from "./article-client";

type Props = {
  params: Promise<{ slug: string }>;
};

export default async function ArticleDetailPage({ params }: Props) {
  const { slug } = await params;
  const article = await fetchSeoData<Article>(
    `/api/articles/${encodeURIComponent(slug)}`,
  );

  if (!article) notFound();

  return <ArticleClient initialArticle={article} />;
}
