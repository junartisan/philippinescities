import { StructuredData } from "@/components/structured-data";
import { absoluteUrl } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import type { BusinessList, Category, City, CityMapLink } from "@/lib/types";
import HomeClient from "./home-client";

export default async function HomePage() {
  const [categories, cities, businessList, mapLinks, settings] = await Promise.all([
    fetchSeoData<Category[]>("/api/categories"),
    fetchSeoData<City[]>("/api/cities"),
    fetchSeoData<BusinessList>("/api/businesses?page=1&page_size=6"),
    fetchSeoData<CityMapLink[]>("/api/cities/map-links"),
    getPublicSiteSettings(),
  ]);

  const featured = businessList?.items ?? [];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Featured businesses in the Philippines",
    itemListElement: featured.map((business, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: business.name,
      url: absoluteUrl(`/businesses/${business.slug}`),
    })),
  };

  return (
    <>
      {featured.length ? <StructuredData data={itemList} /> : null}
      <HomeClient
        initialCategories={categories ?? []}
        initialCities={cities ?? []}
        mapLinks={mapLinks ?? []}
        initialBusinessList={
          businessList ?? { items: [], total: 0, page: 1, page_size: 6, pages: 0 }
        }
        bannerUrl={settings.landing_banner_url}
      />
    </>
  );
}
