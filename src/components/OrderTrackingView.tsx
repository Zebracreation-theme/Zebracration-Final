import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  PackageSearch,
  RefreshCw,
  Share2,
  Truck,
} from 'lucide-react';
import {
  TRACKING_NO_SCANS_MESSAGE,
  TRACKING_PENDING_ASSIGNMENT_MESSAGE,
  TRACKING_UNAVAILABLE_MESSAGE,
  isValidTrackingNumber,
  normalizeTrackingNumberInput,
} from '../../shared/tracking';
import { storefrontApi } from '../lib/api';
import type { CarrierTrackingStatus, PublicOrderTracking } from '../types/store';

interface OrderTrackingViewProps {
  initialTrackingId?: string;
  onBackToStore: () => void;
  onContactSupport: () => void;
  onUpdateUrlTrackingId?: (trackingId: string) => void;
}

const RECENT_IDS_KEY = 'zc_recent_tracking_ids';

function loadRecentIds(): string[] {
  try {
    const raw = window.sessionStorage.getItem(RECENT_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

function saveRecentId(id: string): string[] {
  const clean = id.trim().toUpperCase();
  if (!clean) return loadRecentIds();
  const next = [clean, ...loadRecentIds().filter((x) => x !== clean)].slice(0, 4);
  try {
    window.sessionStorage.setItem(RECENT_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function isSafeHttpsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function TrackingStatusIcon({ status }: { status?: CarrierTrackingStatus | null }) {
  switch (status) {
    case 'delivered':
      return <CheckCircle2 size={18} strokeWidth={2.1} />;
    case 'exception':
    case 'returned_to_sender':
    case 'cancelled':
      return <AlertCircle size={18} strokeWidth={2.1} />;
    case 'out_for_delivery':
    case 'in_transit':
    case 'picked_up':
    case 'arrived_at_facility':
      return <Truck size={18} strokeWidth={2} />;
    default:
      return <Clock size={18} strokeWidth={2} />;
  }
}

function getStatusBadgeTone(status?: CarrierTrackingStatus | null): string {
  switch (status) {
    case 'delivered':
      return 'zc-status--delivered';
    case 'exception':
    case 'returned_to_sender':
    case 'cancelled':
      return 'zc-status--cancelled';
    case 'out_for_delivery':
    case 'in_transit':
    case 'arrived_at_facility':
    case 'picked_up':
      return 'zc-status--shipped';
    default:
      return 'zc-status--processing';
  }
}

export function OrderTrackingView({
  initialTrackingId = '',
  onBackToStore,
  onContactSupport,
  onUpdateUrlTrackingId,
}: OrderTrackingViewProps) {
  const [trackingInput, setTrackingInput] = useState(initialTrackingId);
  const [activeQuery, setActiveQuery] = useState(
    initialTrackingId ? normalizeTrackingNumberInput(initialTrackingId) : '',
  );
  const [tracking, setTracking] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState(Boolean(initialTrackingId.trim()));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : loadRecentIds(),
  );

  const isFetchingRef = useRef(false);

  const fetchTracking = useCallback(
    async (queryId: string, opts?: { background?: boolean }) => {
      const clean = normalizeTrackingNumberInput(queryId);
      if (!clean || isFetchingRef.current) return;
      isFetchingRef.current = true;
      if (opts?.background) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await storefrontApi.trackById(clean);
        setTracking(res.tracking);
        setActiveQuery(clean);
        setError(null);
        setRecentIds(saveRecentId(clean));
        onUpdateUrlTrackingId?.(clean);
      } catch (err) {
        if (!opts?.background) {
          setTracking(null);
          setError(
            err instanceof Error
              ? err.message
              : TRACKING_UNAVAILABLE_MESSAGE,
          );
        }
      } finally {
        isFetchingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUpdateUrlTrackingId],
  );

  useEffect(() => {
    const clean = normalizeTrackingNumberInput(initialTrackingId);
    if (clean) {
      setTrackingInput(clean);
      void fetchTracking(clean);
    }
  }, [initialTrackingId, fetchTracking]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = normalizeTrackingNumberInput(trackingInput);
    if (!clean) {
      setError('Please enter your Tracking ID.');
      return;
    }
    if (!isValidTrackingNumber(clean)) {
      setError('Please enter a valid Tracking ID (6–80 letters, numbers, or hyphens).');
      return;
    }
    await fetchTracking(clean);
  };

  const handleCopyId = async () => {
    const value = tracking?.trackingNumber || tracking?.orderNumber || activeQuery;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleShareLink = async () => {
    const value = activeQuery || tracking?.trackingNumber || tracking?.orderNumber;
    if (!value || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/track?id=${encodeURIComponent(value)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const events = tracking?.trackingEvents ?? [];
  const latestEvent = tracking?.trackingLatestEvent ?? events[0] ?? null;
  const hasTrackingNumber = Boolean(tracking?.trackingNumber && tracking.trackingNumber.trim());
  const carrierName = tracking?.trackingCarrierLabel || tracking?.carrier?.name || null;
  const statusLabel = tracking?.trackingStatusLabel || (hasTrackingNumber ? 'Pending Carrier Scan' : 'Not Yet Assigned');
  const honestNotice =
    tracking?.trackingMessage ||
    (!hasTrackingNumber
      ? TRACKING_PENDING_ASSIGNMENT_MESSAGE
      : events.length === 0
        ? tracking?.liveTrackingAvailable === false
          ? TRACKING_UNAVAILABLE_MESSAGE
          : TRACKING_NO_SCANS_MESSAGE
        : null);

  return (
    <section className="zc-section zc-scheme-paper">
      <div className="zc-container zc-track-page">
        <button
          type="button"
          className="zc-btn zc-btn--text"
          style={{ marginBottom: 20 }}
          onClick={onBackToStore}
        >
          <ArrowLeft size={16} /> Back to Store
        </button>

        <div className="zc-track-page__header">
          <p className="zc-eyebrow">Order Tracking</p>
          <h1 className="zc-heading zc-track-page__title">Track Your Order</h1>
          <p className="zc-track-page__lead">
            Enter your Tracking ID or Zebra Creation Order Number to view verified carrier
            shipment status and scan history.
          </p>
        </div>

        <form className="zc-card-panel zc-track-search" onSubmit={handleSubmit} noValidate>
          <label className="zc-label" htmlFor="live-track-id-input">
            Tracking ID or Order Number
          </label>
          <div className="zc-track-search__row">
            <div className="zc-track-search__input-wrap">
              <PackageSearch size={18} className="zc-track-search__icon" aria-hidden="true" />
              <input
                id="live-track-id-input"
                type="text"
                className="zc-input zc-track-search__input"
                placeholder="Enter Tracking ID or ZC-26-..."
                value={trackingInput}
                onChange={(e) => {
                  setTrackingInput(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'track-lookup-error' : undefined}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button type="submit" className="zc-btn" disabled={loading}>
              {loading ? 'Checking...' : 'Track Order'}
            </button>
          </div>

          {recentIds.length > 0 && (
            <div className="zc-track-recent" aria-label="Recently checked tracking IDs">
              <span className="zc-track-recent__label">Recent:</span>
              {recentIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`zc-track-recent__btn zc-tabular ${activeQuery === id ? 'zc-track-recent__btn--active' : ''}`}
                  onClick={() => {
                    setTrackingInput(id);
                    void fetchTracking(id);
                  }}
                >
                  {id}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div
              id="track-lookup-error"
              className="zc-alert zc-alert--error"
              style={{ marginTop: 14, marginBottom: 0 }}
              role="alert"
            >
              {error}
            </div>
          )}
        </form>

        {loading && !tracking && (
          <div className="zc-card-panel zc-track-loading" role="status">
            <RefreshCw size={20} className="zc-spin" aria-hidden="true" />
            <span>Checking carrier tracking updates...</span>
          </div>
        )}

        {tracking && (
          <div className="zc-card-panel zc-track-result">
            {/* Sync Controls Bar */}
            <div className="zc-track-livebar">
              <div className="zc-track-livebar__status">
                <span>
                  {tracking.trackingLastSyncedAt
                    ? `Last synced ${formatTimestamp(tracking.trackingLastSyncedAt)}`
                    : tracking.liveTrackingAvailable === false
                      ? 'Live carrier tracking unavailable'
                      : 'Awaiting first carrier scan'}
                </span>
                {tracking.trackingSource && (
                  <span className="zc-track-livebar__time">
                    · Source: {tracking.trackingSource}
                  </span>
                )}
              </div>

              <div className="zc-track-livebar__actions">
                <button
                  type="button"
                  className="zc-track-tool-btn"
                  onClick={() => void fetchTracking(activeQuery || tracking.trackingNumber || tracking.orderNumber, { background: true })}
                  disabled={refreshing}
                >
                  <RefreshCw size={13} className={refreshing ? 'zc-spin' : ''} />
                  {refreshing ? 'Refreshing...' : 'Refresh'}
                </button>
                <button type="button" className="zc-track-tool-btn" onClick={handleShareLink}>
                  {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>
            </div>

            {/* Shipment Summary Header */}
            <div className="zc-track-result__top">
              <div>
                <p className="zc-eyebrow">Shipment Summary</p>
                <div className="zc-track-result__id-row">
                  <h2 className="zc-heading zc-track-result__order zc-tabular">
                    {tracking.trackingNumber || tracking.orderNumber}
                  </h2>
                  <button type="button" className="zc-track-copy" onClick={handleCopyId}>
                    {copiedId ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="zc-track-result__sub zc-tabular">
                  Order {tracking.orderNumber} · {tracking.itemCount}{' '}
                  {tracking.itemCount === 1 ? 'item' : 'items'}
                  {carrierName ? ` · Carrier: ${carrierName}` : ''}
                  {tracking.destination.city && tracking.destination.state
                    ? ` · Destination: ${tracking.destination.city}, ${tracking.destination.state}, US`
                    : ''}
                </p>
              </div>

              <div className="zc-track-result__status-box">
                <span className={`zc-status ${getStatusBadgeTone(tracking.trackingStatus)}`}>
                  <TrackingStatusIcon status={tracking.trackingStatus} />
                  <span>{statusLabel}</span>
                </span>
                {tracking.trackingEstimatedDelivery && (
                  <span className="zc-track-result__eta">
                    <CalendarClock size={13} aria-hidden="true" />
                    <span>Est. delivery: {formatDateOnly(tracking.trackingEstimatedDelivery)}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Latest Verified Carrier Event OR Honest Pending/Unavailable Notice */}
            {latestEvent ? (
              <div
                className={`zc-track-stage-card ${
                  latestEvent.status === 'exception' || latestEvent.status === 'returned_to_sender'
                    ? 'zc-track-stage-card--halted'
                    : ''
                }`}
              >
                <div className="zc-track-stage-card__head">
                  <strong>{latestEvent.statusLabel}</strong>
                  <time dateTime={latestEvent.timestamp} className="zc-tabular">
                    {formatTimestamp(latestEvent.timestamp)}
                  </time>
                </div>
                <p>{latestEvent.description}</p>
                {latestEvent.location && (
                  <p className="zc-track-event-loc">
                    <MapPin size={13} aria-hidden="true" />
                    <span>{latestEvent.location}</span>
                  </p>
                )}
              </div>
            ) : (
              honestNotice && (
                <div className="zc-alert zc-alert--info" role="status" style={{ marginTop: 18 }}>
                  {honestNotice}
                </div>
              )
            )}

            {/* Verified Carrier Scan Timeline (rendered ONLY when real carrier events exist) */}
            {events.length > 0 && (
              <div className="zc-track-events">
                <h3 className="zc-track-events__heading">Carrier Tracking History</h3>
                <ol className="zc-track-events__list" aria-label="Verified carrier tracking events">
                  {events.map((ev, index) => (
                    <li
                      key={ev.id}
                      className={`zc-track-event-item ${index === 0 ? 'zc-track-event-item--latest' : ''}`}
                    >
                      <span className="zc-track-event-item__dot" aria-hidden="true" />
                      <div className="zc-track-event-item__content">
                        <div className="zc-track-event-item__head">
                          <strong>{ev.description}</strong>
                          <time dateTime={ev.timestamp} className="zc-tabular">
                            {formatTimestamp(ev.timestamp)}
                          </time>
                        </div>
                        <div className="zc-track-event-item__meta">
                          <span>{ev.statusLabel}</span>
                          {ev.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{ev.location}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Carrier Info & Privacy Tile */}
            <div className="zc-track-carrier-grid">
              <div className="zc-track-info-tile">
                <span className="zc-label">Carrier Details</span>
                {hasTrackingNumber ? (
                  <div className="zc-track-carrier-row">
                    <div>
                      <strong>{carrierName || 'Assigned Carrier'}</strong>
                      <div className="zc-tabular" style={{ fontSize: '0.88rem', color: 'var(--zc-muted)' }}>
                        {tracking.trackingNumber}
                      </div>
                    </div>
                    {isSafeHttpsUrl(tracking.carrier?.trackingUrl) && (
                      <a
                        href={tracking.carrier!.trackingUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                      >
                        Track on {carrierName || 'Carrier'}
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: '4px 0 0', color: 'var(--zc-muted)', fontSize: '0.9rem' }}>
                    {TRACKING_PENDING_ASSIGNMENT_MESSAGE}
                  </p>
                )}
              </div>

              <div className="zc-track-info-tile">
                <span className="zc-label">Privacy &amp; Verification</span>
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--zc-ink)' }}>
                  Only verified shipment status and carrier scan events are displayed here.
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                  Customer email, phone number, street address, and payment details are never shown on public tracking lookups.
                </p>
              </div>
            </div>

            <div className="zc-track-history-toggle">
              <span style={{ fontSize: '0.82rem', color: 'var(--zc-muted)' }}>
                Order status: <strong>{tracking.orderStatus}</strong>
              </span>
              <button
                type="button"
                className="zc-btn zc-btn--text zc-btn--sm"
                onClick={onContactSupport}
              >
                Need help with this shipment?
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
