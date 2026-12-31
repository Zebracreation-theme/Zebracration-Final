import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { customerApi, setCustomerToken, storefrontApi } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import { OrderTrackingModal } from './OrderTrackingModal';
import type {
  CustomerOrderSummary,
  CustomerUser,
  OrderTrackingDetails,
} from '../types/store';

type AuthMode = 'login' | 'signup' | 'magic-link' | 'forgot' | 'reset';

interface CustomerAccountViewProps {
  supabaseConfigured: boolean;
  supabaseAuthConfigured: boolean;
  initialTab?: AuthMode;
  authCallbackMessage?: string | null;
  onClearAuthCallbackMessage?: () => void;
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

function getApiErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const val = (err as { code?: unknown }).code;
    return typeof val === 'string' ? val : undefined;
  }
  return undefined;
}

export function CustomerAccountView({
  supabaseConfigured,
  supabaseAuthConfigured,
  initialTab,
  authCallbackMessage = null,
  onClearAuthCallbackMessage,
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

  // Supabase Email Auth state
  const [authMode, setAuthMode] = useState<AuthMode>(initialTab ?? 'login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState<string | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [recoveryCooldownSeconds, setRecoveryCooldownSeconds] = useState(0);
  const recoveryRequestInFlight = useRef(false);

  useEffect(() => {
    if (recoveryCooldownSeconds <= 0) return;
    const timeout = window.setTimeout(() => {
      setRecoveryCooldownSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [recoveryCooldownSeconds]);

  // Orders & Profile state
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
    if (initialTab) {
      setAuthMode(initialTab);
      setAuthError(null);
      if (initialTab !== 'magic-link') {
        setMagicLinkSent(false);
        setOtpCode('');
      }
    }
  }, [initialTab]);

  useEffect(() => {
    if (authCallbackMessage) {
      setAuthInfo(authCallbackMessage);
      setAuthError(null);
      onClearAuthCallbackMessage?.();
    }
  }, [authCallbackMessage, onClearAuthCallbackMessage]);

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
    if (customerUser && supabaseConfigured && authMode !== 'reset') {
      void loadCustomerOrders();
    } else if (!customerUser) {
      setOrders([]);
    }
  }, [customerUser, supabaseConfigured, authMode, loadCustomerOrders]);

  const switchMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setAuthError(null);
    setAuthInfo(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (nextMode !== 'magic-link') {
      setMagicLinkSent(false);
      setOtpCode('');
    }
    if (nextMode !== 'login' && nextMode !== 'signup') {
      setNeedsVerificationEmail(null);
    }
  };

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
    const isRecoveryRequest = authMode === 'forgot';
    if (
      isRecoveryRequest &&
      (recoveryRequestInFlight.current || recoveryCooldownSeconds > 0)
    ) {
      return;
    }
    if (isRecoveryRequest) recoveryRequestInFlight.current = true;
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);

    try {
      if (authMode === 'signup') {
        const cleanEmail = authEmail.trim().toLowerCase();
        const res = await customerApi.signup({
          fullName: authName.trim(),
          email: cleanEmail,
          password: authPassword,
        });
        if (res.token && res.user) {
          setCustomerToken(res.token);
          onCustomerAuthChange(res.user);
          setAuthPassword('');
          setNeedsVerificationEmail(null);
        } else {
          setAuthInfo(
            'Account created. Check your inbox and click the confirmation link to verify your email before signing in.',
          );
          setNeedsVerificationEmail(cleanEmail);
          setAuthMode('login');
          setAuthPassword('');
        }
      } else if (authMode === 'login') {
        const cleanEmail = authEmail.trim().toLowerCase();
        const res = await customerApi.login(cleanEmail, authPassword);
        setCustomerToken(res.token);
        onCustomerAuthChange(res.user);
        setAuthPassword('');
        setNeedsVerificationEmail(null);
      } else if (authMode === 'magic-link') {
        const cleanEmail = authEmail.trim().toLowerCase();
        if (!magicLinkSent) {
          const res = await customerApi.sendMagicLink(cleanEmail);
          setMagicLinkSent(true);
          setAuthInfo(
            res.message ||
              'We sent a sign-in link and 6-digit code to your email address. Enter the code below or click the link.',
          );
        } else {
          const cleanCode = otpCode.trim().replace(/\s+/g, '');
          const res = await customerApi.verifyOtp(cleanEmail, cleanCode);
          setCustomerToken(res.token);
          onCustomerAuthChange(res.user);
          setOtpCode('');
          setMagicLinkSent(false);
        }
      } else if (authMode === 'forgot') {
        const cleanEmail = authEmail.trim().toLowerCase();
        const res = await customerApi.forgotPassword(cleanEmail);
        setRecoveryCooldownSeconds(60);
        setAuthInfo(
          res.message ||
            'If an account exists for that email address, a password reset link has been sent.',
        );
      } else if (authMode === 'reset') {
        if (authPassword.length < 8) {
          setAuthError('Please choose a password with at least 8 characters.');
          return;
        }
        if (authPassword !== confirmPassword) {
          setAuthError('Passwords do not match.');
          return;
        }
        const res = await customerApi.updatePassword(authPassword);
        setAuthPassword('');
        setConfirmPassword('');
        setAuthInfo(res.message || 'Your password has been updated.');
        setAuthMode('login');
        if (window.location.pathname === '/reset-password') {
          window.history.replaceState(null, '', '/account');
        }
      }
    } catch (err) {
      const code = getApiErrorCode(err);
      const message = err instanceof Error ? err.message : 'Authentication failed.';
      const status = err && typeof err === 'object' && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 0;
      if (isRecoveryRequest && status === 429) {
        const retryAfter = err && typeof err === 'object' && 'retryAfterSeconds' in err
          ? Number((err as { retryAfterSeconds?: unknown }).retryAfterSeconds)
          : 0;
        setRecoveryCooldownSeconds(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60);
        setAuthError('Supabase is temporarily limiting password reset emails. Please wait for the countdown before trying again. The limit may remain active longer if the project email quota is exhausted.');
      } else {
        setAuthError(message);
      }
      if (code === 'email_not_confirmed') {
        setNeedsVerificationEmail(authEmail.trim().toLowerCase());
      }
    } finally {
      if (isRecoveryRequest) recoveryRequestInFlight.current = false;
      setAuthSubmitting(false);
    }
  };

  const handleResendVerification = async (targetEmail: string) => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!cleanEmail) return;
    setResendLoading(true);
    setAuthError(null);
    setAuthInfo(null);
    try {
      const res = await customerApi.resendVerification(cleanEmail);
      setAuthInfo(res.message || 'A fresh verification email has been sent.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleSignOut = () => {
    void customerApi.logout().catch(() => undefined);
    setCustomerToken(null);
    onCustomerAuthChange(null);
    setOrders([]);
    setModalOpen(false);
    setActiveTracking(null);
    setRefreshSource(null);
    setAuthInfo(null);
    setAuthError(null);
    setAuthMode('login');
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

  const showResetForm = authMode === 'reset';
  const showSignedInAccount = Boolean(customerUser && !showResetForm);

  const authHeading =
    authMode === 'signup'
      ? 'Create Your Account'
      : authMode === 'magic-link'
        ? 'Sign In with Email Code'
        : authMode === 'forgot'
          ? 'Reset Your Password'
          : authMode === 'reset'
            ? 'Set a New Password'
            : 'Welcome Back';

  const authSubtitle =
    authMode === 'signup'
      ? 'Create your Zebra Creation account with your email address to save orders and track US fulfillment.'
      : authMode === 'magic-link'
        ? 'Receive a one-time sign-in link and 6-digit verification code directly in your inbox—no password needed.'
        : authMode === 'forgot'
          ? 'Enter your account email and we will send you a secure link to choose a new password.'
          : authMode === 'reset'
            ? 'Enter and confirm your new password below. Use at least 8 characters.'
            : 'Sign in with your email and password to view saved orders and manage your Zebra Creation account.';

  return (
    <section className="zc-section zc-scheme-paper">
      <div className="zc-container" style={{ maxWidth: 1120 }}>
        <div className="zc-account-head">
          <div>
            <p className="zc-eyebrow">
              {showSignedInAccount ? 'Customer Account' : 'Email Account Access'}
            </p>
            <h1 className="zc-heading zc-account-title">
              {showSignedInAccount ? 'Orders & Live Tracking' : 'Sign In & Order Tracking'}
            </h1>
            <p className="zc-account-desc">
              {showSignedInAccount
                ? 'View your account details, check real-time fulfillment status, and open itemized US delivery receipts.'
                : 'Sign in with Supabase Email Auth for saved order history, or look up any guest order instantly.'}
            </p>
          </div>
          {customerUser && (
            <button
              type="button"
              className="zc-btn zc-btn--outline zc-btn--sm"
              onClick={handleSignOut}
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        <div className="zc-account-grid">
          {/* Primary Column: Auth Forms OR Signed-In Account */}
          <div className="zc-card-panel">
            {showSignedInAccount && customerUser ? (
              <>
                <div className="zc-account-panel-head">
                  <div>
                    <h2 className="zc-heading" style={{ fontSize: '1.55rem' }}>
                      Order History
                    </h2>
                    <div className="zc-account-identity">
                      <span className="zc-track-note">
                        Signed in as{' '}
                        <strong>
                          {customerUser.fullName
                            ? `${customerUser.fullName} (${customerUser.email})`
                            : customerUser.email}
                        </strong>
                      </span>
                      {customerUser.emailVerified !== undefined && (
                        <span
                          className={
                            customerUser.emailVerified
                              ? 'zc-verify-state zc-verify-state--ok'
                              : 'zc-verify-state zc-verify-state--pending'
                          }
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>
                            {customerUser.emailVerified
                              ? 'Email verified'
                              : 'Verification pending'}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {customerUser.emailVerified === false && (
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                        disabled={resendLoading}
                        onClick={() => void handleResendVerification(customerUser.email)}
                      >
                        <Mail size={14} />
                        <span>{resendLoading ? 'Sending...' : 'Resend Verification'}</span>
                      </button>
                    )}
                    {supabaseConfigured && (
                      <button
                        type="button"
                        className="zc-btn zc-btn--secondary zc-btn--sm"
                        disabled={ordersLoading}
                        onClick={() => void loadCustomerOrders()}
                      >
                        <RefreshCw size={14} className={ordersLoading ? 'zc-spin' : undefined} />
                        <span>Refresh</span>
                      </button>
                    )}
                  </div>
                </div>

                {authInfo && (
                  <div className="zc-alert zc-alert--ok" role="status">
                    {authInfo}
                  </div>
                )}
                {authError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {authError}
                  </div>
                )}

                {supabaseConfigured && (
                  <form
                    onSubmit={(e) => void handleSaveProfileName(e)}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      marginBottom: 16,
                      flexWrap: 'wrap',
                    }}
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
                      <span
                        style={{
                          fontSize: '0.82rem',
                          color: 'var(--zc-primary)',
                          fontWeight: 600,
                        }}
                      >
                        {profileMsg}
                      </span>
                    )}
                  </form>
                )}

                {ordersError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {ordersError}
                  </div>
                )}

                {!supabaseConfigured ? (
                  <div className="zc-account-empty">
                    <ShieldCheck size={28} strokeWidth={1.5} style={{ color: 'var(--zc-primary)' }} />
                    <h3>You are signed in with Email Auth</h3>
                    <p>
                      To load persistent saved order history here, connect your Supabase database
                      service key in the server environment. You can still track any order right now
                      using Track an Order.
                    </p>
                  </div>
                ) : ordersLoading && orders.length === 0 ? (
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
            ) : (
              <>
                <div className="zc-auth-header">
                  <h2 className="zc-heading" style={{ fontSize: '1.65rem' }}>
                    {authHeading}
                  </h2>
                  <p className="zc-track-note" style={{ marginTop: 6 }}>
                    {authSubtitle}
                  </p>
                </div>

                {authMode !== 'forgot' && authMode !== 'reset' && (
                  <div className="zc-auth-tabs" role="tablist" aria-label="Email sign-in options">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'login'}
                      className={`zc-auth-tab ${authMode === 'login' ? 'zc-auth-tab--active' : ''}`}
                      onClick={() => switchMode('login')}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'signup'}
                      className={`zc-auth-tab ${authMode === 'signup' ? 'zc-auth-tab--active' : ''}`}
                      onClick={() => switchMode('signup')}
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authMode === 'magic-link'}
                      className={`zc-auth-tab ${authMode === 'magic-link' ? 'zc-auth-tab--active' : ''}`}
                      onClick={() => switchMode('magic-link')}
                    >
                      Email Code
                    </button>
                  </div>
                )}

                {!supabaseAuthConfigured && (
                  <div className="zc-auth-note" role="note">
                    <ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>
                      <strong>Supabase keys needed:</strong> Add <code>SUPABASE_URL</code> and{' '}
                      <code>SUPABASE_ANON_KEY</code> (or <code>SUPABASE_SERVICE_ROLE_KEY</code>) to
                      your environment secrets to activate live email login, signup, magic links,
                      and password resets.
                    </span>
                  </div>
                )}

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

                {needsVerificationEmail && authMode === 'login' && (
                  <div className="zc-auth-verify-box">
                    <span>Didn&apos;t receive the confirmation email for {needsVerificationEmail}?</span>
                    <button
                      type="button"
                      className="zc-auth-link-btn"
                      disabled={resendLoading}
                      onClick={() => void handleResendVerification(needsVerificationEmail)}
                    >
                      {resendLoading ? 'Sending...' : 'Resend verification email'}
                    </button>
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
                        autoComplete="name"
                        className="zc-input"
                        placeholder="Jane Doe"
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                      />
                    </div>
                  )}

                  {authMode !== 'reset' && (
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
                        disabled={authMode === 'magic-link' && magicLinkSent}
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                      />
                    </div>
                  )}

                  {authMode === 'magic-link' && magicLinkSent && (
                    <div className="zc-field">
                      <label htmlFor="zc-cust-otp" className="zc-label">
                        6-Digit Verification Code
                      </label>
                      <input
                        id="zc-cust-otp"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{6,8}"
                        maxLength={8}
                        required
                        autoComplete="one-time-code"
                        className="zc-input zc-otp-input"
                        placeholder="000000"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                      />
                    </div>
                  )}

                  {(authMode === 'login' || authMode === 'signup' || authMode === 'reset') && (
                    <div className="zc-field">
                      <div className="zc-label-row">
                        <label htmlFor="zc-cust-password" className="zc-label">
                          {authMode === 'reset' ? 'New Password' : 'Password'}
                        </label>
                        {authMode === 'login' && (
                          <button
                            type="button"
                            className="zc-auth-link-btn"
                            onClick={() => switchMode('forgot')}
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="zc-pw-wrap">
                        <input
                          id="zc-cust-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={authMode === 'login' ? 1 : 8}
                          autoComplete={
                            authMode === 'login' ? 'current-password' : 'new-password'
                          }
                          className="zc-input zc-pw-input"
                          placeholder={
                            authMode === 'login' ? 'Enter your password' : 'At least 8 characters'
                          }
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="zc-pw-toggle"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                          onClick={() => setShowPassword((prev) => !prev)}
                        >
                          {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>
                  )}

                  {authMode === 'reset' && (
                    <div className="zc-field">
                      <label htmlFor="zc-cust-confirm-password" className="zc-label">
                        Confirm New Password
                      </label>
                      <div className="zc-pw-wrap">
                        <input
                          id="zc-cust-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          className="zc-input zc-pw-input"
                          placeholder="Re-enter your new password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="zc-pw-toggle"
                          aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showConfirmPassword}
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                        >
                          {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="zc-btn zc-btn--full"
                    disabled={authSubmitting || (authMode === 'forgot' && recoveryCooldownSeconds > 0)}
                  >
                    {authMode === 'magic-link' ? (
                      <Mail size={16} aria-hidden="true" />
                    ) : authMode === 'forgot' || authMode === 'reset' ? (
                      <KeyRound size={16} aria-hidden="true" />
                    ) : null}
                    <span>
                      {authSubmitting
                        ? 'Please wait...'
                        : authMode === 'signup'
                          ? 'Create Account'
                          : authMode === 'magic-link'
                            ? magicLinkSent
                              ? 'Verify Code & Sign In'
                              : 'Send Sign-In Link & Code'
                            : authMode === 'forgot'
                              ? 'Send Reset Link'
                              : authMode === 'reset'
                                ? 'Update Password'
                                : 'Sign In with Email'}
                    </span>
                  </button>
                  {authMode === 'forgot' && recoveryCooldownSeconds > 0 && (
                    <p className="zc-auth-info" role="status" aria-live="polite">
                      You can request another reset email in {recoveryCooldownSeconds} second{recoveryCooldownSeconds === 1 ? '' : 's'}.
                    </p>
                  )}
                </form>

                <div className="zc-auth-links">
                  {authMode === 'magic-link' && magicLinkSent && (
                    <button
                      type="button"
                      className="zc-auth-link-btn"
                      onClick={() => {
                        setMagicLinkSent(false);
                        setOtpCode('');
                        setAuthInfo(null);
                      }}
                    >
                      Use a different email address
                    </button>
                  )}

                  {authMode === 'forgot' || authMode === 'reset' ? (
                    <button
                      type="button"
                      className="zc-auth-link-btn zc-auth-back"
                      onClick={() => switchMode('login')}
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>Back to Sign In</span>
                    </button>
                  ) : authMode === 'login' ? (
                    <span>
                      New to Zebra Creation?{' '}
                      <button
                        type="button"
                        className="zc-auth-link-btn"
                        onClick={() => switchMode('signup')}
                      >
                        Create an account
                      </button>
                    </span>
                  ) : authMode === 'signup' ? (
                    <span>
                      Already have an account?{' '}
                      <button
                        type="button"
                        className="zc-auth-link-btn"
                        onClick={() => switchMode('login')}
                      >
                        Sign in instead
                      </button>
                    </span>
                  ) : (
                    <span>
                      Prefer using a password?{' '}
                      <button
                        type="button"
                        className="zc-auth-link-btn"
                        onClick={() => switchMode('login')}
                      >
                        Sign in with password
                      </button>
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Secondary Column: Instant Order Lookup (Always Active) */}
          <div className="zc-card-panel zc-card-panel--lilac">
            <h2 className="zc-heading" style={{ fontSize: '1.55rem', marginBottom: 6 }}>
              Track an Order
            </h2>
            <p className="zc-track-note" style={{ marginBottom: 18 }}>
              Enter the order number from your confirmation screen along with the email used at
              checkout. No account needed.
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
