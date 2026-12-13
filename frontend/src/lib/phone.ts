export const PH_MOBILE_ERROR =
  "Enter a valid 12-digit Philippine mobile number including country code (e.g. +63 917 123 4567)";

export const MAX_ADDITIONAL_MOBILE_NUMBERS = 5;

export function normalizePhilippineMobile(value: string | null | undefined): string | null {
  const input = (value ?? "").trim();
  if (!input) return null;
  if (!/^[+()0-9\s.-]+$/.test(input)) return null;
  const digits = input.replace(/\D/g, "");
  let local: string;
  if (digits.length === 12 && digits.startsWith("63")) {
    local = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    local = digits.slice(1);
  } else if (digits.length === 10) {
    local = digits;
  } else {
    return null;
  }
  if (!/^9\d{9}$/.test(local)) return null;
  return `+63${local}`;
}

export function localMobileDigits(value: string | null | undefined): string {
  const canonical = normalizePhilippineMobile(value);
  return canonical ? canonical.slice(3) : "";
}

export function mobileInputDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("63")) {
    return digits.slice(2, 12);
  }
  if (digits.length > 10 && digits.startsWith("0")) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

export function buildMobilePayload(
  primary: string,
  additional: string[],
): { primary: string; additional: string[]; error?: string } {
  const primaryCanonical = normalizePhilippineMobile(primary);
  if (!primaryCanonical) {
    return { primary: "", additional: [], error: "Mobile number is required." };
  }
  if (additional.length > MAX_ADDITIONAL_MOBILE_NUMBERS) {
    return {
      primary: "",
      additional: [],
      error: `Add up to ${MAX_ADDITIONAL_MOBILE_NUMBERS} additional mobile numbers.`,
    };
  }
  const normalizedAdditional: string[] = [];
  for (const value of additional) {
    if (!value.trim()) continue;
    const canonical = normalizePhilippineMobile(value);
    if (!canonical) {
      return { primary: "", additional: [], error: PH_MOBILE_ERROR };
    }
    if (canonical === primaryCanonical) {
      return {
        primary: "",
        additional: [],
        error: "Additional mobile numbers must be different from your primary number.",
      };
    }
    if (normalizedAdditional.includes(canonical)) {
      return {
        primary: "",
        additional: [],
        error: "Additional mobile numbers must be unique.",
      };
    }
    normalizedAdditional.push(canonical);
  }
  return {
    primary: primaryCanonical,
    additional: normalizedAdditional,
  };
}
