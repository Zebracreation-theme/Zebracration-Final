import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Pause,
  Play,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import { formatUsd } from '../lib/usStates';
import type { OrderTrackingDetails, OrderTrackingStep } from '../types/store';

type TrackingTab = 'timeline' | 'items' | 'receipt';

interface OrderTrackingModalProps {
  open: boolean;
  initialTracking: OrderTrackingDetails | null;
  onRefresh: () => Promise<OrderTrackingDetails>;
  onClose: () => void;
  onContactSupport: () => void;
}

const POLL_INTERVAL_MS = 10_000;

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

function formatDateOnly(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

function TrackingItemThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="zc-track-item__fallback" aria-hidden="true">
        <Package size={18} strokeWidth={1.5} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className="zc-track-item__img"
      onError={() => setFailed(true)}
    />
  );
}

export function OrderTrackingModal({
  open,
  initialTracking,
  onRefresh,
  onClose,
  onContactSupport,
}: OrderTrackingModalProps) {
  const [tracking, setTracking] = useState<OrderTrackingDetails | null>(initialTracking);
  const [activeTab, setActiveTab] = useState<TrackingTab>('timeline');
  const [selectedStepKey, setSelectedStepKey] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [statusChangedNote, setStatusChangedNote] = useState<string | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !initialTracking) return;
    setTracking(initialTracking);
    setActiveTab('timeline');
    setRefreshError(null);
    setStatusChangedNote(null);
    const currentStep =
      initialTracking.timeline.find((s) => s.state === 'current' || s.state === 'halted') ??
      initialTracking.timeline[initialTracking.timeline.length - 1];
    setSelectedStepKey(currentStep?.key ?? null);
  }, [open, initialTracking]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const performRefresh = useCallback(
    async (manual = false) => {
      if (!open) return;
      if (manual) setRefreshError(null);
      setRefreshing(true);
      try {
        const next = await onRefresh();
        setTracking((prev) => {
          if (
            prev &&
            (prev.orderStatus !== next.orderStatus ||
              prev.trackingNumber !== next.trackingNumber ||
              prev.paymentStatus !== next.paymentStatus)
          ) {
            setStatusChangedNote(
              prev.orderStatus !== next.orderStatus
                ? `Status updated to ${next.orderStatus}.`
                : prev.trackingNumber !== next.trackingNumber && next.trackingNumber
                  ? `Tracking number added: ${next.trackingNumber}.`
                  : `Payment status updated to ${next.paymentStatus}.`,
            );
            const updatedStep =
              next.timeline.find((s) => s.state === 'current' || s.state === 'halted') ??
              next.timeline[next.timeline.length - 1];
            if (updatedStep) setSelectedStepKey(updatedStep.key);
          }
          return next;
        });
        setRefreshError(null);
      } catch (err) {
        if (manual) {
          setRefreshError(err instanceof Error ? err.message : 'Unable to refresh order status.');
        } else {
          setRefreshError('Live refresh paused due to a connection issue.');
        }
      } finally {
        setRefreshing(false);
      }
    },
    [open, onRefresh],
  );

  // Stop automatic polling once order reaches a final state
  const isTerminalState =
    tracking?.orderStatus === 'Delivered' ||
    tracking?.orderStatus === 'Cancelled' ||
    tracking?.orderStatus === 'Refunded';

  useEffect(() => {
    if (!open || !liveEnabled || isTerminalState) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void performRefresh(false);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [open, liveEnabled, isTerminalState, performRefresh]);

  const activeStep = useMemo(() => {
    if (!tracking) return null;
    return (
      tracking.timeline.find((s) => s.key === selectedStepKey) ??
      tracking.timeline.find((s) => s.state === 'current' || s.state === 'halted') ??
      tracking.timeline[0] ??
      null
    );
  }, [tracking, selectedStepKey]);

  const itemCount = useMemo(
    () => tracking?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0,
    [tracking],
  );

  const handleCopyTracking = async () => {
    if (!tracking?.trackingNumber) return;
    try {
      await navigator.clipboard.writeText(tracking.trackingNumber);
      setCopiedTracking(true);
      window.setTimeout(() => setCopiedTracking(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  if (!open || !tracking) return null;

  const isHalted = tracking.orderStatus === 'Cancelled' || tracking.orderStatus === 'Refunded';
  const completeCount = tracking.timeline.filter((s) => s.state === 'complete').length;
  const currentIdx = tracking.timeline.findIndex((s) => s.state === 'current');
  const progressRatio = isHalted
    ? 0
    : tracking.orderStatus === 'Delivered'
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            ((currentIdx >= 0 ? currentIdx : completeCount) /
              Math.max(1, tracking.timeline.length - 1)) *
              100,
          ),
        );

  return (
    <div className="zc-backdrop zc-backdrop--center zc-sg-backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="zc-track-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zc-track-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="zc-track-header">
          <div style={{ minWidth: 0 }}>
            <p className="zc-eyebrow">Order Fulfillment</p>
            <h2 id="zc-track-modal-title" className="zc-heading zc-track-title zc-tabular">
              {tracking.orderNumber}
            </h2>
            <p className="zc-track-meta">
              <span>{tracking.orderStatus}</span>
              <span aria-hidden="true">·</span>
              <span>Placed {formatDateOnly(tracking.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {tracking.destination.city}, {tracking.destination.state}
              </span>
              <span aria-hidden="true">·</span>
              <span className="zc-tabular">{formatUsd(tracking.totalAmount)}</span>
            </p>
          </div>
          <button
            type="button"
            className="zc-icon-btn"
            aria-label="Close order tracking"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* Real-time status & controls bar */}
        <div className="zc-track-livebar">
          <div className="zc-track-livebar__status">
            {!isTerminalState && liveEnabled && !refreshError ? (
              <span className="zc-live-dot" aria-hidden="true" />
            ) : null}
            <span>
              {isTerminalState
                ? `Final status: ${tracking.orderStatus}`
                : liveEnabled
                  ? `Live updates every 10s · Last checked ${formatTimeOnly(tracking.refreshedAt)}`
                  : `Auto-refresh paused · Last checked ${formatTimeOnly(tracking.refreshedAt)}`}
            </span>
          </div>
          <div className="zc-track-livebar__actions">
            {!isTerminalState && (
              <button
                type="button"
                className="zc-track-tool-btn"
                onClick={() => setLiveEnabled((prev) => !prev)}
                aria-label={liveEnabled ? 'Pause live updates' : 'Resume live updates'}
              >
                {liveEnabled ? <Pause size={13} /> : <Play size={13} />}
                <span>{liveEnabled ? 'Pause' : 'Resume'}</span>
              </button>
            )}
            <button
              type="button"
              className="zc-track-tool-btn"
              disabled={refreshing}
              onClick={() => void performRefresh(true)}
            >
              <RefreshCw size={13} className={refreshing ? 'zc-spin' : undefined} />
              <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="zc-track-body">
          {statusChangedNote && (
            <div className="zc-alert zc-alert--ok" role="status" style={{ marginBottom: 0 }}>
              {statusChangedNote}
            </div>
          )}
          {refreshError && (
            <div className="zc-alert zc-alert--error" role="alert" style={{ marginBottom: 0 }}>
              {refreshError}
            </div>
          )}

          {/* Segmented Tabs */}
          <div className="zc-track-tabs" role="tablist" aria-label="Order tracking sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'timeline'}
              className={`zc-track-tab ${activeTab === 'timeline' ? 'zc-track-tab--active' : ''}`}
              onClick={() => setActiveTab('timeline')}
            >
              Fulfillment Timeline
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'items'}
              className={`zc-track-tab ${activeTab === 'items' ? 'zc-track-tab--active' : ''}`}
              onClick={() => setActiveTab('items')}
            >
              Items ({itemCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'receipt'}
              className={`zc-track-tab ${activeTab === 'receipt' ? 'zc-track-tab--active' : ''}`}
              onClick={() => setActiveTab('receipt')}
            >
              Delivery &amp; Receipt
            </button>
          </div>

          {activeTab === 'timeline' && (
            <div className="zc-track-section">
              <div className="zc-track-summary-line">
                <div>
                  <span className="zc-track-summary-label">Order status</span>
                  <strong className="zc-track-summary-val">{tracking.orderStatus}</strong>
                </div>
                <div>
                  <span className="zc-track-summary-label">Carrier status</span>
                  <strong className="zc-track-summary-val">
                    {tracking.trackingStatusLabel || (tracking.trackingNumber ? 'Pending Carrier Scan' : 'Not Yet Assigned')}
                  </strong>
                </div>
                <div>
                  <span className="zc-track-summary-label">Payment</span>
                  <strong className="zc-track-summary-val" style={{ textTransform: 'capitalize' }}>
                    {tracking.paymentStatus} · {tracking.paymentMethod.toUpperCase()}
                  </strong>
                </div>
              </div>

              {tracking.trackingEstimatedDelivery && (
                <div className="zc-track-note">
                  Carrier estimated delivery: <strong>{formatDateOnly(tracking.trackingEstimatedDelivery)}</strong>
                </div>
              )}

              {/* Real verified carrier tracking events */}
              {(tracking.trackingEvents?.length ?? 0) > 0 ? (
                <div className="zc-track-events">
                  <ol className="zc-track-events__list" aria-label="Verified carrier tracking events">
                    {tracking.trackingEvents!.map((ev, index) => (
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
              ) : tracking.timeline.length > 0 ? (
                <>
                  <div className="zc-stepper" role="list" aria-label="Order fulfillment stages">
                    {!isHalted && (
                      <div className="zc-stepper__track" aria-hidden="true">
                        <div
                          className="zc-stepper__fill"
                          style={{ transform: `scaleX(${progressRatio / 100})` }}
                        />
                      </div>
                    )}
                    {tracking.timeline.map((step) => {
                      const isSelected = activeStep?.key === step.key;
                      return (
                        <button
                          key={step.key}
                          type="button"
                          role="listitem"
                          aria-current={step.state === 'current' ? 'step' : undefined}
                          aria-pressed={isSelected}
                          className={`zc-step zc-step--${step.state} ${isSelected ? 'zc-step--selected' : ''}`}
                          onClick={() => setSelectedStepKey(step.key)}
                        >
                          <span className="zc-step__node" aria-hidden="true">
                            <StepIcon step={step} />
                          </span>
                          <span className="zc-step__label">{step.label}</span>
                          <span className="zc-step__sub">
                            {step.timestamp
                              ? formatDateOnly(step.timestamp)
                              : step.state === 'current'
                                ? 'In progress'
                                : step.state === 'complete'
                                  ? 'Completed'
                                  : 'Upcoming'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeStep && (
                    <div className="zc-track-detail" role="region" aria-live="polite">
                      <div className="zc-track-detail__head">
                        <strong>{activeStep.label}</strong>
                        <span className="zc-track-detail__time zc-tabular">
                          {activeStep.timestamp ? formatTimestamp(activeStep.timestamp) : 'Pending'}
                        </span>
                      </div>
                      <p className="zc-track-detail__desc">{activeStep.description}</p>
                    </div>
                  )}
                </>
              ) : (
                <div className="zc-alert zc-alert--info" role="status" style={{ marginBottom: 0 }}>
                  {tracking.trackingMessage ||
                    (tracking.trackingNumber
                      ? 'Live tracking is currently unavailable. Please try again later.'
                      : 'Tracking information is not available yet. Your order has not been assigned a shipment tracking number.')}
                </div>
              )}

              {/* Carrier & Tracking Number */}
              {tracking.trackingNumber && (
                <div className="zc-carrier-bar">
                  <div>
                    <span className="zc-track-summary-label">
                      {tracking.trackingCarrierLabel || tracking.carrier?.name || 'Carrier'} tracking number
                    </span>
                    <code className="zc-carrier-code zc-tabular">{tracking.trackingNumber}</code>
                    {tracking.trackingLastSyncedAt && (
                      <div className="zc-track-note" style={{ marginTop: 4 }}>
                        Last synced {formatTimestamp(tracking.trackingLastSyncedAt)}
                      </div>
                    )}
                  </div>
                  <div className="zc-carrier-actions">
                    <button
                      type="button"
                      className="zc-btn zc-btn--secondary zc-btn--sm"
                      onClick={() => void handleCopyTracking()}
                    >
                      {copiedTracking ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedTracking ? 'Copied' : 'Copy'}</span>
                    </button>
                    {tracking.carrier?.trackingUrl && isSafeHttpsUrl(tracking.carrier.trackingUrl) && (
                      <a
                        href={tracking.carrier.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zc-btn zc-btn--sm"
                      >
                        <span>Track on {tracking.carrier.name}</span>
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'items' && (
            <div className="zc-track-items">
              {tracking.items.map((item) => (
                <div key={item.id} className="zc-track-item">
                  <TrackingItemThumb src={item.productImage} alt={item.productTitle} />
                  <div className="zc-track-item__info">
                    <div className="zc-track-item__title">{item.productTitle}</div>
                    <div className="zc-track-item__meta">
                      <span>{item.color}</span>
                      <span aria-hidden="true">·</span>
                      <span>Size {item.size}</span>
                      <span aria-hidden="true">·</span>
                      <span>Qty {item.quantity}</span>
                      <span aria-hidden="true">·</span>
                      <span className="zc-tabular">{item.sku}</span>
                    </div>
                  </div>
                  <div className="zc-track-item__price zc-tabular">
                    {formatUsd(item.lineTotal)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'receipt' && (
            <div className="zc-track-receipt-grid">
              <div className="zc-track-receipt-col">
                <h3 className="zc-track-subhead">Shipping Destination</h3>
                <p className="zc-track-address">
                  {tracking.destination.name && (
                    <>
                      <strong>{tracking.destination.name}</strong>
                      <br />
                    </>
                  )}
                  {tracking.destination.address && (
                    <>
                      {tracking.destination.address}
                      <br />
                    </>
                  )}
                  {tracking.destination.city}, {tracking.destination.state}
                  {tracking.destination.zip ? ` ${tracking.destination.zip}` : ''}
                  <br />
                  United States
                </p>
                <p className="zc-track-note" style={{ marginTop: 12 }}>
                  Payment method: <strong style={{ textTransform: 'uppercase' }}>{tracking.paymentMethod}</strong>
                  {' · '}
                  Status: <strong style={{ textTransform: 'capitalize' }}>{tracking.paymentStatus}</strong>
                </p>
                {!tracking.destination.address && (
                  <p className="zc-track-note" style={{ marginTop: 8 }}>
                    Full street address is hidden for privacy on guest order lookups.
                  </p>
                )}
              </div>

              <div className="zc-track-receipt-col">
                <h3 className="zc-track-subhead">Order Summary (USD)</h3>
                <div className="zc-summary-totals" style={{ borderTop: 0, paddingTop: 0 }}>
                  <div className="zc-summary-row">
                    <span>Subtotal</span>
                    <span className="zc-tabular">{formatUsd(tracking.subtotal)}</span>
                  </div>
                  {tracking.discountTotal > 0 && (
                    <div className="zc-summary-row" style={{ color: 'var(--zc-primary)' }}>
                      <span>Discounts</span>
                      <span className="zc-tabular">−{formatUsd(tracking.discountTotal)}</span>
                    </div>
                  )}
                  <div className="zc-summary-row">
                    <span>US Shipping</span>
                    <span className="zc-tabular">
                      {tracking.shippingAmount === 0 ? 'Free' : formatUsd(tracking.shippingAmount)}
                    </span>
                  </div>
                  <div className="zc-summary-row">
                    <span>Estimated Tax</span>
                    <span className="zc-tabular">{formatUsd(tracking.taxAmount)}</span>
                  </div>
                  <div className="zc-summary-row zc-summary-row--total">
                    <span>Total Paid</span>
                    <span className="zc-tabular">{formatUsd(tracking.totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="zc-track-footer">
          <span className="zc-track-footer__note zc-tabular">
            Updated {formatTimestamp(tracking.updatedAt)}
          </span>
          <div className="zc-track-footer__actions">
            <button
              type="button"
              className="zc-btn zc-btn--text"
              onClick={() => {
                onClose();
                onContactSupport();
              }}
            >
              Need help with this order?
            </button>
            <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
