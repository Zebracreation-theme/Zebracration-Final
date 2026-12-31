import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, LogOut, Package, RefreshCw, Search } from 'lucide-react';
import { customerApi, setCustomerToken, storefrontApi } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import { OrderTrackingModal } from './OrderTrackingModal';
import type {
  CustomerOrderSummary,
  CustomerUser,
  OrderTrackingDetails,
} from '../types/store';

interface CustomerAccountViewProps {
  supabaseConfigured: boolean;
  customerUser: CustomerUser | null;
  onCustomerAuthChange: (user: CustomerUser | null) => void;
  onNavigateContact: () => void;
  onNavigateShop: () => void;
  prefillOrderNumber?: string;
}

interface RecentLookupEntry {
  orderNumber: string;
  email: string;
  orderStatus: string;
  destination: string;
  totalAmount: number;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function CustomerAccountView({
  supabaseConfigured,
  customerUser,
  onCustomerAuthChange,
  onNavigateContact,
  onNavigateShop,
  prefillOrderNumber = '',
}: CustomerAccountViewProps) {
  // Instant Order Lookup (available for both guest and signed-in customers)
  const [lookupNumber, setLookupNumber] = useState(prefillOrderNumber);
  const [lookupEmail, setLookupEmail] = useState(customerUser?.email ?? '');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [recentLookups, setRecentLookups] = useState<RecentLookupEntry[]>([]);

  // Saved Account Auth & Orders (Supabase Auth when configured)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState(customerUser?.fullName ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  // Order Tracking Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTracking, setActiveTracking] = useState<OrderTrackingDetails | null>(null);
  const [refreshSource, setRefreshSource] = useState<
    | { mode: 'lookup'; orderNumber: string; email: string }
    | { mode: 'owner'; orderNumber: string }
    | null
  >(null);

  useEffect(() => {
    if (prefillOrderNumber) setLookupNumber(prefillOrderNumber);
  }, [prefillOrderNumber]);

  useEffect(() => {
    setProfileNameDraft(customerUser?.fullName ?? '');
    if (customerUser?.email && !lookupEmail) {
      setLookupEmail(customerUser.email);
    }
  }, [customerUser, lookupEmail]);

  const loadCustomerOrders = useCallback(async () => {
    if (!customerUser || !supabaseConfigured) return;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await customerApi.getOrders();
      setOrders(res.orders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load your orders.';
      setOrdersError(msg);
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
        setCustomerToken(null);
        onCustomerAuthChange(null);
      }
    } finally {
      setOrdersLoading(false);
    }
  }, [customerUser, supabaseConfigured, onCustomerAuthChange]);

  useEffect(() => {
    if (customerUser && supabaseConfigured) {
      void loadCustomerOrders();
    } else {
      setOrders([]);
    }
  }, [customerUser, supabaseConfigured, loadCustomerOrders]);

  const openGuestTracking = async (orderNumber: string, email: string) => {
    const cleanNum = orderNumber.trim().toUpperCase();
    const cleanEmail = email.trim().toLowerCase();
    setLookupLoading(true);
    setLookupError(null);
    try {
      const { tracking } = await storefrontApi.lookupOrder(cleanNum, cleanEmail);
      setActiveTracking(tracking);
      setRefreshSource({ mode: 'lookup', orderNumber: cleanNum, email: cleanEmail });
      setModalOpen(true);
      setRecentLookups((prev) => {
        const filtered = prev.filter((item) => item.orderNumber !== tracking.orderNumber);
        return [
          {
            orderNumber: tracking.orderNumber,
            email: cleanEmail,
            orderStatus: tracking.orderStatus,
            destination: `${tracking.destination.city}, ${tracking.destination.state}`,
            totalAmount: tracking.totalAmount,
          },
          ...filtered,
        ].slice(0, 5);
      });
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to find that order.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    void openGuestTracking(lookupNumber, lookupEmail);
  };

  const handleOpenOwnerTracking = async (orderNumber: string) => {
    setOrdersError(null);
    try {
      const { tracking } = await customerApi.trackOrder(orderNumber);
      setActiveTracking(tracking);
      setRefreshSource({ mode: 'owner', orderNumber });
      setModalOpen(true);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to load tracking details.');
    }
  };

  const handleRefreshTracking = useCallback(async (): Promise<OrderTrackingDetails> => {
    if (!refreshSource) {
      throw new Error('No active order selected.');
    }
    if (refreshSource.mode === 'owner') {
      const { tracking } = await customerApi.trackOrder(refreshSource.orderNumber);
      setOrders((prev) =>
        prev.map((o) =>
          o.orderNumber === tracking.orderNumber
            ? {
                ...o,
                orderStatus: tracking.orderStatus,
                paymentStatus: tracking.paymentStatus,
                trackingNumber: tracking.trackingNumber,
                updatedAt: tracking.updatedAt,
              }
            : o,
        ),
      );
      return tracking;
    }
    const { tracking } = await storefrontApi.lookupOrder(
      refreshSource.orderNumber,
      refreshSource.email,
    );
    setRecentLookups((prev) =>
      prev.map((item) =>
        item.orderNumber === tracking.orderNumber
          ? { ...item, orderStatus: tracking.orderStatus }
          : item,
      ),
    );
    return tracking;
  }, [refreshSource]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        const res = await customerApi.signup({
          fullName: authName.trim(),
          email: authEmail.trim(),
          password: authPassword,
        });
        if (res.token && res.user) {
          setCustomerToken(res.token);
          onCustomerAuthChange(res.user);
          setAuthPassword('');
        } else {
          setAuthInfo('Check your inbox to verify your email address before signing in.');
          setAuthMode('login');
          setAuthPassword('');
        }
      } else {
        const res = await customerApi.login(authEmail.trim(), authPassword);
        setCustomerToken(res.token);
        onCustomerAuthChange(res.user);
        setAuthPassword('');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = () => {
    setCustomerToken(null);
    onCustomerAuthChange(null);
    setOrders([]);
    setModalOpen(false);
    setActiveTracking(null);
    setRefreshSource(null);
  };

  const handleSaveProfileName = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerUser || profileNameDraft.trim().length < 2) return;
    setProfileSaving(true);
    setProfileMsg(null);
    setOrdersError(null);
    try {
      const res = await customerApi.updateProfile(profileNameDraft.trim());
      onCustomerAuthChange(res.user);
      setProfileMsg('Profile name updated.');
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <section className="zc-section zc-scheme-paper">
      <div className="zc-container" style={{ maxWidth: 1120 }}>
        <div className="zc-account-head">
          <div>
            <p className="zc-eyebrow">Customer Account</p>
            <h1 className="zc-heading zc-account-title">Orders &amp; Live Tracking</h1>
            <p className="zc-account-desc">
              Check real-time fulfillment status, carrier tracking numbers, and itemized US delivery
              receipts at any time.
            </p>
          </div>
          {customerUser && (
            <button type="button" className="zc-btn zc-btn--outline zc-btn--sm" onClick={handleSignOut}>
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        <div className="zc-account-grid">
          {/* Primary Column: Saved Account / Order History */}
          <div className="zc-card-panel">
            {customerUser ? (
              <>
                <div className="zc-account-panel-head">
                  <div>
                    <h2 className="zc-heading" style={{ fontSize: '1.55rem' }}>
                      Order History
                    </h2>
                    <p className="zc-track-note" style={{ marginTop: 4 }}>
                      Signed in as{' '}
                      <strong>
                        {customerUser.fullName ? `${customerUser.fullName} (${customerUser.email})` : customerUser.email}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="zc-btn zc-btn--secondary zc-btn--sm"
                    disabled={ordersLoading}
                    onClick={() => void loadCustomerOrders()}
                  >
                    <RefreshCw size={14} className={ordersLoading ? 'zc-spin' : undefined} />
                    <span>Refresh</span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => void handleSaveProfileName(e)}
                  style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}
                >
                  <input
                    type="text"
                    className="zc-input"
                    aria-label="Account display name"
                    placeholder="Your full name"
                    minLength={2}
                    maxLength={120}
                    style={{ flex: '1 1 200px' }}
                    value={profileNameDraft}
                    onChange={(e) => setProfileNameDraft(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="zc-btn zc-btn--secondary zc-btn--sm"
                    disabled={profileSaving || profileNameDraft.trim().length < 2}
                  >
                    {profileSaving ? 'Saving...' : 'Save Name'}
                  </button>
                  {profileMsg && (
                    <span style={{ fontSize: '0.82rem', color: 'var(--zc-primary)', fontWeight: 600 }}>
                      {profileMsg}
                    </span>
                  )}
                </form>

                {ordersError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {ordersError}
                  </div>
                )}

                {ordersLoading && orders.length === 0 ? (
                  <p className="zc-track-note" style={{ padding: '24px 0' }}>
                    Loading your orders...
                  </p>
                ) : orders.length === 0 ? (
                  <div className="zc-account-empty">
                    <Package size={28} strokeWidth={1.5} style={{ color: 'var(--zc-primary)' }} />
                    <h3>No orders linked to this account yet</h3>
                    <p>
                      Orders placed while signed in appear here automatically. If you checked out as
                      a guest, use Track an Order on the right.
                    </p>
                    <button type="button" className="zc-btn zc-btn--sm" onClick={onNavigateShop}>
                      Browse Collection
                    </button>
                  </div>
                ) : (
                  <div className="zc-order-list">
                    {orders.map((order) => (
                      <article key={order.id} className="zc-order-row">
                        <div className="zc-order-row__media">
                          {order.previewImage ? (
                            <img
                              src={order.previewImage}
                              alt={order.previewTitle}
                              referrerPolicy="no-referrer"
                              className="zc-order-row__img"
                            />
                          ) : (
                            <div className="zc-track-item__fallback" aria-hidden="true">
                              <Package size={18} strokeWidth={1.5} />
                            </div>
                          )}
                        </div>
                        <div className="zc-order-row__info">
                          <div className="zc-order-row__num zc-tabular">{order.orderNumber}</div>
                          <div className="zc-order-row__meta">
                            <span>{order.orderStatus}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDate(order.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="zc-tabular">{formatUsd(order.totalAmount)}</span>
                          </div>
                          <div className="zc-order-row__sub">
                            {order.destinationCity}, {order.destinationState}
                            {order.trackingNumber ? ` · Tracking ${order.trackingNumber}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="zc-btn zc-btn--secondary zc-btn--sm"
                          onClick={() => void handleOpenOwnerTracking(order.orderNumber)}
                        >
                          <span>Track Order</span>
                          <ArrowRight size={14} />
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : supabaseConfigured ? (
              <>
                <div className="zc-account-panel-head">
                  <h2 className="zc-heading" style={{ fontSize: '1.55rem' }}>
                    {authMode === 'login' ? 'Sign In' : 'Create Account'}
                  </h2>
                  <div className="zc-sg-units" role="tablist" aria-label="Account access mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'login'}
                      className={`zc-sg-unit-btn ${authMode === 'login' ? 'zc-sg-unit-btn--active' : ''}`}
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError(null);
                      }}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'signup'}
                      className={`zc-sg-unit-btn ${authMode === 'signup' ? 'zc-sg-unit-btn--active' : ''}`}
                      onClick={() => {
                        setAuthMode('signup');
                        setAuthError(null);
                      }}
                    >
                      Sign Up
                    </button>
                  </div>
                </div>

                <p className="zc-track-note" style={{ marginBottom: 18 }}>
                  {authMode === 'login'
                    ? 'Sign in to view all orders linked to your Zebra Creation account.'
                    : 'Create an account to save future US orders and track fulfillment in one place.'}
                </p>

                {authError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {authError}
                  </div>
                )}
                {authInfo && (
                  <div className="zc-alert zc-alert--ok" role="status">
                    {authInfo}
                  </div>
                )}

                <form onSubmit={(e) => void handleAuthSubmit(e)} className="zc-account-form">
                  {authMode === 'signup' && (
                    <div className="zc-field">
                      <label htmlFor="zc-cust-name" className="zc-label">
                        Full Name
                      </label>
                      <input
                        id="zc-cust-name"
                        type="text"
                        required
                        className="zc-input"
                        placeholder="Jane Doe"
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="zc-field">
                    <label htmlFor="zc-cust-email" className="zc-label">
                      Email Address
                    </label>
                    <input
                      id="zc-cust-email"
                      type="email"
                      required
                      autoComplete="email"
                      className="zc-input"
                      placeholder="you@example.com"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                    />
                  </div>
                  <div className="zc-field">
                    <label htmlFor="zc-cust-password" className="zc-label">
                      Password
                    </label>
                    <input
                      id="zc-cust-password"
                      type="password"
                      required
                      minLength={authMode === 'signup' ? 8 : 1}
                      autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                      className="zc-input"
                      placeholder={authMode === 'signup' ? 'At least 8 characters' : 'Your password'}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="zc-btn zc-btn--full" disabled={authSubmitting}>
                    {authSubmitting
                      ? 'Please wait...'
                      : authMode === 'login'
                        ? 'Sign In to Account'
                        : 'Create Account'}
                  </button>
                </form>
              </>
            ) : (
              <div className="zc-account-empty" style={{ alignItems: 'flex-start', textAlign: 'left' }}>
                <p className="zc-eyebrow">Guest Order Access</p>
                <h2 className="zc-heading" style={{ fontSize: '1.6rem', marginTop: 4 }}>
                  No account needed to track
                </h2>
                <p style={{ maxWidth: 460 }}>
                  Enter your order number and checkout email in the lookup panel to open the
                  interactive fulfillment tracker with live status updates.
                </p>
                <p className="zc-track-note">
                  Saved account sign-in and persistent order history activate automatically once
                  Supabase Auth is configured for this environment.
                </p>
                <button type="button" className="zc-btn zc-btn--outline zc-btn--sm" onClick={onNavigateShop}>
                  Continue Shopping
                </button>
              </div>
            )}
          </div>

          {/* Secondary Column: Instant Order Lookup (Always Active) */}
          <div className="zc-card-panel zc-card-panel--lilac">
            <h2 className="zc-heading" style={{ fontSize: '1.55rem', marginBottom: 6 }}>
              Track an Order
            </h2>
            <p className="zc-track-note" style={{ marginBottom: 18 }}>
              Enter the order number from your confirmation screen along with the email used at
              checkout.
            </p>

            {lookupError && (
              <div className="zc-alert zc-alert--error" role="alert">
                {lookupError}
              </div>
            )}

            <form onSubmit={handleLookupSubmit} className="zc-account-form">
              <div className="zc-field">
                <label htmlFor="zc-track-order-num" className="zc-label">
                  Order Number
                </label>
                <input
                  id="zc-track-order-num"
                  type="text"
                  required
                  className="zc-input zc-tabular"
                  placeholder="ZC-26123456"
                  value={lookupNumber}
                  onChange={(e) => setLookupNumber(e.target.value)}
                />
              </div>
              <div className="zc-field">
                <label htmlFor="zc-track-order-email" className="zc-label">
                  Checkout Email
                </label>
                <input
                  id="zc-track-order-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="zc-input"
                  placeholder="you@example.com"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                />
              </div>
              <button type="submit" className="zc-btn zc-btn--full" disabled={lookupLoading}>
                <Search size={16} />
                <span>{lookupLoading ? 'Checking Status...' : 'Track Order Status'}</span>
              </button>
            </form>

            {recentLookups.length > 0 && (
              <div className="zc-recent-lookups">
                <p className="zc-caption" style={{ marginBottom: 10 }}>
                  Viewed This Session
                </p>
                <div className="zc-recent-list">
                  {recentLookups.map((item) => (
                    <button
                      key={item.orderNumber}
                      type="button"
                      className="zc-recent-btn"
                      onClick={() => void openGuestTracking(item.orderNumber, item.email)}
                    >
                      <div>
                        <strong className="zc-tabular">{item.orderNumber}</strong>
                        <span className="zc-recent-btn__meta">
                          {item.orderStatus} · {item.destination}
                        </span>
                      </div>
                      <span className="zc-tabular" style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                        {formatUsd(item.totalAmount)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <OrderTrackingModal
        open={modalOpen}
        initialTracking={activeTracking}
        onRefresh={handleRefreshTracking}
        onClose={() => setModalOpen(false)}
        onContactSupport={onNavigateContact}
      />
    </section>
  );
}
