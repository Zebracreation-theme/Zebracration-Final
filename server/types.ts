export type CollectionKind =
  | 'department'
  | 'product_type'
  | 'style'
  | 'audience'
  | 'season'
  | 'campaign'
  | 'occasion';

export type AvailabilityStatus =
  | 'verified_available'
  | 'alternative_available'
  | 'unavailable'
  | 'awaiting_verification';

export interface CategoryFaq {
  question: string;
  answer: string;
}

export interface DbCategory {
  id: string;
  slug: string;
  name: string;
  eyebrow: string;
  description: string;
  image_url: string | null;
  image_alt: string;
  seo_title: string;
  meta_description: string;
  status: 'draft' | 'published';
  sort_order: number;
  kind?: CollectionKind;
  parent_id?: string | null;
  h1_heading?: string;
  long_seo_description?: string;
  featured_product_ids?: string[];
  related_collections?: string[];
  related_departments?: string[];
  faqs?: CategoryFaq[];
  indexable?: boolean;
  is_featured?: boolean;
  schedule_start?: string | null;
  schedule_end?: string | null;
  region?: string;
  season_months?: number[];
  campaign_type?: 'evergreen_season' | 'temporary_campaign';
  filter_tags?: string[];
  created_at: string;
  updated_at: string;
}

export interface DbProduct {
  id: string;
  slug: string;
  title: string;
  sku: string;
  category_id: string;
  collections: string[];
  subject: string;
  short_description: string;
  description: string;
  regular_price: number;
  sale_price: number | null;
  badge: string | null;
  fabric: string;
  fit_notes: string;
  colors: string[];
  sizes: string[];
  status: 'draft' | 'published';
  seo_title: string;
  meta_description: string;
  image_alt: string;
  department?: string;
  pod_provider?: string;
  product_type?: string;
  print_method?: string;
  design_status?: 'ready' | 'in_design' | 'planned' | 'hold';
  availability_status?: AvailabilityStatus;
  target_audience?: string[];
  niche_tags?: string[];
  aesthetic_tags?: string[];
  season_tags?: string[];
  campaign_tags?: string[];
  occasion_tags?: string[];
  sleeve_length?: string;
  dress_length?: string;
  silhouette?: string;
  fit_style?: string;
  neckline?: string;
  skirt_style?: string;
  pattern_theme?: string;
  care_info?: string;
  bts_sku_code?: string;
  launch_priority?: 'P1' | 'P2' | 'P3';
  demand_priority?: 'High' | 'Medium-High' | 'Medium' | 'Low';
  design_theme?: string;
  is_demo?: boolean;
  data_source?: 'seed' | 'admin' | 'provider' | 'database';
  published_at?: string;
  created_at: string;
  updated_at: string;
}

export interface DbProductImage {
  id: string;
  product_id: string;
  url: string;
  alt_text: string;
  is_primary: boolean;
  sort_order: number;
}

export interface DbProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  regular_price: number;
  sale_price: number | null;
  is_active: boolean;
}

export interface DbInventory {
  id: string;
  variant_id: string;
  quantity_available: number;
  low_stock_threshold: number;
  updated_at: string;
}

export interface DbDiscountRule {
  id: string;
  name: string;
  scope: 'product' | 'category';
  target_id: string;
  discount_type: 'percentage' | 'fixed';
  value: number;
  starts_at: string | null;
  expires_at: string | null;
  is_enabled: boolean;
  combinable: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbOrder {
  id: string;
  order_number: string;
  customer_id: string | null;
  user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_zip: string;
  shipping_country: 'US';
  subtotal: number;
  discount_total: number;
  shipping_amount: number;
  tax_amount: number;
  total_amount: number;
  currency: 'USD';
  payment_method: 'paypal' | 'stripe' | 'payoneer';
  payment_status: 'pending' | 'authorized' | 'paid' | 'failed' | 'refunded';
  order_status: 'Pending' | 'Paid' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled' | 'Refunded';
  payment_reference_id: string | null;
  tracking_number: string | null;
  tracking_carrier?: string | null;
  tracking_status?: string | null;
  tracking_status_detail?: string | null;
  tracking_events?: Array<{
    id: string;
    status: string;
    statusLabel: string;
    rawStatus: string;
    description: string;
    location: string | null;
    timestamp: string;
  }> | null;
  tracking_estimated_delivery?: string | null;
  tracking_last_synced_at?: string | null;
  tracking_source?: string | null;
  tracking_provider_id?: string | null;
  tracking_last_error?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface DbOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_title: string;
  product_image: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  line_total: number;
}

export interface DbCustomer {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  created_at: string;
  updated_at: string;
}

export interface DbPaymentTransaction {
  id: string;
  order_id: string;
  provider: 'paypal' | 'stripe' | 'payoneer';
  provider_order_id: string | null;
  provider_transaction_id: string | null;
  idempotency_key: string;
  event_type: string;
  amount: number;
  currency: 'USD';
  status: string;
  raw_payload: Record<string, unknown>;
  created_at: string;
}

export interface DbAdmin {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  is_active: boolean;
  created_at: string;
}

export interface RegionalSeasonCalendar {
  region: string;
  label: string;
  seasons: {
    spring: number[];
    summer: number[];
    fall: number[];
    winter: number[];
  };
  defaultCampaigns: string[];
}

export interface DbBtsMatrixItem {
  code: string;
  product_type: string;
  title: string;
  theme: string;
  target_audience: string[];
  provider: string;
  print_method: string;
  design_status: 'ready' | 'in_design' | 'planned' | 'hold';
  availability_status: AvailabilityStatus;
  launch_priority: 'P1' | 'P2' | 'P3';
  mapped_product_slug: string | null;
  notes: string;
}

export interface DbHomeContent {
  hero_eyebrow: string;
  hero_title: string;
  hero_subtitle: string;
  hero_primary_cta: string;
  hero_primary_route: string;
  hero_secondary_cta: string;
  hero_secondary_route: string;
  hero_note: string;
  brand_intro_eyebrow: string;
  brand_intro_title: string;
  brand_intro_text: string;
  pod_info_eyebrow: string;
  pod_info_title: string;
  pod_info_text: string;
  bts_feature_eyebrow: string;
  bts_feature_title: string;
  bts_feature_text: string;
  bts_feature_cta: string;
  show_seasonal_section: boolean;
  show_bts_section: boolean;
  show_new_arrivals: boolean;
  show_aesthetics_section: boolean;
  show_occasion_section: boolean;
  updated_at: string;
}

export interface DbStoreSettings {
  id: string;
  store_name: string;
  currency: 'USD';
  country_only: 'US';
  flat_shipping_rate: number;
  free_shipping_threshold: number;
  default_tax_rate: number;
  state_tax_rates: Record<string, number>;
  low_stock_threshold: number;
  enforce_us_geo_restriction: boolean;
  support_email: string;
  active_season_region?: string;
  regional_calendars?: RegionalSeasonCalendar[];
  updated_at: string;
}

export interface DbNewsletterSubscriber {
  id: string;
  email: string;
  created_at: string;
}

export interface DbContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  created_at: string;
}

export interface DbProductReview {
  id: string;
  product_id: string;
  reviewer_name: string;
  educator_role: string;
  rating: number;
  fit_feedback: 'runs_small' | 'true_to_size' | 'runs_large' | null;
  title: string;
  comment: string;
  photo_urls?: string[];
  verified_purchase: boolean;
  created_at: string;
}

export interface DbCustomerAddress {
  id: string;
  user_id: string;
  label: string;
  full_name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbPromoCode {
  id: string;
  code: string;
  description: string;
  discount_type: 'percentage' | 'fixed';
  value: number;
  min_order_amount: number;
  max_uses: number | null;
  uses_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface LocalStoreState {
  admins: DbAdmin[];
  categories: DbCategory[];
  products: DbProduct[];
  product_images: DbProductImage[];
  product_variants: DbProductVariant[];
  inventory: DbInventory[];
  discount_rules: DbDiscountRule[];
  customers: DbCustomer[];
  orders: DbOrder[];
  order_items: DbOrderItem[];
  payment_transactions: DbPaymentTransaction[];
  store_settings: DbStoreSettings;
  newsletter_subscribers: DbNewsletterSubscriber[];
  contact_messages: DbContactMessage[];
  product_reviews: DbProductReview[];
  customer_addresses?: DbCustomerAddress[];
  promo_codes: DbPromoCode[];
  bts_matrix?: DbBtsMatrixItem[];
  home_content?: DbHomeContent;
}
