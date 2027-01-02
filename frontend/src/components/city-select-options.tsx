import { cityLabel, cityOptionGroups } from "@/lib/city-tree";
import type { City } from "@/lib/types";

export function CitySelectOptions({ cities }: { cities: City[] }) {
  const { groups, flat } = cityOptionGroups(cities);
  if (flat) {
    return (
      <>
        {[...cities]
          .sort((a, b) => cityLabel(a, true).localeCompare(cityLabel(b, true)))
          .map((city) => (
            <option key={city.id} value={city.id}>
              {cityLabel(city, true)}
            </option>
          ))}
      </>
    );
  }
  return (
    <>
      {groups.map((group) =>
        group.provinces.map((provinceGroup) => (
          <optgroup
            key={`${group.region}-${provinceGroup.province}`}
            label={
              group.region === "Other regions"
                ? provinceGroup.province
                : `${group.region} — ${provinceGroup.province}`
            }
          >
            {provinceGroup.items.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name}
              </option>
            ))}
          </optgroup>
        )),
      )}
    </>
  );
}
