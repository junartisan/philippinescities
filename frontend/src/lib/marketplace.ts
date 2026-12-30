export type FulfillmentMode =
  | "WALK_IN"
  | "HOME_SERVICE"
  | "PICKUP_DELIVERY"
  | "ONLINE_REMOTE";

export type PricingModel = "FIXED" | "HOURLY" | "SESSION" | "QUOTE";
export type ServiceCardStatus = "DRAFT" | "ACTIVE" | "PAUSED";
export type VerificationType =
  | "GOV_ID"
  | "NBI_CLEARANCE"
  | "POLICE_CLEARANCE"
  | "BARANGAY_CLEARANCE"
  | "TESDA_NC"
  | "PRC_LICENSE"
  | "SPORTS_CERT"
  | "DUPR_VERIFIED";
export type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type BookingStatus = "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
export type NotificationType =
  | "BOOKING_REQUESTED"
  | "BOOKING_STATUS"
  | "ADMIN_MESSAGE"
  | "CLAIM_SUBMITTED"
  | "CLAIM_STATUS"
  | "REVIEW_RECEIVED"
  | "BUSINESS_MESSAGE"
  | "BUSINESS_MESSAGE_REPLY"
  | "ARTICLE_EVENT_RESPONSE";

export interface AttributeSpec {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean";
  title?: string;
  description?: string;
  enum?: Array<string | number>;
  items?: AttributeSpec;
  properties?: Record<string, AttributeSpec>;
  required?: string[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minLength?: number;
  maxLength?: number;
}

export interface ServiceCategory {
  id: number;
  parent_id: number | null;
  pillar_number: number | null;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  allowed_fulfillment_modes: FulfillmentMode[];
  attribute_schema: AttributeSpec;
  children: ServiceCategory[];
}

export interface MarketplaceLocation {
  psgc_code: string;
  name: string;
  province: string | null;
  region: string | null;
  city_class: string | null;
  slug: string;
  lat: number | null;
  lng: number | null;
}

export interface ProviderSummary {
  id: number;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
  primary_psgc_code: string | null;
  primary_city: string | null;
  province: string | null;
  is_provider_active: boolean;
  verified_badges: string[];
}

export interface ServiceCard {
  id: string;
  provider_id: number;
  provider: ProviderSummary;
  category_id: number;
  category_name: string;
  category_slug: string;
  pillar_number: number | null;
  title: string;
  slug: string;
  bio: string | null;
  fulfillment_modes: FulfillmentMode[];
  covered_psgc_codes: string[];
  covered_barangays: string[];
  pricing_model: PricingModel;
  base_price_php: string | null;
  price_notes: string | null;
  availability_schedule: Record<string, unknown>;
  is_available_today: boolean;
  dynamic_attributes: Record<string, unknown>;
  status: ServiceCardStatus;
  created_at: string;
  updated_at: string;
}

export interface ReviewSummary {
  review_count: number;
  punctuality: number | null;
  skill: number | null;
  communication: number | null;
  value: number | null;
  overall: number | null;
}

export interface ServiceSearchResponse {
  city: MarketplaceLocation;
  category: ServiceCategory;
  local_providers: ServiceCard[];
  fallback_providers: ServiceCard[];
  fallback_reason: string | null;
  fulfillment_filter: FulfillmentMode | null;
}

export interface StructuredReview {
  id: string;
  booking_id: string;
  punctuality_score: number;
  skill_score: number;
  communication_score: number;
  value_score: number;
  comment: string | null;
  media_urls: string[];
  created_at: string;
}

export interface Booking {
  id: string;
  seeker_id: number;
  seeker_name: string;
  provider_id: number;
  provider_name: string;
  service_card_id: string;
  service_title: string;
  category_name: string;
  fulfillment_mode: FulfillmentMode;
  scheduled_at: string;
  location_details: Record<string, unknown>;
  agreed_price_php: string | null;
  status: BookingStatus;
  created_at: string;
  updated_at: string;
  review: StructuredReview | null;
  can_review: boolean;
}

export interface Verification {
  id: string;
  user_id: number;
  type: VerificationType;
  credential_number: string | null;
  document_url: string | null;
  status: VerificationStatus;
  admin_notes: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface AdminServiceVerification extends Verification {
  user_name: string;
  user_email: string;
}

export interface ServiceNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  related_booking_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ServiceMarketplaceStats {
  pending_verifications: number;
  verified_verifications: number;
  total_cards: number;
  active_cards: number;
  paused_cards: number;
  draft_cards: number;
  requested_bookings: number;
  confirmed_bookings: number;
  completed_bookings: number;
  cancelled_bookings: number;
}

export interface ServiceProfile {
  user_id: number;
  display_name: string | null;
  phone: string | null;
  phone_e164: string | null;
  additional_phones: string[];
  primary_psgc_code: string | null;
  primary_city: string | null;
  province: string | null;
  region: string | null;
  address: string | null;
  address_line2: string | null;
  barangay: string | null;
  postal_code: string | null;
  google_maps_url: string | null;
  landmark_note: string | null;
  is_provider_active: boolean;
  has_password?: boolean;
  saved_addresses: Array<Record<string, unknown>>;
  household_tags: string[];
  category_preferences: Record<string, unknown>;
}

export interface UnifiedProfile {
  user: ServiceProfile;
  verifications: Verification[];
  service_cards: ServiceCard[];
  bookings_as_seeker: Booking[];
  bookings_as_provider: Booking[];
  review_summary: ReviewSummary;
  response_time_minutes: number | null;
}

export interface ProviderProfile {
  user_id: number;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
  primary_psgc_code: string | null;
  primary_city: string | null;
  province: string | null;
  barangay: string | null;
  landmark_note: string | null;
  is_provider_active: boolean;
  verifications: Verification[];
  service_cards: ServiceCard[];
  review_summary: ReviewSummary;
  response_time_minutes: number | null;
}

export const fulfillmentLabels: Record<FulfillmentMode, string> = {
  WALK_IN: "Walk-in",
  HOME_SERVICE: "Home service",
  PICKUP_DELIVERY: "Pickup & delivery",
  ONLINE_REMOTE: "Online / remote",
};

export const pricingLabels: Record<PricingModel, string> = {
  FIXED: "Fixed price",
  HOURLY: "Per hour",
  SESSION: "Per session",
  QUOTE: "Custom quote",
};

export const verificationLabels: Record<VerificationType, string> = {
  GOV_ID: "Government ID",
  NBI_CLEARANCE: "NBI clearance",
  POLICE_CLEARANCE: "Police clearance",
  BARANGAY_CLEARANCE: "Barangay clearance",
  TESDA_NC: "TESDA NC",
  PRC_LICENSE: "PRC license",
  SPORTS_CERT: "Sports certification",
  DUPR_VERIFIED: "DUPR verified",
};

export const bookingStatusLabels: Record<BookingStatus, string> = {
  REQUESTED: "Requested",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const notificationTypeLabels: Record<NotificationType, string> = {
  BOOKING_REQUESTED: "Booking request",
  BOOKING_STATUS: "Booking update",
  ADMIN_MESSAGE: "Admin message",
  CLAIM_SUBMITTED: "Claim submitted",
  CLAIM_STATUS: "Claim update",
  REVIEW_RECEIVED: "New review",
  BUSINESS_MESSAGE: "Business message",
  BUSINESS_MESSAGE_REPLY: "Message reply",
  ARTICLE_EVENT_RESPONSE: "Event response",
};

export function formatPrice(card: Pick<ServiceCard, "base_price_php" | "pricing_model">): string {
  if (!card.base_price_php) return pricingLabels[card.pricing_model];
  const amount = Number(card.base_price_php);
  if (!Number.isFinite(amount)) return pricingLabels[card.pricing_model];
  const label = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(amount);
  return `${label} · ${pricingLabels[card.pricing_model].toLowerCase()}`;
}

export function flattenCategories(categories: ServiceCategory[]): ServiceCategory[] {
  const output: ServiceCategory[] = [];
  const walk = (items: ServiceCategory[]) => {
    for (const item of items) {
      if (item.children.length === 0) output.push(item);
      else walk(item.children);
    }
  };
  walk(categories);
  return output;
}

export function profileName(provider: {
  display_name: string | null;
  full_name: string;
}): string {
  return provider.display_name || provider.full_name;
}
