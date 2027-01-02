export type ProductStatus = 'draft' | 'published';
export type DiscountScope = 'product' | 'category';
export type DiscountType = 'percentage' | 'fixed';
export type PaymentMethod = 'paypal' | 'stripe' | 'payoneer';
export type PaymentStatus = 'pending' | 'authorized' | 'paid' | 'failed' | 'refunded';
export type OrderStatus =
  | 'Pending'
  | 'Paid'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded';

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  size: string;
  color: string;
  regularPrice: number;
  salePrice: number | null;
  isActive: boolean;
  stock: number;
  lowStockThreshold: number;
}

export interface AppliedDiscount {
  ruleId: string;
  name: string;
  discountType: DiscountType;
  value: number;
  savingsAmount: number;
  combinable: boolean;
}

export interface DiscountRule {
  id: string;
  name: string;
  scope: DiscountScope;
  targetId: string;
  discountType: DiscountType;
  value: number;
  startsAt: string | null;
  expiresAt: string | null;
  isEnabled: boolean;
  combinable: boolean;
  createdAt: string;
}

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

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  eyebrow: string;
  description: string;
  imageUrl: string | null;
  imageAlt: string;
  seoTitle: string;
  metaDescription: string;
  status: ProductStatus;
  sortOrder: number;
  productCount?: number;
  kind?: CollectionKind;
  parentId?: string | null;
  h1Heading?: string;
  longSeoDescription?: string;
  featuredProductIds?: string[];
  relatedCollections?: string[];
  relatedDepartments?: string[];
  faqs?: CategoryFaq[];
  indexable?: boolean;
  effectiveIndexable?: boolean;
  isFeatured?: boolean;
  isActiveNow?: boolean;
  scheduleStart?: string | null;
  scheduleEnd?: string | null;
  region?: string;
  seasonMonths?: number[];
  campaignType?: 'evergreen_season' | 'temporary_campaign';
  filterTags?: string[];
}

export interface Product {
  id: string;
  handle: string;
  title: string;
  sku: string;
  categoryId: string;
  category: string;
  collections: string[];
  subject: string;
  price: number;
  regularPrice: number;
  salePrice: number | null;
  compareAtPrice?: number;
  discountSavings: number;
  appliedDiscounts: AppliedDiscount[];
  badge?: string;
  image: string;
  imageAlt: string;
  images: ProductImage[];
  sizes: string[];
  colors: string[];
  variants: ProductVariant[];
  totalStock: number;
  shortDescription: string;
  description: string;
  fabric: string;
  fit: string;
  status: ProductStatus;
  seoTitle: string;
  metaDescription: string;
  department?: string;
  podProvider?: string;
  productType?: string;
  printMethod?: string;
  designStatus?: 'ready' | 'in_design' | 'planned' | 'hold';
  availabilityStatus?: AvailabilityStatus;
  targetAudience?: string[];
  nicheTags?: string[];
  aestheticTags?: string[];
  seasonTags?: string[];
  campaignTags?: string[];
  occasionTags?: string[];
  sleeveLength?: string;
  dressLength?: string;
  silhouette?: string;
  fitStyle?: string;
  neckline?: string;
  skirtStyle?: string;
  patternTheme?: string;
  careInfo?: string;
  btsSkuCode?: string;
  launchPriority?: 'P1' | 'P2' | 'P3';
  demandPriority?: 'High' | 'Medium-High' | 'Medium' | 'Low';
  designTheme?: string;
  isDemo?: boolean;
  dataSource?: 'seed' | 'admin' | 'provider' | 'database';
  seedAuditMatch?: boolean;
  publishedAt?: string;
  salesCount?: number;
  ratingAverage?: number;
  reviewCount?: number;
  fitConsensusLabel?: string;
  trueToSizePercent?: number;
  crawlReadiness?: ProductCrawlReadiness;
}

export interface IndexingPingVerification {
  triggeredAt: string;
  sitemapVerified: boolean;
  sitemapUrlCount: number;
  matchedUrls: string[];
  ssrVerified: boolean;
  ssrStatusCode: number;
  robotsAllowsUrl: boolean;
  indexNow: {
    configured: boolean;
    status: 'submitted' | 'ready' | 'not_configured' | 'skipped_localhost' | 'blocked_draft' | 'failed';
    endpoint: string;
    httpStatus?: number;
    submittedUrls: string[];
    message: string;
  };
}

export interface ProductCrawlReadiness {
  productId: string;
  slug: string;
  canonicalUrl: string;
  sitemapUrl: string;
  robots: 'index, follow' | 'noindex, follow';
  indexReady: boolean;
  crawlReady: boolean;
  inSitemap: boolean;
  inCollectionFeeds: boolean;
  categoryPublished: boolean;
  jsonLdReady: boolean;
  checks: {
    published: boolean;
    notDemo: boolean;
    categoryPublished: boolean;
    validSlug: boolean;
    hasImage: boolean;
    hasSeoTitle: boolean;
    hasMetaDescription: boolean;
    hasPriceAndVariant: boolean;
    inSitemap: boolean;
    internalLinksReady: boolean;
  };
  blockingReasons: string[];
  warnings: string[];
  checkedAt: string;
  indexingVerification?: IndexingPingVerification;
}

export interface ProductSeoPreflightReport {
  slug: string;
  suggestedSlug: string;
  canonicalUrl: string;
  effectiveSeoTitle: string;
  effectiveMetaDescription: string;
  seoTitleLength: number;
  metaDescriptionLength: number;
  titleLengthStatus: 'optimal' | 'short' | 'long' | 'missing';
  metaLengthStatus: 'optimal' | 'short' | 'long' | 'missing';
  robots: 'index, follow' | 'noindex, follow';
  indexReady: boolean;
  crawlReady: boolean;
  inSitemap: boolean;
  inCollectionFeeds: boolean;
  jsonLdReady: boolean;
  jsonLdType: 'Product' | 'ProductGroup';
  conflictingSlugProductTitle: string | null;
  conflictingSkuProductTitle: string | null;
  checks: {
    published: boolean;
    slugValid: boolean;
    slugUnique: boolean;
    skuUnique: boolean;
    categoryPublished: boolean;
    titleLengthOptimal: boolean;
    metaLengthOptimal: boolean;
    hasImage: boolean;
    hasImageAlt: boolean;
    hasPriceAndVariant: boolean;
  };
  blockingReasons: string[];
  warnings: string[];
  checkedAt: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
}

export interface CheckoutQuoteLine {
  productId: string;
  variantId: string;
  sku: string;
  title: string;
  image: string;
  size: string;
  color: string;
  quantity: number;
  regularUnitPrice: number;
  unitPrice: number;
  lineDiscount: number;
  lineTotal: number;
  stockAvailable: number;
  appliedDiscounts: AppliedDiscount[];
}

export interface CheckoutQuote {
  lines: CheckoutQuoteLine[];
  subtotalBeforeDiscounts: number;
  discountTotal: number;
  subtotal: number;
  shippingAmount: number;
  freeShippingThreshold: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  currency: 'USD';
  appliedPromoCode?: string | null;
  promoDiscountAmount?: number;
  promoError?: string | null;
  paymentProviders: {
    paypal: { configured: boolean; mode: 'sandbox' | 'live'; clientId: string | null };
    stripe: { configured: boolean; publishableKey: string | null };
    payoneer: { configured: boolean; mode: 'sandbox' | 'live' };
  };
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string | null;
  variantId: string | null;
  productTitle: string;
  productImage: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  lineTotal: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingZip: string;
  shippingCountry: 'US';
  subtotal: number;
  discountTotal: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: 'USD';
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  paymentReferenceId: string | null;
  trackingNumber: string | null;
  trackingCarrier?: string | null;
  trackingCarrierLabel?: string | null;
  trackingStatus?: CarrierTrackingStatus | null;
  trackingStatusLabel?: string | null;
  trackingStatusDetail?: string | null;
  trackingLatestEvent?: CarrierTrackingEvent | null;
  trackingEvents?: CarrierTrackingEvent[];
  trackingEstimatedDelivery?: string | null;
  trackingLastSyncedAt?: string | null;
  trackingSource?: string | null;
  trackingError?: string | null;
  trackingUrl?: string | null;
  notes: string;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StoreSettings {
  id: string;
  storeName: string;
  currency: 'USD';
  countryOnly: 'US';
  flatShippingRate: number;
  freeShippingThreshold: number;
  defaultTaxRate: number;
  stateTaxRates: Record<string, number>;
  lowStockThreshold: number;
  enforceUsGeoRestriction: boolean;
  supportEmail: string;
  activeSeasonRegion?: string;
}

export interface AdminOverview {
  totalProducts: number;
  publishedProducts: number;
  totalCategories: number;
  totalOrders: number;
  paidOrders: number;
  totalRevenue: number;
  lowStockCount: number;
  activeDiscounts: number;
  recentOrders: OrderRecord[];
  lowStockVariants: Array<{
    productId: string;
    productTitle: string;
    productHandle: string;
    variantId: string;
    sku: string;
    size: string;
    color: string;
    stock: number;
    lowStockThreshold: number;
  }>;
  storageMode: 'supabase' | 'local';
  paymentModes: {
    paypalConfigured: boolean;
    paypalMode: 'sandbox' | 'live';
    stripeConfigured: boolean;
    payoneerConfigured: boolean;
  };
}

export interface CollectionMeta {
  handle: string;
  title: string;
  h1Heading?: string;
  eyebrow: string;
  description: string;
  longSeoDescription?: string;
  imageUrl?: string | null;
  imageAlt?: string;
  seoTitle?: string;
  metaDescription?: string;
  kind?: CollectionKind;
  parentId?: string | null;
  featuredProductIds?: string[];
  relatedCollections?: string[];
  relatedDepartments?: string[];
  faqs?: CategoryFaq[];
  isActiveNow?: boolean;
  scheduleStart?: string | null;
  scheduleEnd?: string | null;
  effectiveIndexable?: boolean;
  campaignType?: 'evergreen_season' | 'temporary_campaign';
}

export type TrackingStepState = 'complete' | 'current' | 'upcoming' | 'halted';

export interface OrderTrackingStep {
  key: 'placed' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
  label: string;
  description: string;
  state: TrackingStepState;
  timestamp: string | null;
}

export type CarrierTrackingStatus =
  | 'pending'
  | 'label_created'
  | 'info_received'
  | 'picked_up'
  | 'in_transit'
  | 'arrived_at_facility'
  | 'out_for_delivery'
  | 'delivered'
  | 'exception'
  | 'returned_to_sender'
  | 'cancelled'
  | 'unknown';

export interface CarrierTrackingEvent {
  id: string;
  status: CarrierTrackingStatus;
  statusLabel: string;
  rawStatus: string;
  description: string;
  location: string | null;
  timestamp: string;
}

export interface TrackingProviderStatus {
  configured: boolean;
  provider: string;
  webhookConfigured: boolean;
  missingSecrets: string[];
}

export interface OrderTrackingCarrier {
  code?: string;
  name: string;
  trackingUrl: string | null;
}

export interface OrderTrackingDetails {
  orderNumber: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discountTotal: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: 'USD';
  trackingNumber: string | null;
  carrier: OrderTrackingCarrier | null;
  trackingCarrier?: string | null;
  trackingCarrierLabel?: string | null;
  trackingStatus?: CarrierTrackingStatus | null;
  trackingStatusLabel?: string | null;
  trackingStatusDetail?: string | null;
  trackingEvents?: CarrierTrackingEvent[];
  trackingLatestEvent?: CarrierTrackingEvent | null;
  trackingEstimatedDelivery?: string | null;
  trackingLastSyncedAt?: string | null;
  trackingSource?: string | null;
  liveTrackingAvailable?: boolean;
  trackingMessage?: string | null;
  estimatedWindow: string;
  destination: {
    city: string;
    state: string;
    country: 'US';
    name?: string;
    address?: string;
    zip?: string;
  };
  items: OrderItem[];
  timeline: OrderTrackingStep[];
  createdAt: string;
  updatedAt: string;
  supportEmail: string;
  refreshedAt: string;
}

export interface PublicOrderTracking {
  trackingQuery: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  trackingNumber: string | null;
  carrier: OrderTrackingCarrier | null;
  trackingCarrier?: string | null;
  trackingCarrierLabel?: string | null;
  trackingStatus?: CarrierTrackingStatus | null;
  trackingStatusLabel?: string | null;
  trackingStatusDetail?: string | null;
  trackingEvents?: CarrierTrackingEvent[];
  trackingLatestEvent?: CarrierTrackingEvent | null;
  trackingEstimatedDelivery?: string | null;
  trackingLastSyncedAt?: string | null;
  trackingSource?: string | null;
  liveTrackingAvailable?: boolean;
  trackingMessage?: string | null;
  estimatedWindow: string;
  destination: {
    city: string;
    state: string;
    country: 'US';
  };
  itemCount: number;
  timeline: OrderTrackingStep[];
  createdAt: string;
  updatedAt: string;
  supportEmail: string;
  refreshedAt: string;
}

export interface CustomerUser {
  id: string;
  email: string;
  fullName?: string;
  phone?: string;
  preferredPaymentMethod?: PaymentMethod;
  emailVerified?: boolean;
}

export interface CustomerOrderItemSummary {
  id: string;
  productId: string | null;
  variantId: string | null;
  productTitle: string;
  productImage: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  currency: 'USD';
  itemCount: number;
  trackingNumber: string | null;
  trackingAvailable?: boolean;
  trackingCarrier?: string | null;
  trackingCarrierLabel?: string | null;
  trackingStatus?: CarrierTrackingStatus | null;
  trackingStatusLabel?: string | null;
  trackingLatestEvent?: CarrierTrackingEvent | null;
  trackingLastSyncedAt?: string | null;
  trackingSource?: string | null;
  trackingUnavailableReason?: string | null;
  destinationCity: string;
  destinationState: string;
  createdAt: string;
  updatedAt: string;
  previewImage: string | null;
  previewTitle: string;
  items?: CustomerOrderItemSummary[];
}

export interface SavedAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FitFeedback = 'runs_small' | 'true_to_size' | 'runs_large';

export interface ProductReview {
  id: string;
  productId: string;
  reviewerName: string;
  educatorRole: string;
  rating: number;
  fitFeedback: FitFeedback | null;
  title: string;
  comment: string;
  photoUrls: string[];
  verifiedPurchase: boolean;
  createdAt: string;
}

export interface RatingBreakdownItem {
  stars: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number;
}

export interface ProductReviewSummary {
  totalReviews: number;
  averageRating: number;
  photoCount: number;
  breakdown: RatingBreakdownItem[];
  fitSummary: {
    runsSmall: number;
    trueToSize: number;
    runsLarge: number;
    total: number;
  };
}

export interface PromoCode {
  id: string;
  code: string;
  description: string;
  discountType: DiscountType;
  value: number;
  minOrderAmount: number;
  maxUses: number | null;
  usesCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReviewRecord extends ProductReview {
  productTitle: string;
  productHandle: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface AdminCustomerRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  hasAccount: boolean;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  createdAt: string;
}

export interface NewsletterSubscriberRecord {
  id: string;
  email: string;
  createdAt: string;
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

export interface BtsMatrixItem {
  code: string;
  productType: string;
  title: string;
  theme: string;
  targetAudience: string[];
  provider: string;
  printMethod: string;
  designStatus: 'ready' | 'in_design' | 'planned' | 'hold';
  availabilityStatus: AvailabilityStatus;
  launchPriority: 'P1' | 'P2' | 'P3';
  mappedProductSlug: string | null;
  notes: string;
}

export interface HomeContent {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroPrimaryRoute: string;
  heroSecondaryCta: string;
  heroSecondaryRoute: string;
  heroNote: string;
  brandIntroEyebrow: string;
  brandIntroTitle: string;
  brandIntroText: string;
  podInfoEyebrow: string;
  podInfoTitle: string;
  podInfoText: string;
  btsFeatureEyebrow: string;
  btsFeatureTitle: string;
  btsFeatureText: string;
  btsFeatureCta: string;
  showSeasonalSection: boolean;
  showBtsSection: boolean;
  showNewArrivals: boolean;
  showAestheticsSection: boolean;
  showOccasionSection: boolean;
}

export type AppView =
  | { name: 'home' }
  | { name: 'styles' }
  | { name: 'back-to-school'; role?: string; design?: string; garment?: string }
  | { name: 'collection'; handle: string; niche?: string; audience?: string; sub?: string }
  | { name: 'product'; handle: string }
  | { name: 'checkout' }
  | { name: 'track'; trackingId?: string }
  | { name: 'order-confirmation'; orderNumber: string; email?: string }
  | { name: 'account'; initialTab?: 'login' | 'signup' | 'magic-link' | 'forgot' | 'reset' }
  | { name: 'admin' }
  | { name: 'contact' }
  | { name: 'size-guide' }
  | { name: 'policy'; handle: 'shipping-policy' | 'refund-policy' | 'privacy-policy' | 'terms-and-conditions' }
  | { name: 'not-found' };
