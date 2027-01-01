import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  PackageSearch,
  Pause,
  Play,
  Receipt,
  RefreshCw,
  Share2,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { storefrontApi } from '../lib/api';
import type { OrderTrackingStep, PublicOrderTracking } from '../types/store';

interface OrderTrackingViewProps {
  initialTrackingId?: string;
  onBackToStore: () => void;
  onContactSupport: () => void;
  onUpdateUrlTrackingId?: (trackingId: string) => void;
}

const POLL_INTERVAL_MS = 10_000;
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

function formatTimestamp(iso: string | null): string {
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

function formatTimeOnly(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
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

function StepIcon({ step }: { step: OrderTrackingStep }) {
  if (step.state === 'complete') return <Check size={16} strokeWidth={2.4} />;
  if (step.state === 'halted') return <AlertCircle size={16} strokeWidth={2.1} />;
  switch (step.key) {
    case 'shipped':
      return <Truck size={15} strokeWidth={1.9} />;
    case 'delivered':
      return <MapPin size={15} strokeWidth={1.9} />;
    case 'processing':
      return <Package size={15} strokeWidth={1.9} />;
    case 'paid':
      return <Receipt size={15} strokeWidth={1.9} />;
    default:
      return <ShoppingBag size={15} strokeWidth={1.9} />;
  }
}

export function OrderTrackingView({
  initialTrackingId = '',
  onBackToStore,
  onContactSupport,
  onUpdateUrlTrackingId,
}: OrderTrackingViewProps) {
  const [trackingInput, setTrackingInput] = useState(initialTrackingId);
  const [activeQuery, setActiveQuery] = useState(initialTrackingId.trim().toUpperCase());
  const [tracking, setTracking] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState(Boolean(initialTrackingId.trim()));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : loadRecentIds(),
  );

  const isFetchingRef = useRef(false);

  const fetchProgress = useCallback(
    async (queryId: string, opts?: { background?: boolean }) => {
      const clean = queryId.trim().replace(/\s+/g, '').toUpperCase();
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
              : 'Unable to find shipment progress for that Tracking ID.',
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
    const clean = initialTrackingId.trim().replace(/\s+/g, '').toUpperCase();
    if (clean) {
      setTrackingInput(clean);
      void fetchProgress(clean);
    }
  }, [initialTrackingId, fetchProgress]);

  const isTerminal = useMemo(() => {
    if (!tracking) return false;
    return (
      tracking.orderStatus === 'Delivered' ||
      tracking.orderStatus === 'Cancelled' ||
      tracking.orderStatus === 'Refunded'
    );
  }, [tracking]);

  useEffect(() => {
    if (!tracking || !activeQuery || !liveEnabled || isTerminal) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchProgress(activeQuery, { background: true });
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [tracking, activeQuery, liveEnabled, isTerminal, fetchProgress]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = trackingInput.trim().replace(/\s+/g, '').toUpperCase();
    if (clean.length < 6) {
      setError('Please enter your complete Tracking ID or Order Number (e.g., ZC-26-...).');
      return;
    }
    setLiveEnabled(true);
    await fetchProgress(clean);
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

  const activeStage = useMemo(() => {
    if (!tracking || tracking.timeline.length === 0) return null;
    return (
      tracking.timeline.find((s) => s.state === 'current' || s.state === 'halted') ??
      tracking.timeline[tracking.timeline.length - 1]
    );
  }, [tracking]);

  const isLivePolling = Boolean(tracking && liveEnabled && !isTerminal);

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
          <p className="zc-eyebrow">Real-Time US Fulfillment</p>
          <h1 className="zc-heading zc-track-page__title">Track Your Order</h1>
          <p className="zc-track-page__lead">
            Enter only your Tracking ID or Zebra Creation Order Number to view live packaging,
            carrier dispatch, and delivery progress.
          </p>
        </div>

        <form className="zc-card-panel zc-track-search" onSubmit={handleSubmit}>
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
                onChange={(e) => setTrackingInput(e.target.value.toUpperCase())}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button type="submit" className="zc-btn" disabled={loading || !trackingInput.trim()}>
              {loading ? 'Checking...' : 'Track Progress'}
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
                    setLiveEnabled(true);
                    void fetchProgress(id);
                  }}
                >
                  {id}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="zc-alert zc-alert--error" style={{ marginTop: 14, marginBottom: 0 }} role="alert">
              {error}
            </div>
          )}
        </form>

        {loading && !tracking && (
          <div className="zc-card-panel zc-track-loading" role="status">
            <RefreshCw size={20} className="zc-spin" aria-hidden="true" />
            <span>Loading live fulfillment progress...</span>
          </div>
        )}

        {tracking && (
          <div className="zc-card-panel zc-track-result">
            {/* Live Polling Controls */}
            <div className="zc-track-livebar">
              <div className="zc-track-livebar__status">
                {isLivePolling && <span className="zc-live-dot" aria-hidden="true" />}
                <span>
                  {isTerminal
                    ? `Order ${tracking.orderStatus}`
                    : liveEnabled
                      ? 'Live updates active (every 10s)'
                      : 'Live updates paused'}
                </span>
                <span className="zc-track-livebar__time zc-tabular">
                  · Updated {formatTimeOnly(tracking.refreshedAt)}
                </span>
              </div>

              <div className="zc-track-livebar__actions">
                {!isTerminal && (
                  <button
                    type="button"
                    className="zc-track-tool-btn"
                    onClick={() => setLiveEnabled((prev) => !prev)}
                  >
                    {liveEnabled ? <Pause size={13} /> : <Play size={13} />}
                    {liveEnabled ? 'Pause Live' : 'Resume Live'}
                  </button>
                )}
                <button
                  type="button"
                  className="zc-track-tool-btn"
                  onClick={() => void fetchProgress(activeQuery || tracking.orderNumber, { background: true })}
                  disabled={refreshing}
                >
                  <RefreshCw size={13} className={refreshing ? 'zc-spin' : ''} />
                  {refreshing ? 'Syncing...' : 'Refresh Now'}
                </button>
                <button type="button" className="zc-track-tool-btn" onClick={handleShareLink}>
                  {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
                  {copiedLink ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>
            </div>

            {/* Identity & Destination Header */}
            <div className="zc-track-result__top">
              <div>
                <p className="zc-eyebrow">Shipment Progress</p>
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
                  {tracking.itemCount === 1 ? 'item' : 'items'} · Destination:{' '}
                  <strong>
                    {tracking.destination.city}, {tracking.destination.state}, US
                  </strong>
                </p>
              </div>

              <div className="zc-track-result__status-box">
                <span
                  className={`zc-status zc-status--${tracking.orderStatus.toLowerCase()}`}
                >
                  {tracking.orderStatus}
                </span>
                <span className="zc-track-result__eta">{tracking.estimatedWindow}</span>
              </div>
            </div>

            {/* Horizontal Progress Stepper */}
            <ol className="zc-track-stepper" aria-label="Order progress stages">
              {tracking.timeline.map((step) => (
                <li
                  key={step.key}
                  className={`zc-track-step zc-track-step--${step.state}`}
                >
                  <div className="zc-track-step__node" aria-hidden="true">
                    <StepIcon step={step} />
                  </div>
                  <div className="zc-track-step__label">{step.label}</div>
                </li>
              ))}
            </ol>

            {/* Focused Active Stage Card */}
            {activeStage && (
              <div
                className={`zc-track-stage-card ${activeStage.state === 'halted' ? 'zc-track-stage-card--halted' : ''}`}
              >
                <div className="zc-track-stage-card__head">
                  <strong>{activeStage.label}</strong>
                  {activeStage.timestamp && (
                    <time dateTime={activeStage.timestamp} className="zc-tabular">
                      {formatTimestamp(activeStage.timestamp)}
                    </time>
                  )}
                </div>
                <p>{activeStage.description}</p>
              </div>
            )}

            {/* Carrier & Tracking Number Card */}
            <div className="zc-track-carrier-grid">
              <div className="zc-track-info-tile">
                <span className="zc-label">US Carrier Dispatch</span>
                {tracking.trackingNumber ? (
                  <div className="zc-track-carrier-row">
                    <div>
                      <strong>{tracking.carrier?.name || 'US Carrier'}</strong>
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
                        Track on {tracking.carrier!.name}
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: '4px 0 0', color: 'var(--zc-muted)', fontSize: '0.9rem' }}>
                    Carrier tracking label will appear here once dispatched. Live updates remain active automatically.
                  </p>
                )}
              </div>

              <div className="zc-track-info-tile">
                <span className="zc-label">Payment &amp; Privacy</span>
                <p style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                  Payment status: <strong style={{ textTransform: 'capitalize' }}>{tracking.paymentStatus}</strong>
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                  Personal contact &amp; street details stay hidden on Tracking-ID lookups.
                </p>
              </div>
            </div>

            {/* Expandable Full Event Log */}
            <div className="zc-track-history-toggle">
              <button
                type="button"
                className="zc-btn zc-btn--text zc-btn--sm"
                onClick={() => setShowAllSteps((prev) => !prev)}
                aria-expanded={showAllSteps}
              >
                {showAllSteps ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                <span>{showAllSteps ? 'Hide Stage History' : 'View All Stage Details'}</span>
              </button>

              <button
                type="button"
                className="zc-btn zc-btn--text zc-btn--sm"
                onClick={onContactSupport}
              >
                Need help with this shipment?
              </button>
            </div>

            {showAllSteps && (
              <div className="zc-track-history-list">
                {tracking.timeline.map((step) => (
                  <div key={step.key} className="zc-track-history-item">
                    <div className="zc-track-history-item__title">
                      <strong>{step.label}</strong>
                      {step.timestamp && (
                        <time dateTime={step.timestamp} className="zc-tabular">
                          {formatTimestamp(step.timestamp)}
                        </time>
                      )}
                    </div>
                    <p>{step.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
