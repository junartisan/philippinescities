type MapBusiness = {
  name: string;
  address: string | null;
  address_line2: string | null;
  barangay: string | null;
  postal_code: string | null;
  google_maps_url: string | null;
  city: {
    name: string;
    province: string | null;
  };
};

function httpUrl(value: string): string {
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isGoogleMapsHost(hostname: string): boolean {
  return (
    /(^|\.)google\.com(\.ph)?$/i.test(hostname) ||
    /(^|\.)goo\.gl$/i.test(hostname)
  );
}

function queryFromGoogleMapsUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(httpUrl(value));
    if (!isGoogleMapsHost(url.hostname)) return null;
    const explicit =
      url.searchParams.get("q") ??
      url.searchParams.get("query") ??
      url.searchParams.get("destination") ??
      url.searchParams.get("ll");
    if (explicit) return explicit;
    const coordinates = url.pathname.match(
      /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    );
    return coordinates ? `${coordinates[1]},${coordinates[2]}` : null;
  } catch {
    return null;
  }
}

export function businessMapQuery(business: MapBusiness): string {
  const address = [
    business.address,
    business.address_line2,
    business.barangay,
    business.city.name,
    business.city.province,
    business.postal_code,
    "Philippines",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    queryFromGoogleMapsUrl(business.google_maps_url) ||
    [business.name, address].filter(Boolean).join(", ")
  );
}

export function businessGoogleMapsUrl(business: MapBusiness): string {
  if (business.google_maps_url) return httpUrl(business.google_maps_url);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    businessMapQuery(business),
  )}`;
}

export function businessGoogleMapsDirectionsUrl(business: MapBusiness): string {
  if (business.google_maps_url) return httpUrl(business.google_maps_url);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    businessMapQuery(business),
  )}`;
}

export function businessGoogleMapsEmbedUrl(business: MapBusiness): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(
    businessMapQuery(business),
  )}&z=16&output=embed`;
}
