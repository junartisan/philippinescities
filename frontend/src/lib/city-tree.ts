import type { City } from "@/lib/types";

export type RegionGroup = {
  region: string;
  provinces: Array<{ province: string; items: City[] }>;
};

export function cityLabel(
  city: Pick<City, "name" | "province" | "region">,
  includeRegion = false,
): string {
  return [city.name, city.province, includeRegion ? city.region : null]
    .filter((part) => Boolean(part && part.trim()))
    .join(", ");
}

export function cityRegionGroups(cities: City[]): RegionGroup[] {
  const byRegion = new Map<string, Map<string, City[]>>();
  for (const city of [...cities].sort((a, b) => {
    const region = (a.region ?? "Other regions").localeCompare(b.region ?? "Other regions");
    if (region !== 0) return region;
    const province = (a.province ?? "Other locations").localeCompare(b.province ?? "Other locations");
    if (province !== 0) return province;
    return a.name.localeCompare(b.name);
  })) {
    const region = (city.region ?? "").trim() || "Other regions";
    const province = (city.province ?? "").trim() || "Other locations";
    const provinces = byRegion.get(region) ?? new Map<string, City[]>();
    const list = provinces.get(province) ?? [];
    list.push(city);
    provinces.set(province, list);
    byRegion.set(region, provinces);
  }
  return Array.from(byRegion.entries())
    .sort(([a], [b]) =>
      a === "Other regions" ? 1 : b === "Other regions" ? -1 : a.localeCompare(b),
    )
    .map(([region, provinces]) => ({
      region,
      provinces: Array.from(provinces.entries())
        .sort(([a], [b]) =>
          a === "Other locations" ? 1 : b === "Other locations" ? -1 : a.localeCompare(b),
        )
        .map(([province, items]) => ({ province, items })),
    }));
}

export function cityOptionGroups(cities: City[]) {
  const groups = cityRegionGroups(cities);
  const flat = groups.length === 1 && groups[0].region === "Other regions" &&
    groups[0].provinces.length === 1 && groups[0].provinces[0].province === "Other locations";
  return { groups, flat };
}
