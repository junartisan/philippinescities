import { StructuredData } from "@/components/structured-data";
import { absoluteUrl } from "@/lib/seo";
import { fetchSeoData } from "@/lib/server-data";
import type { City } from "@/lib/types";
import CitiesClient from "./cities-client";

export default async function CitiesPage() {
  const cities = (await fetchSeoData<City[]>("/api/cities")) ?? [];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Cities in the Philippines",
    itemListElement: cities.map((city, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: [city.name, city.province].filter(Boolean).join(", "),
      url: absoluteUrl(`/cities/${city.slug}`),
    })),
  };

  return (
    <>
      {cities.length ? <StructuredData data={itemList} /> : null}
      <CitiesClient initialCities={cities} />
    </>
  );
}
