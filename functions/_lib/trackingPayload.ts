import {
  TRACKING_NO_SCANS_MESSAGE,
  TRACKING_PENDING_ASSIGNMENT_MESSAGE,
  TRACKING_UNAVAILABLE_MESSAGE,
  buildCarrierTrackingUrl,
  deriveStoredTrackingStatus,
  getCarrierLabel,
  getTrackingStatusLabel,
  type CarrierTrackingSnapshot,
  type NormalizedTrackingStatus,
  type VerifiedTrackingEvent,
} from '../../shared/tracking.ts';
import type { SupabaseOrderItemRow, SupabaseOrderRow } from './supabase.ts';

function safeEvents(raw: unknown): VerifiedTrackingEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (ev): ev is VerifiedTrackingEvent =>
        Boolean(ev) &&
        typeof ev === 'object' &&
        typeof (ev as VerifiedTrackingEvent).description === 'string' &&
        typeof (ev as VerifiedTrackingEvent).timestamp === 'string',
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export interface TrackingSyncState {
  liveTrackingAvailable: boolean;
  providerConfigured: boolean;
  trackingMessage: string | null;
  trackingError?: string | null;
}

export function buildSnapshotPatch(snapshot: CarrierTrackingSnapshot): Record<string, unknown> {
  return {
    tracking_carrier: snapshot.carrierCode,
    tracking_status: snapshot.status,
    tracking_status_detail: snapshot.statusDetail,
    tracking_events: snapshot.events,
    tracking_estimated_delivery: snapshot.estimatedDelivery,
    tracking_last_synced_at: snapshot.lastSyncedAt,
    tracking_source: snapshot.source,
    tracking_provider_id: snapshot.providerTrackerId,
    tracking_last_error: null,
  };
}

export function serializeAdminOrder(
  order: SupabaseOrderRow & { items: SupabaseOrderItemRow[] },
) {
  const events = safeEvents(order.tracking_events);
  const trackingStatus = order.tracking_number
    ? deriveStoredTrackingStatus(order.tracking_status)
    : null;
  const trackingCarrier = order.tracking_carrier || null;
  return {
    id: order.id,
    orderNumber: order.order_number,
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    customerPhone: order.customer_phone,
    shippingAddress: order.shipping_address,
    shippingCity: order.shipping_city,
    shippingState: order.shipping_state,
    shippingZip: order.shipping_zip,
    shippingCountry: order.shipping_country,
    subtotal: Number(order.subtotal),
    discountTotal: Number(order.discount_total),
    shippingAmount: Number(order.shipping_amount),
    taxAmount: Number(order.tax_amount),
    totalAmount: Number(order.total_amount),
    currency: order.currency,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    paymentReferenceId: order.payment_reference_id,
    trackingNumber: order.tracking_number,
    trackingCarrier,
    trackingCarrierLabel: getCarrierLabel(trackingCarrier),
    trackingStatus,
    trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
    trackingStatusDetail: order.tracking_status_detail || null,
    trackingLatestEvent: events[0] ?? null,
    trackingEvents: events,
    trackingEstimatedDelivery: order.tracking_estimated_delivery || null,
    trackingLastSyncedAt: order.tracking_last_synced_at || null,
    trackingSource: order.tracking_source || null,
    trackingError: order.tracking_last_error || null,
    trackingUrl: buildCarrierTrackingUrl(trackingCarrier, order.tracking_number),
    notes: order.notes,
    items: order.items.map((item) => ({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id,
      variantId: item.variant_id,
      productTitle: item.product_title,
      productImage: item.product_image,
      sku: item.sku,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      discountAmount: Number(item.discount_amount),
      lineTotal: Number(item.line_total),
    })),
    createdAt: order.created_at,
    updatedAt: order.updated_at,
  };
}

export function serializeCustomerOrderSummary(
  order: SupabaseOrderRow & { items: SupabaseOrderItemRow[] },
  providerConfigured: boolean,
) {
  const hasTrackingNumber = Boolean(order.tracking_number && order.tracking_number.trim());
  const events = safeEvents(order.tracking_events);
  const latestEvent = events[0] ?? null;
  const trackingStatus: NormalizedTrackingStatus | null = hasTrackingNumber
    ? deriveStoredTrackingStatus(order.tracking_status)
    : null;
  const trackingCarrier = order.tracking_carrier || null;

  let trackingUnavailableReason: string | null = null;
  if (!hasTrackingNumber) {
    trackingUnavailableReason = TRACKING_PENDING_ASSIGNMENT_MESSAGE;
  } else if (!providerConfigured && events.length === 0) {
    trackingUnavailableReason = TRACKING_UNAVAILABLE_MESSAGE;
  } else if (events.length === 0 && order.tracking_last_error) {
    trackingUnavailableReason = TRACKING_UNAVAILABLE_MESSAGE;
  } else if (events.length === 0) {
    trackingUnavailableReason = TRACKING_NO_SCANS_MESSAGE;
  }

  return {
    id: order.id,
    orderNumber: order.order_number,
    orderStatus: order.order_status,
    paymentStatus: order.payment_status,
    paymentMethod: order.payment_method,
    totalAmount: Number(order.total_amount),
    currency: order.currency,
    itemCount: order.items.reduce((sum, item) => sum + Number(item.quantity), 0),
    trackingNumber: order.tracking_number,
    trackingAvailable: hasTrackingNumber,
    trackingCarrier,
    trackingCarrierLabel: getCarrierLabel(trackingCarrier),
    trackingStatus,
    trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
    trackingLatestEvent: latestEvent,
    trackingLastSyncedAt: order.tracking_last_synced_at || null,
    trackingSource: order.tracking_source || null,
    trackingUnavailableReason,
    destinationCity: order.shipping_city,
    destinationState: order.shipping_state,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    previewImage: order.items[0]?.product_image || null,
    previewTitle: order.items[0]?.product_title || 'Zebra Creation Order',
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      variantId: item.variant_id,
      productTitle: item.product_title,
      productImage: item.product_image,
      sku: item.sku,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
  };
}

/**
 * Returns ONLY minimum safe shipment information for the public `/track` page.
 * Never exposes customer email, phone, full address, name, payment reference, or notes.
 */
export function serializePublicTracking(
  order: SupabaseOrderRow,
  items: SupabaseOrderItemRow[],
  trackingQuery: string,
  syncState: TrackingSyncState,
) {
  const hasTrackingNumber = Boolean(order.tracking_number && order.tracking_number.trim());
  const events = safeEvents(order.tracking_events);
  const latestEvent = events[0] ?? null;
  const trackingStatus: NormalizedTrackingStatus | null = hasTrackingNumber
    ? deriveStoredTrackingStatus(order.tracking_status)
    : null;
  const trackingCarrier = order.tracking_carrier || null;
  const carrierLabel = getCarrierLabel(trackingCarrier);
  const trackingUrl = buildCarrierTrackingUrl(trackingCarrier, order.tracking_number);

  let trackingMessage = syncState.trackingMessage;
  if (!trackingMessage) {
    if (!hasTrackingNumber) {
      trackingMessage = TRACKING_PENDING_ASSIGNMENT_MESSAGE;
    } else if (!syncState.providerConfigured && events.length === 0) {
      trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
    } else if (!syncState.liveTrackingAvailable && events.length === 0) {
      trackingMessage = TRACKING_UNAVAILABLE_MESSAGE;
    } else if (events.length === 0) {
      trackingMessage = TRACKING_NO_SCANS_MESSAGE;
    }
  }

  return {
    trackingQuery,
    orderNumber: order.order_number,
    orderStatus: order.order_status,
    paymentStatus: order.payment_status,
    trackingNumber: order.tracking_number,
    carrier: hasTrackingNumber && (carrierLabel || trackingUrl)
      ? {
          code: trackingCarrier || undefined,
          name: carrierLabel || 'Carrier',
          trackingUrl,
        }
      : null,
    trackingCarrier,
    trackingCarrierLabel: carrierLabel,
    trackingStatus,
    trackingStatusLabel: trackingStatus ? getTrackingStatusLabel(trackingStatus) : null,
    trackingStatusDetail: order.tracking_status_detail || null,
    trackingEvents: events,
    trackingLatestEvent: latestEvent,
    trackingEstimatedDelivery: order.tracking_estimated_delivery || null,
    trackingLastSyncedAt: order.tracking_last_synced_at || null,
    trackingSource: order.tracking_source || null,
    liveTrackingAvailable: syncState.liveTrackingAvailable,
    trackingMessage,
    estimatedWindow: order.tracking_estimated_delivery || '',
    destination: {
      city: order.shipping_city,
      state: order.shipping_state,
      country: 'US' as const,
    },
    itemCount: items.reduce((sum, item) => sum + Number(item.quantity), 0),
    timeline: [],
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    supportEmail: 'support@zebracreation.us',
    refreshedAt: new Date().toISOString(),
  };
}

export function serializeCustomerOrderTracking(
  order: SupabaseOrderRow,
  items: SupabaseOrderItemRow[],
  syncState: TrackingSyncState,
) {
  const pub = serializePublicTracking(order, items, order.tracking_number || order.order_number, syncState);
  return {
    orderNumber: order.order_number,
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    paymentMethod: order.payment_method,
    subtotal: Number(order.subtotal),
    discountTotal: Number(order.discount_total),
    shippingAmount: Number(order.shipping_amount),
    taxAmount: Number(order.tax_amount),
    totalAmount: Number(order.total_amount),
    currency: order.currency,
    trackingNumber: pub.trackingNumber,
    carrier: pub.carrier,
    trackingCarrier: pub.trackingCarrier,
    trackingCarrierLabel: pub.trackingCarrierLabel,
    trackingStatus: pub.trackingStatus,
    trackingStatusLabel: pub.trackingStatusLabel,
    trackingStatusDetail: pub.trackingStatusDetail,
    trackingEvents: pub.trackingEvents,
    trackingLatestEvent: pub.trackingLatestEvent,
    trackingEstimatedDelivery: pub.trackingEstimatedDelivery,
    trackingLastSyncedAt: pub.trackingLastSyncedAt,
    trackingSource: pub.trackingSource,
    liveTrackingAvailable: pub.liveTrackingAvailable,
    trackingMessage: pub.trackingMessage,
    estimatedWindow: pub.estimatedWindow,
    destination: {
      city: order.shipping_city,
      state: order.shipping_state,
      country: 'US' as const,
      name: order.customer_name,
      address: order.shipping_address,
      zip: order.shipping_zip,
    },
    items: items.map((item) => ({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id,
      variantId: item.variant_id,
      productTitle: item.product_title,
      productImage: item.product_image,
      sku: item.sku,
      size: item.size,
      color: item.color,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      discountAmount: Number(item.discount_amount),
      lineTotal: Number(item.line_total),
    })),
    timeline: [],
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    supportEmail: 'support@zebracreation.us',
    refreshedAt: pub.refreshedAt,
  };
}
