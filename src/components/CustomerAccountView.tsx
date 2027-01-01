import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowRight,
  CreditCard,
  ExternalLink,
  LogOut,
  Mail,
  MapPin,
  Package,
  PackageSearch,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  customerApi,
  getSavedPreferredPaymentMethod,
  setCustomerToken,
  setSavedPreferredPaymentMethod,
  storefrontApi,
} from '../lib/api';
import { formatUsd, isValidUsZip, US_STATES } from '../lib/usStates';
import { OrderTrackingModal } from './OrderTrackingModal';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type {
  CheckoutQuote,
  CustomerOrderItemSummary,
  CustomerOrderSummary,
  CustomerUser,
  OrderTrackingDetails,
  PaymentMethod,
  PublicOrderTracking,
  SavedAddress,
} from '../types/store';

type AuthMode = 'login' | 'signup' | 'magic-link' | 'forgot' | 'reset';
type AccountTab = 'orders' | 'addresses' | 'payment';

interface CustomerAccountViewProps {
  supabaseConfigured: boolean;
  supabaseAuthConfigured: boolean;
  initialTab?: AuthMode;
  authCallbackMessage?: string | null;
  onClearAuthCallbackMessage?: () => void;
  customerUser: CustomerUser | null;
  onCustomerAuthChange: (user: CustomerUser | null) => void;
  paymentProviders?: CheckoutQuote['paymentProviders'] | null;
  onNavigateContact: () => void;
  onNavigateShop: () => void;
  onNavigateTrack?: (trackingId?: string) => void;
  onRepeatOrder?: (items: CustomerOrderItemSummary[]) => {
    addedCount: number;
    skippedCount: number;
  };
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

function getMemberDisplayName(user: CustomerUser): string {
  const trimmed = (user.fullName ?? '').trim();
  return trimmed.length > 0 ? trimmed : 'Zebra Creation Member';
}

function getMemberInitials(user: CustomerUser): string {
  const trimmed = (user.fullName ?? '').trim();
  if (!trimmed) return 'ZC';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function CustomerAccountView({
  authCallbackMessage = null,
  onClearAuthCallbackMessage,
  customerUser,
  onCustomerAuthChange,
  paymentProviders = null,
  onNavigateContact,
  onNavigateShop,
  onNavigateTrack,
  onRepeatOrder,
  prefillOrderNumber = '',
}: CustomerAccountViewProps) {
  // Signed-in workspace navigation & profile editing
  const [accountTab, setAccountTab] = useState<AccountTab>('orders');
  const [editProfileOpen, setEditProfileOpen] = useState(false);

  // Tracking Mode Toggle in Track Column ('id-only' default vs 'receipt')
  const [lookupMode, setLookupMode] = useState<'id-only' | 'receipt'>('id-only');
  const [quickTrackInput, setQuickTrackInput] = useState(prefillOrderNumber);
  const [quickTrackLoading, setQuickTrackLoading] = useState(false);
  const [quickTrackError, setQuickTrackError] = useState<string | null>(null);
  const [quickTrackResult, setQuickTrackResult] = useState<PublicOrderTracking | null>(null);

  // Receipt Lookup (never pre-populated with signed-in customer email to protect privacy)
  const [lookupNumber, setLookupNumber] = useState(prefillOrderNumber);
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [recentLookups, setRecentLookups] = useState<RecentLookupEntry[]>([]);

  // Passwordless Email Magic Link & Google Sign-In state
  const [authEmail, setAuthEmail] = useState('');
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [recoveryCooldownSeconds, setRecoveryCooldownSeconds] = useState(0);
  const recoveryRequestInFlight = useRef(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (recoveryCooldownSeconds <= 0) return;
    const timeout = window.setTimeout(() => {
      setRecoveryCooldownSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [recoveryCooldownSeconds]);

  // Orders, Profile & Payment Method state
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [repeatNotice, setRepeatNotice] = useState<string | null>(null);

  const [profileNameDraft, setProfileNameDraft] = useState(customerUser?.fullName ?? '');
  const [profilePhoneDraft, setProfilePhoneDraft] = useState(customerUser?.phone ?? '');
  const [preferredPayment, setPreferredPayment] = useState<PaymentMethod>(
    customerUser?.preferredPaymentMethod ?? getSavedPreferredPaymentMethod() ?? 'paypal',
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentMsg, setPaymentMsg] = useState<string | null>(null);

  // Saved US Shipping Addresses state
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrFullName, setAddrFullName] = useState(customerUser?.fullName ?? '');
  const [addrPhone, setAddrPhone] = useState(customerUser?.phone ?? '');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('NY');
  const [addrZip, setAddrZip] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);
  const [addrSaving, setAddrSaving] = useState(false);

  // Order Tracking Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTracking, setActiveTracking] = useState<OrderTrackingDetails | null>(null);
  const [refreshSource, setRefreshSource] = useState<
    | { mode: 'lookup'; orderNumber: string; email: string }
    | { mode: 'owner'; orderNumber: string }
    | null
  >(null);

  useEffect(() => {
    if (prefillOrderNumber) {
      setLookupNumber(prefillOrderNumber);
      setQuickTrackInput(prefillOrderNumber);
    }
  }, [prefillOrderNumber]);

  useEffect(() => {
    if (authCallbackMessage) {
      setAuthInfo(authCallbackMessage);
      setAuthError(null);
      onClearAuthCallbackMessage?.();
    }
  }, [authCallbackMessage, onClearAuthCallbackMessage]);

  useEffect(() => {
    setProfileNameDraft(customerUser?.fullName ?? '');
    setProfilePhoneDraft(customerUser?.phone ?? '');
    if (customerUser?.preferredPaymentMethod) {
      setPreferredPayment(customerUser.preferredPaymentMethod);
      setSavedPreferredPaymentMethod(customerUser.preferredPaymentMethod);
    }
    if (customerUser?.fullName && !addrFullName) {
      setAddrFullName(customerUser.fullName);
    }
    if (customerUser?.phone && !addrPhone) {
      setAddrPhone(customerUser.phone);
    }
  }, [customerUser, addrFullName, addrPhone]);

  const loadCustomerOrders = useCallback(async () => {
    if (!customerUser) return;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await customerApi.getOrders();
      setOrders(res.orders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load your orders.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
        setCustomerToken(null);
        onCustomerAuthChange(null);
      } else {
        setOrdersError(msg);
      }
    } finally {
      setOrdersLoading(false);
    }
  }, [customerUser, onCustomerAuthChange]);

  const loadCustomerAddresses = useCallback(async () => {
    if (!customerUser) return;
    setAddressesLoading(true);
    setAddressError(null);
    try {
      const res = await customerApi.getAddresses();
      setAddresses(res.addresses);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to load saved addresses.');
    } finally {
      setAddressesLoading(false);
    }
  }, [customerUser]);

  useEffect(() => {
    if (customerUser) {
      void loadCustomerOrders();
      void loadCustomerAddresses();
    } else {
      setOrders([]);
      setAddresses([]);
      setEditProfileOpen(false);
      setLookupEmail('');
    }
  }, [customerUser, loadCustomerOrders, loadCustomerAddresses]);

  const handleQuickTrackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = quickTrackInput.trim().replace(/\s+/g, '').toUpperCase();
    if (clean.length < 6) {
      setQuickTrackError('Please enter your complete Tracking ID or Order Number.');
      return;
    }
    setQuickTrackLoading(true);
    setQuickTrackError(null);
    try {
      const res = await storefrontApi.trackById(clean);
      setQuickTrackResult(res.tracking);
    } catch (err) {
      setQuickTrackResult(null);
      setQuickTrackError(err instanceof Error ? err.message : 'Unable to find that Tracking ID.');
    } finally {
      setQuickTrackLoading(false);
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

  const handleRepeatClick = (order: CustomerOrderSummary) => {
    if (!onRepeatOrder || !order.items || order.items.length === 0) return;
    setRepeatNotice(null);
    const { addedCount, skippedCount } = onRepeatOrder(order.items);
    if (addedCount === 0) {
      setRepeatNotice('Those items are currently out of stock or unavailable to reorder.');
    } else if (skippedCount > 0) {
      setRepeatNotice(
        `Added ${addedCount} available item(s) to your bag (${skippedCount} unavailable).`,
      );
    }
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    if (!isValidUsZip(addrZip)) {
      setAddressError('Please enter a valid 5-digit or 9-digit US ZIP code.');
      return;
    }
    setAddrSaving(true);
    try {
      const res = await customerApi.saveAddress({
        label: addrLabel.trim() || 'Home',
        fullName: addrFullName.trim(),
        phone: addrPhone.trim(),
        address: addrStreet.trim(),
        city: addrCity.trim(),
        state: addrState,
        zip: addrZip.trim(),
        isDefault: addrDefault || addresses.length === 0,
      });
      setAddresses(res.addresses);
      setAddrStreet('');
      setAddrCity('');
      setAddrZip('');
      setAddrDefault(false);
      setAddressFormOpen(false);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to save shipping address.');
    } finally {
      setAddrSaving(false);
    }
  };

  const handleSetDefaultAddress = async (id: string) => {
    setAddressError(null);
    try {
      const res = await customerApi.setDefaultAddress(id);
      setAddresses(res.addresses);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to update default address.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    setAddressError(null);
    try {
      const res = await customerApi.deleteAddress(id);
      setAddresses(res.addresses);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to remove address.');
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

  const handleSendMagicLink = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setAuthError('Please enter your email address.');
      return;
    }
    if (recoveryRequestInFlight.current || recoveryCooldownSeconds > 0) return;
    recoveryRequestInFlight.current = true;
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);

    try {
      const res = await customerApi.sendMagicLink(cleanEmail);
      setMagicLinkSent(true);
      setRecoveryCooldownSeconds(60);
      setAuthInfo(res.message || 'We sent a secure sign-in link to your inbox.');
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const retryAfter =
        err && typeof err === 'object' && 'retryAfterSeconds' in err
          ? Number((err as { retryAfterSeconds?: unknown }).retryAfterSeconds)
          : 0;
      if (status === 429) {
        setRecoveryCooldownSeconds(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60);
        setAuthError('Please wait a moment before requesting another sign-in link.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to send sign-in link right now.');
      }
    } finally {
      recoveryRequestInFlight.current = false;
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = () => {
    void customerApi.logout().catch(() => undefined);
    setCustomerToken(null);
    onCustomerAuthChange(null);
    setOrders([]);
    setAddresses([]);
    setModalOpen(false);
    setActiveTracking(null);
    setRefreshSource(null);
    setAuthInfo(null);
    setAuthError(null);
    setMagicLinkSent(false);
    setEditProfileOpen(false);
    setProfileMsg(null);
    setProfileError(null);
    setPaymentMsg(null);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerUser || profileNameDraft.trim().length < 2) {
      setProfileError('Please enter a display name of at least 2 characters.');
      return;
    }
    setProfileSaving(true);
    setProfileError(null);
    setProfileMsg(null);
    try {
      const res = await customerApi.updateProfile({
        fullName: profileNameDraft.trim(),
        phone: profilePhoneDraft.trim(),
        preferredPaymentMethod: preferredPayment,
      });
      onCustomerAuthChange(res.user);
      setProfileMsg('Profile saved.');
      setEditProfileOpen(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSavePreferredPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerUser) return;
    setPaymentSaving(true);
    setPaymentMsg(null);
    setProfileError(null);
    try {
      const res = await customerApi.updateProfile({ preferredPaymentMethod: preferredPayment });
      onCustomerAuthChange(res.user);
      setSavedPreferredPaymentMethod(preferredPayment);
      setPaymentMsg('Default checkout payment method updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save payment method.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthInfo(null);
    setGoogleBusy(true);
    try {
      const res = await customerApi.googleLogin();
      if (!res.url || !/^https?:\/\//i.test(res.url)) {
        throw new Error('Unable to start Google sign-in.');
      }
      window.location.assign(res.url);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setGoogleBusy(false);
    }
  };

  const showSignedInAccount = Boolean(customerUser);

  const paymentLabel =
    preferredPayment === 'paypal'
      ? 'PayPal'
      : preferredPayment === 'stripe'
        ? 'Credit / Debit Card (Stripe)'
        : 'Payoneer Checkout';

  return (
    <section className="zc-section zc-scheme-paper">
      <div className="zc-container" style={{ maxWidth: 1140 }}>
        {showSignedInAccount && customerUser && (
          <div className="zc-account-head">
            <div className="zc-member-summary">
              <div className="zc-member-avatar" aria-hidden="true">
                {getMemberInitials(customerUser)}
              </div>
              <div>
                <p className="zc-eyebrow">Customer Account</p>
                <h1 className="zc-heading zc-account-title">
                  Welcome, {getMemberDisplayName(customerUser)}
                </h1>
                <p className="zc-member-meta">
                  <span>{customerUser.emailVerified === false ? 'Account Active' : 'Verified Member'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Preferred: {paymentLabel}</span>
                  {customerUser.phone ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="zc-tabular">{customerUser.phone}</span>
                    </>
                  ) : null}
                  {!customerUser.fullName?.trim() && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        className="zc-auth-link-btn"
                        onClick={() => setEditProfileOpen(true)}
                      >
                        Add display name
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="zc-member-actions">
              <button
                type="button"
                className="zc-btn zc-btn--secondary zc-btn--sm"
                onClick={() => {
                  setEditProfileOpen((prev) => !prev);
                  setProfileMsg(null);
                  setProfileError(null);
                }}
              >
                {editProfileOpen ? <X size={14} /> : <Pencil size={14} />}
                <span>{editProfileOpen ? 'Close' : 'Edit Profile'}</span>
              </button>
              <button
                type="button"
                className="zc-btn zc-btn--outline zc-btn--sm"
                onClick={handleSignOut}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}

        <div className="zc-account-grid">
          {/* Primary Column: International Passwordless Auth OR Member Account Workspace */}
          <div className="zc-card-panel">
            {showSignedInAccount && customerUser ? (
              <>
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
                {profileMsg && (
                  <div className="zc-alert zc-alert--ok" role="status">
                    {profileMsg}
                  </div>
                )}
                {profileError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {profileError}
                  </div>
                )}

                {editProfileOpen && (
                  <form onSubmit={(e) => void handleSaveProfile(e)} className="zc-profile-drawer">
                    <div className="zc-profile-drawer__head">
                      <div>
                        <h2 className="zc-heading" style={{ fontSize: '1.35rem' }}>
                          Edit Profile
                        </h2>
                        <p className="zc-track-note">
                          Update your display name, contact number, and default checkout payment.
                        </p>
                      </div>
                    </div>

                    <div className="zc-form-grid-2">
                      <div className="zc-field">
                        <label htmlFor="zc-profile-name" className="zc-label">
                          Display Name *
                        </label>
                        <input
                          id="zc-profile-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={120}
                          className="zc-input"
                          placeholder="Your name"
                          value={profileNameDraft}
                          onChange={(e) => setProfileNameDraft(e.target.value)}
                        />
                      </div>

                      <div className="zc-field">
                        <label htmlFor="zc-profile-phone" className="zc-label">
                          Phone Number
                        </label>
                        <input
                          id="zc-profile-phone"
                          type="tel"
                          maxLength={30}
                          className="zc-input zc-tabular"
                          placeholder="(555) 123-4567"
                          value={profilePhoneDraft}
                          onChange={(e) => setProfilePhoneDraft(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="zc-field" style={{ marginTop: 12 }}>
                      <label htmlFor="zc-profile-payment" className="zc-label">
                        Default Checkout Payment Method
                      </label>
                      <select
                        id="zc-profile-payment"
                        className="zc-input"
                        value={preferredPayment}
                        onChange={(e) => setPreferredPayment(e.target.value as PaymentMethod)}
                      >
                        <option value="paypal">PayPal</option>
                        <option value="stripe">Credit / Debit Card (Stripe)</option>
                        <option value="payoneer">Payoneer Checkout</option>
                      </select>
                    </div>

                    <div className="zc-profile-drawer__actions">
                      <button
                        type="submit"
                        className="zc-btn zc-btn--sm"
                        disabled={profileSaving || profileNameDraft.trim().length < 2}
                      >
                        {profileSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        className="zc-btn zc-btn--text zc-btn--sm"
                        onClick={() => setEditProfileOpen(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="zc-account-tabs" role="tablist" aria-label="Account sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'orders'}
                    className={`zc-account-tab ${accountTab === 'orders' ? 'zc-account-tab--active' : ''}`}
                    onClick={() => setAccountTab('orders')}
                  >
                    <Package size={15} />
                    <span>Orders</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'addresses'}
                    className={`zc-account-tab ${accountTab === 'addresses' ? 'zc-account-tab--active' : ''}`}
                    onClick={() => setAccountTab('addresses')}
                  >
                    <MapPin size={15} />
                    <span>Addresses</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'payment'}
                    className={`zc-account-tab ${accountTab === 'payment' ? 'zc-account-tab--active' : ''}`}
                    onClick={() => setAccountTab('payment')}
                  >
                    <CreditCard size={15} />
                    <span>Payment Method</span>
                  </button>
                </div>

                {accountTab === 'orders' && (
                  <>
                    <div className="zc-account-panel-head">
                      <div>
                        <h2 className="zc-heading" style={{ fontSize: '1.45rem' }}>
                          Order History
                        </h2>
                        <p className="zc-track-note">
                          Live updates, tracking details, and one-tap reordering.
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

                    {repeatNotice && (
                      <div className="zc-alert zc-alert--info" role="status">
                        {repeatNotice}
                      </div>
                    )}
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
                        <div className="zc-account-empty__icon" aria-hidden="true">
                          <ShoppingBag size={26} strokeWidth={1.6} />
                        </div>
                        <h3>No orders yet</h3>
                        <p>
                          Explore handcrafted apparel &amp; totes—your orders and live tracking
                          updates will appear here automatically.
                        </p>
                        <button type="button" className="zc-btn" onClick={onNavigateShop}>
                          <span>Order Now</span>
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="zc-order-list">
                        {orders.map((order) => {
                          const hasTracking = Boolean(order.trackingNumber && order.trackingNumber.trim());
                          const latestEvent = order.trackingLatestEvent ?? null;
                          return (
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
                                  {hasTracking ? (
                                    <>
                                      {order.trackingCarrierLabel ? ` · ${order.trackingCarrierLabel}` : ''}
                                      {' · Tracking '}
                                      <span className="zc-tabular">{order.trackingNumber}</span>
                                    </>
                                  ) : null}
                                </div>
                                {hasTracking ? (
                                  <div className="zc-order-row__tracking-state">
                                    {order.trackingStatusLabel && (
                                      <span className="zc-status-pill">
                                        {order.trackingStatusLabel}
                                      </span>
                                    )}
                                    {latestEvent ? (
                                      <span className="zc-order-row__tracking-update">
                                        {latestEvent.description}
                                        {latestEvent.location ? ` · ${latestEvent.location}` : ''}
                                      </span>
                                    ) : order.trackingUnavailableReason ? (
                                      <span className="zc-order-row__tracking-update">
                                        {order.trackingUnavailableReason}
                                      </span>
                                    ) : null}
                                  </div>
                                ) : (
                                  <p className="zc-order-row__tracking-pending">
                                    Tracking information is not available yet. Your order has not been assigned a shipment tracking number.
                                  </p>
                                )}
                              </div>
                              <div className="zc-order-row__actions">
                                {onRepeatOrder && order.items && order.items.length > 0 && (
                                  <button
                                    type="button"
                                    className="zc-btn zc-btn--outline zc-btn--sm"
                                    onClick={() => handleRepeatClick(order)}
                                  >
                                    <RotateCw size={13} />
                                    <span>Buy Again</span>
                                  </button>
                                )}
                                {hasTracking && (
                                  <button
                                    type="button"
                                    className="zc-btn zc-btn--secondary zc-btn--sm"
                                    onClick={() => {
                                      if (onNavigateTrack) {
                                        onNavigateTrack(order.trackingNumber!);
                                      } else {
                                        void handleOpenOwnerTracking(order.orderNumber);
                                      }
                                    }}
                                  >
                                    <span>Track Order</span>
                                    <ArrowRight size={14} />
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {accountTab === 'addresses' && (
                  <div>
                    <div className="zc-account-addresses__head">
                      <div>
                        <h2 className="zc-heading" style={{ fontSize: '1.45rem' }}>
                          Saved US Shipping Addresses
                        </h2>
                        <p className="zc-track-note">
                          One-tap autofill during US checkout.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                        onClick={() => setAddressFormOpen((prev) => !prev)}
                      >
                        <Plus size={14} />
                        <span>{addressFormOpen ? 'Cancel' : 'Add Address'}</span>
                      </button>
                    </div>

                    {addressError && (
                      <div className="zc-alert zc-alert--error" role="alert">
                        {addressError}
                      </div>
                    )}

                    {addressFormOpen && (
                      <form onSubmit={handleSaveAddress} className="zc-saved-address-form">
                        <div className="zc-form-grid-2">
                          <div className="zc-field">
                            <label className="zc-label" htmlFor="addr-label">
                              Address Label *
                            </label>
                            <input
                              id="addr-label"
                              type="text"
                              required
                              maxLength={40}
                              className="zc-input"
                              placeholder="Home, School, Office..."
                              value={addrLabel}
                              onChange={(e) => setAddrLabel(e.target.value)}
                            />
                          </div>
                          <div className="zc-field">
                            <label className="zc-label" htmlFor="addr-name">
                              Full Name *
                            </label>
                            <input
                              id="addr-name"
                              type="text"
                              required
                              maxLength={100}
                              className="zc-input"
                              value={addrFullName}
                              onChange={(e) => setAddrFullName(e.target.value)}
                            />
                          </div>
                          <div className="zc-field">
                            <label className="zc-label" htmlFor="addr-phone">
                              Phone Number
                            </label>
                            <input
                              id="addr-phone"
                              type="tel"
                              maxLength={30}
                              className="zc-input"
                              placeholder="(555) 123-4567"
                              value={addrPhone}
                              onChange={(e) => setAddrPhone(e.target.value)}
                            />
                          </div>
                          <div className="zc-field">
                            <label className="zc-label" htmlFor="addr-street">
                              Street Address *
                            </label>
                            <input
                              id="addr-street"
                              type="text"
                              required
                              maxLength={200}
                              className="zc-input"
                              placeholder="123 Maple Ave, Apt 4B"
                              value={addrStreet}
                              onChange={(e) => setAddrStreet(e.target.value)}
                            />
                          </div>
                          <div className="zc-field">
                            <label className="zc-label" htmlFor="addr-city">
                              City *
                            </label>
                            <input
                              id="addr-city"
                              type="text"
                              required
                              maxLength={80}
                              className="zc-input"
                              value={addrCity}
                              onChange={(e) => setAddrCity(e.target.value)}
                            />
                          </div>
                          <div className="zc-form-grid-2" style={{ gap: 10 }}>
                            <div className="zc-field">
                              <label className="zc-label" htmlFor="addr-state">
                                State *
                              </label>
                              <select
                                id="addr-state"
                                className="zc-input"
                                value={addrState}
                                onChange={(e) => setAddrState(e.target.value)}
                                required
                              >
                                {US_STATES.map((s) => (
                                  <option key={s.code} value={s.code}>
                                    {s.code} — {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="zc-field">
                              <label className="zc-label" htmlFor="addr-zip">
                                ZIP *
                              </label>
                              <input
                                id="addr-zip"
                                type="text"
                                inputMode="numeric"
                                required
                                maxLength={10}
                                className="zc-input zc-tabular"
                                placeholder="11201"
                                value={addrZip}
                                onChange={(e) => setAddrZip(e.target.value)}
                              />
                            </div>
                          </div>
                        </div>

                        <label className="zc-save-addr-check" style={{ marginTop: 10 }}>
                          <input
                            type="checkbox"
                            checked={addrDefault}
                            onChange={(e) => setAddrDefault(e.target.checked)}
                          />
                          <span>Set as default US shipping address</span>
                        </label>

                        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                          <button type="submit" className="zc-btn zc-btn--sm" disabled={addrSaving}>
                            {addrSaving ? 'Saving...' : 'Save Address'}
                          </button>
                          <button
                            type="button"
                            className="zc-btn zc-btn--text zc-btn--sm"
                            onClick={() => setAddressFormOpen(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    {addressesLoading && addresses.length === 0 ? (
                      <p className="zc-track-note" style={{ padding: '12px 0' }}>
                        Loading saved addresses...
                      </p>
                    ) : addresses.length === 0 ? (
                      <p className="zc-track-note" style={{ padding: '10px 0' }}>
                        No saved addresses yet. Add one above or save it at checkout.
                      </p>
                    ) : (
                      <div className="zc-saved-address-list">
                        {addresses.map((addr) => (
                          <div key={addr.id} className="zc-saved-address-card">
                            <div>
                              <div className="zc-saved-address-card__top">
                                <MapPin size={14} aria-hidden="true" />
                                <strong>{addr.label}</strong>
                                {addr.isDefault && (
                                  <span className="zc-saved-addr-chip__def">Default</span>
                                )}
                              </div>
                              <p className="zc-saved-address-card__body">
                                {addr.fullName}
                                <br />
                                {addr.address}
                                <br />
                                {addr.city}, {addr.state} {addr.zip}
                                {addr.phone ? ` · ${addr.phone}` : ''}
                              </p>
                            </div>
                            <div className="zc-saved-address-card__actions">
                              {!addr.isDefault && (
                                <button
                                  type="button"
                                  className="zc-track-tool-btn"
                                  onClick={() => void handleSetDefaultAddress(addr.id)}
                                >
                                  Make Default
                                </button>
                              )}
                              <button
                                type="button"
                                className="zc-track-tool-btn"
                                aria-label={`Delete ${addr.label} address`}
                                onClick={() => void handleDeleteAddress(addr.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {accountTab === 'payment' && (
                  <form onSubmit={(e) => void handleSavePreferredPayment(e)}>
                    <div className="zc-account-panel-head" style={{ marginBottom: 12 }}>
                      <div>
                        <h2 className="zc-heading" style={{ fontSize: '1.45rem' }}>
                          Checkout Payment Method
                        </h2>
                        <p className="zc-track-note">
                          Choose your default payment method—automatically selected at checkout.
                        </p>
                      </div>
                    </div>

                    {paymentMsg && (
                      <div className="zc-alert zc-alert--ok" role="status">
                        {paymentMsg}
                      </div>
                    )}

                    <div className="zc-payment-options">
                      <label
                        className={`zc-pay-option ${preferredPayment === 'paypal' ? 'zc-pay-option--active' : ''}`}
                      >
                        <input
                          type="radio"
                          name="preferredPaymentMethod"
                          value="paypal"
                          checked={preferredPayment === 'paypal'}
                          onChange={() => {
                            setPreferredPayment('paypal');
                            setPaymentMsg(null);
                          }}
                        />
                        <Wallet size={19} style={{ color: 'var(--zc-primary)' }} />
                        <div>
                          <strong>PayPal</strong>
                          <span className="zc-pay-meta">
                            {paymentProviders?.paypal.configured
                              ? `Ready (${paymentProviders.paypal.mode.toUpperCase()} mode)`
                              : 'PayPal Balance, Debit, or Credit Card'}
                          </span>
                        </div>
                      </label>

                      <label
                        className={`zc-pay-option ${preferredPayment === 'stripe' ? 'zc-pay-option--active' : ''}`}
                      >
                        <input
                          type="radio"
                          name="preferredPaymentMethod"
                          value="stripe"
                          checked={preferredPayment === 'stripe'}
                          onChange={() => {
                            setPreferredPayment('stripe');
                            setPaymentMsg(null);
                          }}
                        />
                        <CreditCard size={19} style={{ color: 'var(--zc-primary)' }} />
                        <div>
                          <strong>Credit / Debit Card (Stripe)</strong>
                          <span className="zc-pay-meta">
                            {paymentProviders?.stripe.configured
                              ? 'Secure hosted card checkout'
                              : 'Visa, Mastercard, AMEX, Discover'}
                          </span>
                        </div>
                      </label>

                      <label
                        className={`zc-pay-option ${preferredPayment === 'payoneer' ? 'zc-pay-option--active' : ''}`}
                      >
                        <input
                          type="radio"
                          name="preferredPaymentMethod"
                          value="payoneer"
                          checked={preferredPayment === 'payoneer'}
                          onChange={() => {
                            setPreferredPayment('payoneer');
                            setPaymentMsg(null);
                          }}
                        />
                        <ShieldCheck size={19} style={{ color: 'var(--zc-primary)' }} />
                        <div>
                          <strong>Payoneer Checkout</strong>
                          <span className="zc-pay-meta">
                            {paymentProviders?.payoneer.configured
                              ? `Ready (${paymentProviders.payoneer.mode.toUpperCase()} mode)`
                              : 'Encrypted US hosted checkout'}
                          </span>
                        </div>
                      </label>
                    </div>

                    <div style={{ marginTop: 18 }}>
                      <PaymentMethodsStrip
                        label="Protected US Checkout · USD ($)"
                        align="left"
                        showLock
                      />
                    </div>

                    <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-start' }}>
                      <button type="submit" className="zc-btn zc-btn--sm" disabled={paymentSaving}>
                        {paymentSaving ? 'Saving Preference...' : 'Save Payment Method'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : !magicLinkSent ? (
              <div className="zc-simple-auth">
                <div className="zc-simple-auth__head">
                  <p className="zc-eyebrow">Zebra Creation</p>
                  <h1 className="zc-heading zc-simple-auth__title">Sign In</h1>
                </div>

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

                <form onSubmit={(e) => void handleSendMagicLink(e)} className="zc-account-form">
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

                  <button
                    type="submit"
                    className="zc-btn zc-btn--full"
                    disabled={authSubmitting || googleBusy || recoveryCooldownSeconds > 0}
                  >
                    <Mail size={16} aria-hidden="true" />
                    <span>
                      {authSubmitting
                        ? 'Sending Link...'
                        : recoveryCooldownSeconds > 0
                          ? `Wait ${recoveryCooldownSeconds}s`
                          : 'Continue with Email'}
                    </span>
                  </button>
                </form>

                <div className="zc-auth-divider" aria-hidden="true">
                  <span>or</span>
                </div>

                <button
                  type="button"
                  className="zc-google-btn"
                  disabled={googleBusy || authSubmitting}
                  onClick={() => void handleGoogleSignIn()}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>{googleBusy ? 'Connecting...' : 'Continue with Google'}</span>
                </button>

                <div className="zc-auth-trust">
                  <ShieldCheck size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>Trusted, encrypted &amp; secure login.</span>
                </div>
              </div>
            ) : (
              <div className="zc-simple-auth zc-magic-sent-box">
                <div style={{ textAlign: 'center', marginBottom: 20 }}>
                  <div className="zc-magic-icon-circle">
                    <Mail size={28} style={{ color: 'var(--zc-primary)' }} />
                  </div>
                  <h1 className="zc-heading zc-simple-auth__title" style={{ marginTop: 14 }}>
                    Check your inbox
                  </h1>
                  <p className="zc-track-note" style={{ maxWidth: 360, margin: '8px auto 0' }}>
                    We sent a one-tap sign-in link to your email address. Open it on any device to
                    enter your account.
                  </p>
                </div>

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

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
                  <button
                    type="button"
                    className="zc-btn zc-btn--full"
                    disabled={authSubmitting || recoveryCooldownSeconds > 0}
                    onClick={() => void handleSendMagicLink()}
                  >
                    <RefreshCw size={15} className={authSubmitting ? 'zc-spin' : undefined} />
                    <span>
                      {authSubmitting
                        ? 'Resending...'
                        : recoveryCooldownSeconds > 0
                          ? `Resend link in ${recoveryCooldownSeconds}s`
                          : 'Resend sign-in link'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="zc-btn zc-btn--outline zc-btn--full"
                    onClick={() => {
                      setMagicLinkSent(false);
                      setAuthError(null);
                      setAuthInfo(null);
                    }}
                  >
                    <span>Use a different email</span>
                  </button>
                </div>

                <div className="zc-auth-trust" style={{ marginTop: 24 }}>
                  <ShieldCheck size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>Trusted, encrypted &amp; secure login.</span>
                </div>
              </div>
            )}
          </div>

          {/* Secondary Column: Quick Tracking-ID Progress + Full Receipt Lookup */}
          <div className="zc-card-panel zc-card-panel--lilac">
            <h2 className="zc-heading" style={{ fontSize: '1.55rem', marginBottom: 6 }}>
              Track an Order
            </h2>

            <div className="zc-track-mode-tabs" role="tablist" aria-label="Order tracking method">
              <button
                type="button"
                role="tab"
                aria-selected={lookupMode === 'id-only'}
                className={`zc-track-mode-tab ${lookupMode === 'id-only' ? 'zc-track-mode-tab--active' : ''}`}
                onClick={() => setLookupMode('id-only')}
              >
                Tracking ID Only
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lookupMode === 'receipt'}
                className={`zc-track-mode-tab ${lookupMode === 'receipt' ? 'zc-track-mode-tab--active' : ''}`}
                onClick={() => setLookupMode('receipt')}
              >
                Full Receipt
              </button>
            </div>

            {lookupMode === 'id-only' ? (
              <>
                <p className="zc-track-note" style={{ marginBottom: 16 }}>
                  Enter your Tracking ID or Order Number for instant live progress — no email
                  required.
                </p>

                {quickTrackError && (
                  <div className="zc-alert zc-alert--error" role="alert">
                    {quickTrackError}
                  </div>
                )}

                <form onSubmit={handleQuickTrackSubmit} className="zc-account-form">
                  <div className="zc-field">
                    <label htmlFor="zc-quick-track-id" className="zc-label">
                      Tracking ID or Order Number
                    </label>
                    <input
                      id="zc-quick-track-id"
                      type="text"
                      required
                      className="zc-input zc-tabular"
                      placeholder="Tracking ID or ZC-26..."
                      value={quickTrackInput}
                      onChange={(e) => setQuickTrackInput(e.target.value.toUpperCase())}
                    />
                  </div>
                  <button type="submit" className="zc-btn zc-btn--full" disabled={quickTrackLoading}>
                    <PackageSearch size={16} />
                    <span>{quickTrackLoading ? 'Checking Progress...' : 'Show Live Progress'}</span>
                  </button>
                </form>

                {quickTrackResult && (
                  <div className="zc-quick-track-card">
                    <div className="zc-quick-track-card__head">
                      <strong className="zc-tabular">
                        {quickTrackResult.trackingNumber || quickTrackResult.orderNumber}
                      </strong>
                      <span
                        className={`zc-status zc-status--${quickTrackResult.orderStatus.toLowerCase()}`}
                      >
                        {quickTrackResult.orderStatus}
                      </span>
                    </div>
                    <p className="zc-quick-track-card__meta">{quickTrackResult.estimatedWindow}</p>
                    <p className="zc-quick-track-card__meta zc-tabular">
                      Destination: {quickTrackResult.destination.city},{' '}
                      {quickTrackResult.destination.state}, US · {quickTrackResult.itemCount}{' '}
                      {quickTrackResult.itemCount === 1 ? 'item' : 'items'}
                    </p>
                    {onNavigateTrack && (
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm zc-btn--full"
                        style={{ marginTop: 12 }}
                        onClick={() =>
                          onNavigateTrack(
                            quickTrackResult.trackingNumber || quickTrackResult.orderNumber,
                          )
                        }
                      >
                        <span>Open Live Auto-Refresh Page</span>
                        <ExternalLink size={13} />
                      </button>
                    )}
                  </div>
                )}

                {onNavigateTrack && (
                  <div style={{ marginTop: 16 }}>
                    <button
                      type="button"
                      className="zc-btn zc-btn--text zc-btn--sm"
                      onClick={() => onNavigateTrack(quickTrackInput.trim() || undefined)}
                    >
                      Go to dedicated Live Track page <ArrowRight size={14} />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="zc-track-note" style={{ marginBottom: 16 }}>
                  Enter your Order Number and checkout email for full itemized receipt details.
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
                      autoComplete="off"
                      className="zc-input"
                      placeholder="you@example.com"
                      value={lookupEmail}
                      onChange={(e) => setLookupEmail(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="zc-btn zc-btn--full" disabled={lookupLoading}>
                    <Search size={16} />
                    <span>{lookupLoading ? 'Checking Status...' : 'View Full Receipt & Tracking'}</span>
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
              </>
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
