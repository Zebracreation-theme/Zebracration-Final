/**
 * Shared real carrier tracking integration (EasyPost Tracker API v2).
 * Pure Web-standard TypeScript — works identically in Node.js (Express)
 * and Cloudflare Pages Functions (Workers runtime).
 *
 * Strict accuracy policy:
 * - Never invents shipment events, locations, progress, or delivery dates.
 * - Never marks orders as shipped/delivered without a verified carrier event.
 * - Reports explicit unavailable/pending state when credentials are missing or
 *   the carrier has not scanned the parcel yet.
 */

export const TRACKING_PROVIDER_NAME = 'easypost';
export const TRACKING_DATA_SOURCE_PREFIX = 'EasyPost Carrier API';
export const DEFAULT_SYNC_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes minimum between live polls
export const TRACKING_UNAVAILABLE_MESSAGE = 'Live tracking is currently unavailable. Please try again later.';
export const TRACKING_PENDING_ASSIGNMENT_MESSAGE =
  'Tracking information is not available yet. Your order has not been assigned a shipment tracking number.';
export const TRACKING_NO_SCANS_MESSAGE =
  'Tracking number has been registered, but no carrier scan events have been received yet.';

export type NormalizedTrackingStatus =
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

export interface CarrierOption {
  code: string;
  label: string;
  easypostCode: string;
}

export const SUPPORTED_CARRIERS: CarrierOption[] = [
  { code: 'USPS', label: 'USPS', easypostCode: 'USPS' },
  { code: 'UPS', label: 'UPS', easypostCode: 'UPS' },
  { code: 'FedEx', label: 'FedEx', easypostCode: 'FedEx' },
  { code: 'DHLExpress', label: 'DHL Express', easypostCode: 'DHLExpress' },
  { code: 'DHLeCommerceSolutions', label: 'DHL eCommerce', easypostCode: 'DHLeCommerceSolutions' },
  { code: 'OnTrac', label: 'OnTrac', easypostCode: 'OnTrac' },
  { code: 'LaserShipV2', label: 'LaserShip', easypostCode: 'LaserShipV2' },
  { code: 'CanadaPost', label: 'Canada Post', easypostCode: 'CanadaPost' },
  { code: 'RoyalMail', label: 'Royal Mail', easypostCode: 'RoyalMail' },
  { code: 'Other', label: 'Other Carrier', easypostCode: '' },
];

const CARRIER_MAP = new Map(SUPPORTED_CARRIERS.map((c) => [c.code.toLowerCase(), c]));

export interface VerifiedTrackingEvent {
  id: string;
  status: NormalizedTrackingStatus;
  statusLabel: string;
  rawStatus: string;
  description: string;
  location: string | null;
  timestamp: string;
}

export interface CarrierTrackingSnapshot {
  provider: string;
  providerTrackerId: string | null;
  carrierCode: string;
  carrierName: string;
  trackingNumber: string;
  status: NormalizedTrackingStatus;
  statusLabel: string;
  statusDetail: string | null;
  latestEvent: VerifiedTrackingEvent | null;
  events: VerifiedTrackingEvent[];
  estimatedDelivery: string | null;
  trackingUrl: string | null;
  lastSyncedAt: string;
  source: string;
}

export interface TrackingEnvLike {
  EASYPOST_API_KEY?: string;
  EASYPOST_WEBHOOK_SECRET?: string;
}

export function getTrackingProviderConfig(env: TrackingEnvLike): {
  configured: boolean;
  provider: string;
  webhookConfigured: boolean;
  missingSecrets: string[];
} {
  const apiKey = env.EASYPOST_API_KEY?.trim();
  const webhookSecret = env.EASYPOST_WEBHOOK_SECRET?.trim();
  const missingSecrets: string[] = [];
  if (!apiKey) missingSecrets.push('EASYPOST_API_KEY');
  return {
    configured: Boolean(apiKey),
    provider: TRACKING_PROVIDER_NAME,
    webhookConfigured: Boolean(webhookSecret),
    missingSecrets,
  };
}

export function resolveCarrierOption(rawCarrier: string | null | undefined): CarrierOption | null {
  if (!rawCarrier || typeof rawCarrier !== 'string') return null;
  const cleaned = rawCarrier.trim().toLowerCase();
  if (!cleaned) return null;
  const direct = CARRIER_MAP.get(cleaned);
  if (direct) return direct;
  if (cleaned === 'dhl') return CARRIER_MAP.get('dhlexpress') ?? null;
  if (cleaned === 'dhl ecommerce') return CARRIER_MAP.get('dhlecommercesolutions') ?? null;
  if (cleaned === 'dhl express') return CARRIER_MAP.get('dhlexpress') ?? null;
  if (cleaned === 'canada post') return CARRIER_MAP.get('canadapost') ?? null;
  if (cleaned === 'royal mail') return CARRIER_MAP.get('royalmail') ?? null;
  if (cleaned === 'lasership') return CARRIER_MAP.get('lasershipv2') ?? null;
  if (cleaned === 'fedex ground' || cleaned === 'fedex express') return CARRIER_MAP.get('fedex') ?? null;
  return null;
}

export function getCarrierLabel(rawCarrier: string | null | undefined): string | null {
  const option = resolveCarrierOption(rawCarrier);
  if (option) return option.label;
  if (rawCarrier && rawCarrier.trim()) return rawCarrier.trim();
  return null;
}

export function buildCarrierTrackingUrl(
  carrierCode: string | null | undefined,
  trackingNumber: string | null | undefined,
): string | null {
  const num = trackingNumber?.trim().replace(/\s+/g, '');
  if (!num) return null;
  const normalized = resolveCarrierOption(carrierCode)?.code ?? '';
  switch (normalized) {
    case 'USPS':
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(num)}`;
    case 'UPS':
      return `https://www.ups.com/track?tracknum=${encodeURIComponent(num)}`;
    case 'FedEx':
      return `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(num)}`;
    case 'DHLExpress':
    case 'DHLeCommerceSolutions':
      return `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${encodeURIComponent(num)}`;
    case 'OnTrac':
      return `https://www.ontrac.com/tracking/?number=${encodeURIComponent(num)}`;
    case 'CanadaPost':
      return `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${encodeURIComponent(num)}`;
    case 'RoyalMail':
      return `https://www.royalmail.com/track-your-item#/tracking-results/${encodeURIComponent(num)}`;
    default:
      return null;
  }
}

export function normalizeTrackingNumberInput(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function isValidTrackingNumber(raw: string): boolean {
  const clean = normalizeTrackingNumberInput(raw);
  return clean.length >= 6 && clean.length <= 80 && /^[A-Z0-9-]+$/.test(clean);
}

export function getTrackingStatusLabel(status: NormalizedTrackingStatus): string {
  switch (status) {
    case 'label_created':
      return 'Label Created';
    case 'info_received':
      return 'Shipment Information Received';
    case 'picked_up':
      return 'Picked Up';
    case 'in_transit':
      return 'In Transit';
    case 'arrived_at_facility':
      return 'Arrived at Facility';
    case 'out_for_delivery':
      return 'Out for Delivery';
    case 'delivered':
      return 'Delivered';
    case 'exception':
      return 'Delivery Exception';
    case 'returned_to_sender':
      return 'Returned to Sender';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
      return 'Pending Carrier Scan';
    default:
      return 'Status Unknown';
  }
}

/**
 * Maps EasyPost tracker status + status_detail + event message into normalized shipment states.
 */
export function mapEasyPostStatus(
  rawStatus: string | null | undefined,
  rawStatusDetail?: string | null,
  rawMessage?: string | null,
): NormalizedTrackingStatus {
  const status = (rawStatus ?? '').trim().toLowerCase();
  const detail = (rawStatusDetail ?? '').trim().toLowerCase();
  const msg = (rawMessage ?? '').trim().toLowerCase();

  if (status === 'delivered') return 'delivered';
  if (status === 'out_for_delivery') return 'out_for_delivery';
  if (status === 'return_to_sender' || detail === 'return' || msg.includes('returned to sender')) {
    return 'returned_to_sender';
  }
  if (status === 'cancelled' || status === 'canceled') return 'cancelled';
  if (status === 'failure' || status === 'error') return 'exception';
  if (detail === 'arrived_at_facility' || detail === 'arrived_at_pickup_location') {
    return 'arrived_at_facility';
  }
  if (msg.includes('arrived at') && (msg.includes('facility') || msg.includes('hub') || msg.includes('center'))) {
    return 'arrived_at_facility';
  }
  if (status === 'available_for_pickup' || detail === 'available_for_pickup') {
    return 'arrived_at_facility';
  }
  if (detail === 'picked_up' || detail === 'package_accepted' || msg.includes('picked up')) {
    return 'picked_up';
  }
  if (status === 'in_transit') return 'in_transit';
  if (status === 'pre_transit') {
    if (
      detail === 'label_created' ||
      msg.includes('shipping label created') ||
      msg.includes('label created')
    ) {
      return 'label_created';
    }
    if (
      detail === 'status_update' ||
      msg.includes('information received') ||
      msg.includes('electronic info') ||
      msg.includes('pre-shipment')
    ) {
      return 'info_received';
    }
    return 'info_received';
  }
  return status ? 'unknown' : 'pending';
}

interface EasyPostTrackingLocation {
  city?: string | null;
  state?: string | null;
  country?: string | null;
  zip?: string | null;
}

interface EasyPostTrackingDetail {
  message?: string | null;
  description?: string | null;
  status?: string | null;
  status_detail?: string | null;
  datetime?: string | null;
  tracking_location?: EasyPostTrackingLocation | null;
}

export interface EasyPostTrackerResponse {
  id?: string;
  object?: string;
  tracking_code?: string;
  carrier?: string;
  status?: string;
  status_detail?: string | null;
  est_delivery_date?: string | null;
  public_url?: string | null;
  updated_at?: string | null;
  tracking_details?: EasyPostTrackingDetail[];
}

function formatLocation(loc: EasyPostTrackingLocation | null | undefined): string | null {
  if (!loc) return null;
  const parts = [loc.city, loc.state, loc.country]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

function toIsoTimestampOrNull(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function normalizeEasyPostTracker(
  tracker: EasyPostTrackerResponse,
  fallbackCarrierCode: string,
  fallbackTrackingNumber: string,
  syncedAt = new Date().toISOString(),
): CarrierTrackingSnapshot {
  const carrierOption = resolveCarrierOption(tracker.carrier) ?? resolveCarrierOption(fallbackCarrierCode);
  const carrierCode = carrierOption?.code || tracker.carrier || fallbackCarrierCode || 'Other';
  const carrierName = carrierOption?.label || tracker.carrier || fallbackCarrierCode || 'Carrier';
  const trackingNumber = tracker.tracking_code?.trim() || fallbackTrackingNumber;

  const rawDetails = Array.isArray(tracker.tracking_details) ? tracker.tracking_details : [];
  const events: VerifiedTrackingEvent[] = rawDetails
    .map((detail, idx) => {
      const timestamp = toIsoTimestampOrNull(detail.datetime);
      const description = (detail.message || detail.description || '').trim();
      if (!timestamp || !description) return null;
      const mapped = mapEasyPostStatus(detail.status, detail.status_detail, description);
      return {
        id: `${tracker.id || 'trk'}-${idx}-${timestamp}`,
        status: mapped,
        statusLabel: getTrackingStatusLabel(mapped),
        rawStatus: detail.status || '',
        description,
        location: formatLocation(detail.tracking_location),
        timestamp,
      };
    })
    .filter((ev): ev is VerifiedTrackingEvent => ev !== null)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const latestEvent = events[0] ?? null;
  const rawTopStatus = tracker.status || latestEvent?.rawStatus || '';
  const status =
    events.length === 0 && (!rawTopStatus || rawTopStatus === 'unknown')
      ? 'pending'
      : mapEasyPostStatus(rawTopStatus, tracker.status_detail, latestEvent?.description);

  const estDelivery = toIsoTimestampOrNull(tracker.est_delivery_date);
  const officialUrl =
    buildCarrierTrackingUrl(carrierCode, trackingNumber) ||
    (tracker.public_url && /^https:\/\//i.test(tracker.public_url) ? tracker.public_url : null);

  return {
    provider: TRACKING_PROVIDER_NAME,
    providerTrackerId: typeof tracker.id === 'string' && tracker.id.trim() ? tracker.id.trim() : null,
    carrierCode,
    carrierName,
    trackingNumber,
    status,
    statusLabel: getTrackingStatusLabel(status),
    statusDetail: tracker.status_detail?.trim() || null,
    latestEvent,
    events,
    estimatedDelivery: estDelivery,
    trackingUrl: officialUrl,
    lastSyncedAt: syncedAt,
    source: `${TRACKING_DATA_SOURCE_PREFIX} (${carrierName})`,
  };
}

export function shouldSyncTrackingNow(
  lastSyncedAt: string | null | undefined,
  currentStatus: string | null | undefined,
  force = false,
  cooldownMs = DEFAULT_SYNC_COOLDOWN_MS,
): boolean {
  const terminal =
    currentStatus === 'delivered' ||
    currentStatus === 'returned_to_sender' ||
    currentStatus === 'cancelled';
  if (terminal && !force) return false;
  if (force || !lastSyncedAt) return true;
  const lastMs = new Date(lastSyncedAt).getTime();
  if (Number.isNaN(lastMs)) return true;
  return Date.now() - lastMs >= cooldownMs;
}

function encodeBasicAuth(apiKey: string): string {
  // Works in both Cloudflare Workers and Node.js
  return btoa(`${apiKey}:`);
}

export type CarrierFetchResult =
  | { ok: true; snapshot: CarrierTrackingSnapshot }
  | {
      ok: false;
      code: 'not_configured' | 'invalid_input' | 'provider_error' | 'rate_limited';
      message: string;
      adminMessage: string;
      retryAfterSeconds?: number;
    };

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 2,
): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 300 * attempt));
          continue;
        }
        return res;
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 300 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network error contacting tracking provider.');
}

/**
 * Registers or retrieves a real tracker from EasyPost API v2.
 * Uses only server-side EASYPOST_API_KEY and never returns fabricated data.
 */
export async function fetchOrRegisterEasyPostTracker(input: {
  trackingNumber: string;
  carrierCode: string;
  existingProviderTrackerId?: string | null;
  env: TrackingEnvLike;
}): Promise<CarrierFetchResult> {
  const apiKey = input.env.EASYPOST_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: 'not_configured',
      message: TRACKING_UNAVAILABLE_MESSAGE,
      adminMessage: 'Missing EASYPOST_API_KEY secret in server environment / Cloudflare Pages Production secrets.',
    };
  }

  const trackingNumber = normalizeTrackingNumberInput(input.trackingNumber);
  if (!isValidTrackingNumber(trackingNumber)) {
    return {
      ok: false,
      code: 'invalid_input',
      message: 'Please provide a valid tracking number.',
      adminMessage: 'Tracking number format is invalid.',
    };
  }

  const carrierOption = resolveCarrierOption(input.carrierCode);
  const authHeader = `Basic ${encodeBasicAuth(apiKey)}`;

  try {
    let res: Response;
    if (input.existingProviderTrackerId?.trim()) {
      res = await fetchWithRetry(
        `https://api.easypost.com/v2/trackers/${encodeURIComponent(input.existingProviderTrackerId.trim())}`,
        {
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
          },
        },
      );
      if (res.status === 404) {
        // Tracker ID no longer exists in EasyPost; re-register cleanly below
        res = await fetchWithRetry('https://api.easypost.com/v2/trackers', {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            tracker: {
              tracking_code: trackingNumber,
              ...(carrierOption?.easypostCode ? { carrier: carrierOption.easypostCode } : {}),
            },
          }),
        });
      }
    } else {
      res = await fetchWithRetry('https://api.easypost.com/v2/trackers', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          tracker: {
            tracking_code: trackingNumber,
            ...(carrierOption?.easypostCode ? { carrier: carrierOption.easypostCode } : {}),
          },
        }),
      });
    }

    if (res.status === 429) {
      return {
        ok: false,
        code: 'rate_limited',
        message: TRACKING_UNAVAILABLE_MESSAGE,
        adminMessage: 'EasyPost rate limit reached. Sync will retry automatically shortly.',
        retryAfterSeconds: 60,
      };
    }

    if (!res.ok) {
      let providerMsg = `EasyPost API returned HTTP ${res.status}.`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) {
          providerMsg = `EasyPost API error (${res.status}): ${errJson.error.message}`;
        }
      } catch {
        // keep generic HTTP status message
      }
      return {
        ok: false,
        code: 'provider_error',
        message: TRACKING_UNAVAILABLE_MESSAGE,
        adminMessage: providerMsg,
      };
    }

    const tracker = (await res.json()) as EasyPostTrackerResponse;
    const snapshot = normalizeEasyPostTracker(tracker, input.carrierCode, trackingNumber);
    return { ok: true, snapshot };
  } catch (err) {
    return {
      ok: false,
      code: 'provider_error',
      message: TRACKING_UNAVAILABLE_MESSAGE,
      adminMessage: err instanceof Error ? err.message : 'Unable to reach EasyPost API.',
    };
  }
}

export function deriveStoredTrackingStatus(raw: string | null | undefined): NormalizedTrackingStatus {
  if (!raw) return 'pending';
  const valid: NormalizedTrackingStatus[] = [
    'pending',
    'label_created',
    'info_received',
    'picked_up',
    'in_transit',
    'arrived_at_facility',
    'out_for_delivery',
    'delivered',
    'exception',
    'returned_to_sender',
    'cancelled',
    'unknown',
  ];
  return valid.includes(raw as NormalizedTrackingStatus)
    ? (raw as NormalizedTrackingStatus)
    : mapEasyPostStatus(raw);
}
