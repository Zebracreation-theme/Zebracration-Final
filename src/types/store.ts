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
  eyebrow: string;
  description: string;
  imageUrl?: string | null;
  seoTitle?: string;
  metaDescription?: string;
}

export type TrackingStepState = 'complete' | 'current' | 'upcoming' | 'halted';

export interface OrderTrackingStep {
  key: 'placed' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
  label: string;
  description: string;
  state: TrackingStepState;
  timestamp: string | null;
}

export interface OrderTrackingCarrier {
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

export interface CustomerUser {
  id: string;
  email: string;
  fullName?: string;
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
  destinationCity: string;
  destinationState: string;
  createdAt: string;
  updatedAt: string;
  previewImage: string | null;
  previewTitle: string;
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

export type AppView =
  | { name: 'home' }
  | { name: 'collection'; handle: string }
  | { name: 'product'; handle: string }
  | { name: 'checkout' }
  | { name: 'order-confirmation'; orderNumber: string; email?: string }
  | { name: 'account' }
  | { name: 'admin' }
  | { name: 'contact' }
  | { name: 'policy'; handle: 'shipping-policy' | 'refund-policy' | 'privacy-policy' };
