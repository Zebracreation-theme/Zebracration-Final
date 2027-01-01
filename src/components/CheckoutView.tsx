import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Lock,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { customerApi, getSavedPreferredPaymentMethod, storefrontApi } from '../lib/api';
import { formatUsd, isValidUsZip, US_STATES } from '../lib/usStates';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type {
  CartItem,
  CheckoutQuote,
  CustomerUser,
  PaymentMethod,
  SavedAddress,
} from '../types/store';

interface CheckoutViewProps {
  cart: CartItem[];
  customerUser?: CustomerUser | null;
  onBack: () => void;
  onOrderCreated: (orderNumber: string, email: string) => void;
  onClearCart: () => void;
}

function isAllowedPaymentRedirect(urlString: string): boolean {
  try {
    const parsed = new URL(urlString, window.location.origin);
    if (parsed.origin === window.location.origin) return true;
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'paypal.com' ||
      host.endsWith('.paypal.com') ||
      host === 'stripe.com' ||
      host.endsWith('.stripe.com') ||
      host === 'oscato.com' ||
      host.endsWith('.oscato.com') ||
      host === 'payoneer.com' ||
      host.endsWith('.payoneer.com')
    );
  } catch {
    return false;
  }
}

export function CheckoutView({
  cart,
  customerUser,
  onBack,
  onOrderCreated,
  onClearCart,
}: CheckoutViewProps) {
  const [fullName, setFullName] = useState(customerUser?.fullName ?? '');
  const [email, setEmail] = useState(customerUser?.email ?? '');
  const [phone, setPhone] = useState(customerUser?.phone ?? '');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('NY');
  const [zip, setZip] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    () => customerUser?.preferredPaymentMethod ?? getSavedPreferredPaymentMethod() ?? 'paypal',
  );

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [saveAddress, setSaveAddress] = useState(Boolean(customerUser));
  const [addressLabel, setAddressLabel] = useState('Home');
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoQuery, setAppliedPromoQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cancelled') === '1') {
        return 'Your payment was cancelled before completion. Your shopping bag items have been preserved.';
      }
    }
    return null;
  });
  const [pendingInfo, setPendingInfo] = useState<{
    orderNumber: string;
    message: string;
  } | null>(null);

  const applySavedAddress = (saved: SavedAddress) => {
    setSelectedAddressId(saved.id);
    setFullName(saved.fullName);
    if (saved.phone) setPhone(saved.phone);
    setAddress(saved.address);
    setCity(saved.city);
    setStateCode(saved.state);
    setZip(saved.zip);
    setSaveAddress(false);
  };

  useEffect(() => {
    if (customerUser?.email && !email) setEmail(customerUser.email);
    if (customerUser?.fullName && !fullName) setFullName(customerUser.fullName);
    if (customerUser?.phone && !phone) setPhone(customerUser.phone);
    if (customerUser?.preferredPaymentMethod) {
      setPaymentMethod(customerUser.preferredPaymentMethod);
    }
    if (!customerUser) {
      setSavedAddresses([]);
      setSelectedAddressId(null);
      setSaveAddress(false);
      return;
    }
    let active = true;
    customerApi
      .getAddresses()
      .then((res) => {
        if (!active) return;
        const list = res.addresses ?? [];
        setSavedAddresses(list);
        const preferred = list.find((a) => a.isDefault) ?? list[0];
        if (preferred && !address && !city && !zip) {
          applySavedAddress(preferred);
        } else if (list.length === 0) {
          setSaveAddress(true);
        }
      })
      .catch(() => {
        if (active) setSavedAddresses([]);
      });
    return () => {
      active = false;
    };
    // Only auto-hydrate saved addresses when customer session changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerUser?.id]);

  useEffect(() => {
    let active = true;
    if (cart.length === 0) {
      setQuote(null);
      setQuoteLoading(false);
      return;
    }
    setQuoteLoading(true);
    setError(null);
    storefrontApi
      .getCheckoutQuote(
        cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        stateCode,
        appliedPromoQuery || undefined,
      )
      .then((res) => {
        if (!active) return;
        setQuote(res.quote);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to calculate order total.');
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cart, stateCode, appliedPromoQuery]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingInfo(null);

    if (!isValidUsZip(zip)) {
      setError('Please enter a valid 5-digit or 9-digit US ZIP code (for example, 10001).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await storefrontApi.createOrder({
        items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        customer: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateCode,
          zip: zip.trim(),
          country: 'US',
        },
        paymentMethod,
        notes: notes.trim(),
        promoCode: quote?.appliedPromoCode || undefined,
        saveAddress: Boolean(customerUser && saveAddress && !selectedAddressId),
        addressLabel: addressLabel.trim() || 'Home',
      });

      if (result.redirectUrl) {
        if (!isAllowedPaymentRedirect(result.redirectUrl)) {
          throw new Error('Received an invalid payment redirect URL from the server.');
        }
        window.location.assign(result.redirectUrl);
        return;
      }

      if (result.providerConfigured) {
        onClearCart();
        onOrderCreated(result.orderNumber, email.trim());
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to process checkout.';
      if (message.toLowerCase().includes('not yet configured')) {
        setPendingInfo({
          orderNumber: 'Awaiting Gateway Credentials',
          message,
        });
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (cart.length === 0) {
    return (
      <section className="zc-section zc-scheme-paper">
        <div className="zc-container" style={{ maxWidth: 640, textAlign: 'center' }}>
          <p className="zc-eyebrow">US Checkout</p>
          <h1 className="zc-heading" style={{ fontSize: '2.4rem', marginTop: 10 }}>
            Your bag is empty
          </h1>
          <p style={{ color: 'var(--zc-muted)', marginTop: 14, marginBottom: 24 }}>
            Add a style from our collection to proceed to checkout.
          </p>
          <button type="button" className="zc-btn" onClick={onBack}>
            Continue Shopping
          </button>
        </div>
      </section>
    );
  }

  const totalItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <section className="zc-section zc-scheme-paper zc-checkout-section">
      <div className="zc-container">
        <button
          type="button"
          className="zc-btn zc-btn--text"
          style={{ marginBottom: 20 }}
          onClick={onBack}
        >
          <ArrowLeft size={16} /> Back to Store
        </button>

        <div style={{ marginBottom: 24 }}>
          <p className="zc-eyebrow">United States Checkout · USD ($)</p>
          <h1 className="zc-heading" style={{ fontSize: 'clamp(1.9rem, 3.6vw, 2.85rem)', marginTop: 8 }}>
            Complete Your Order
          </h1>
        </div>

        {/* Collapsible Mobile Order Summary Accordion */}
        <div className="zc-checkout-mobile-summary">
          <button
            type="button"
            className="zc-checkout-mobile-summary__toggle"
            onClick={() => setMobileSummaryOpen((prev) => !prev)}
            aria-expanded={mobileSummaryOpen}
          >
            <span className="zc-checkout-mobile-summary__left">
              <ShoppingBag size={16} aria-hidden="true" />
              <span>
                {mobileSummaryOpen ? 'Hide' : 'Show'} Order Summary ({totalItemCount}{' '}
                {totalItemCount === 1 ? 'item' : 'items'})
              </span>
              {mobileSummaryOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
            <strong className="zc-tabular">
              {quote ? formatUsd(quote.totalAmount) : '...'}
            </strong>
          </button>

          {mobileSummaryOpen && quote && (
            <div className="zc-checkout-mobile-summary__body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                {quote.lines.map((line) => (
                  <div key={line.variantId} className="zc-summary-item">
                    <img src={line.image} alt={line.title} className="zc-summary-item__img" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{line.title}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--zc-muted)' }}>
                        {line.color} · {line.size} · Qty {line.quantity}
                      </div>
                    </div>
                    <strong className="zc-tabular" style={{ fontSize: '0.88rem' }}>
                      {formatUsd(line.lineTotal)}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="zc-summary-totals" style={{ paddingTop: 10 }}>
                <div className="zc-summary-row">
                  <span>Shipping</span>
                  <span>{quote.shippingAmount === 0 ? 'FREE' : formatUsd(quote.shippingAmount)}</span>
                </div>
                <div className="zc-summary-row">
                  <span>Est. {stateCode} Tax</span>
                  <span>{formatUsd(quote.taxAmount)}</span>
                </div>
                <div className="zc-summary-row zc-summary-row--total">
                  <span>Total Due</span>
                  <span>{formatUsd(quote.totalAmount)}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="zc-checkout-grid">
          <form id="zc-checkout-form" onSubmit={handleSubmit} className="zc-card-panel">
            <h2 className="zc-heading" style={{ fontSize: '1.45rem', marginBottom: 16 }}>
              US Shipping Details
            </h2>

            {/* Saved Address Picker for Signed-in Customers */}
            {customerUser && savedAddresses.length > 0 && (
              <div className="zc-saved-addr-picker">
                <div className="zc-saved-addr-picker__head">
                  <span className="zc-label" style={{ margin: 0 }}>
                    Saved US Addresses
                  </span>
                  {selectedAddressId && (
                    <button
                      type="button"
                      className="zc-reviews__clear-filter"
                      onClick={() => {
                        setSelectedAddressId(null);
                        setAddress('');
                        setCity('');
                        setZip('');
                        setSaveAddress(true);
                      }}
                    >
                      Use a new address
                    </button>
                  )}
                </div>
                <div className="zc-saved-addr-picker__grid">
                  {savedAddresses.map((saved) => {
                    const active = selectedAddressId === saved.id;
                    return (
                      <button
                        key={saved.id}
                        type="button"
                        className={`zc-saved-addr-chip ${active ? 'zc-saved-addr-chip--active' : ''}`}
                        onClick={() => applySavedAddress(saved)}
                        aria-pressed={active}
                      >
                        <div className="zc-saved-addr-chip__title">
                          <MapPin size={13} aria-hidden="true" />
                          <strong>{saved.label}</strong>
                          {saved.isDefault && <span className="zc-saved-addr-chip__def">Default</span>}
                        </div>
                        <span className="zc-saved-addr-chip__line">
                          {saved.address}, {saved.city}, {saved.state} {saved.zip}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && <div className="zc-alert zc-alert--error">{error}</div>}
            {pendingInfo && (
              <div className="zc-alert zc-alert--info">
                <strong>Order Saved ({pendingInfo.orderNumber}):</strong> {pendingInfo.message}
              </div>
            )}

            <div className="zc-form-grid">
              <div className="zc-field zc-field--full">
                <label className="zc-label" htmlFor="chk-name">
                  Full Name *
                </label>
                <input
                  id="chk-name"
                  type="text"
                  required
                  autoComplete="name"
                  className="zc-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Doe"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-email">
                  Email Address *
                </label>
                <input
                  id="chk-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="zc-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-phone">
                  Phone Number *
                </label>
                <input
                  id="chk-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  className="zc-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(555) 123-4567"
                />
              </div>

              <div className="zc-field zc-field--full">
                <label className="zc-label" htmlFor="chk-address">
                  Street Address *
                </label>
                <input
                  id="chk-address"
                  type="text"
                  required
                  autoComplete="street-address"
                  className="zc-input"
                  value={address}
                  onChange={(e) => {
                    setSelectedAddressId(null);
                    setAddress(e.target.value);
                  }}
                  placeholder="123 Maple Ave, Apt 4B"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-city">
                  City *
                </label>
                <input
                  id="chk-city"
                  type="text"
                  required
                  autoComplete="address-level2"
                  className="zc-input"
                  value={city}
                  onChange={(e) => {
                    setSelectedAddressId(null);
                    setCity(e.target.value);
                  }}
                  placeholder="Brooklyn"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-state">
                  State *
                </label>
                <select
                  id="chk-state"
                  autoComplete="address-level1"
                  className="zc-input"
                  value={stateCode}
                  onChange={(e) => {
                    setSelectedAddressId(null);
                    setStateCode(e.target.value);
                  }}
                  required
                >
                  {US_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-zip">
                  ZIP Code *
                </label>
                <input
                  id="chk-zip"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  required
                  className="zc-input"
                  value={zip}
                  onChange={(e) => {
                    setSelectedAddressId(null);
                    setZip(e.target.value);
                  }}
                  placeholder="11201"
                  maxLength={10}
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-country">
                  Country (US Only)
                </label>
                <input
                  id="chk-country"
                  type="text"
                  className="zc-input"
                  value="United States (US)"
                  readOnly
                />
              </div>

              {customerUser && !selectedAddressId && (
                <div className="zc-field zc-field--full">
                  <div className="zc-save-addr-row">
                    <label className="zc-save-addr-check">
                      <input
                        type="checkbox"
                        checked={saveAddress}
                        onChange={(e) => setSaveAddress(e.target.checked)}
                      />
                      <span>Save this US shipping address to my account for faster checkout</span>
                    </label>
                    {saveAddress && (
                      <input
                        type="text"
                        className="zc-input zc-input--sm"
                        style={{ maxWidth: 160 }}
                        maxLength={40}
                        placeholder="Label (e.g. Home)"
                        aria-label="Address label"
                        value={addressLabel}
                        onChange={(e) => setAddressLabel(e.target.value)}
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="zc-field zc-field--full">
                <label className="zc-label" htmlFor="chk-notes">
                  Order Notes (Optional)
                </label>
                <textarea
                  id="chk-notes"
                  className="zc-textarea"
                  style={{ minHeight: 74 }}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions..."
                />
              </div>
            </div>

            <div style={{ marginTop: 26, paddingTop: 22, borderTop: '1px solid var(--zc-line)' }}>
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Select Payment Method
              </h2>

              <div className="zc-payment-options">
                <label
                  className={`zc-pay-option ${paymentMethod === 'paypal' ? 'zc-pay-option--active' : ''}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="paypal"
                    checked={paymentMethod === 'paypal'}
                    onChange={() => setPaymentMethod('paypal')}
                  />
                  <Wallet size={19} style={{ color: 'var(--zc-primary)' }} />
                  <div>
                    <strong>PayPal</strong>
                    <span className="zc-pay-meta">
                      {quote?.paymentProviders.paypal.configured
                        ? `Ready (${quote.paymentProviders.paypal.mode.toUpperCase()} mode)`
                        : 'Requires server PayPal keys'}
                    </span>
                  </div>
                </label>

                <label
                  className={`zc-pay-option ${paymentMethod === 'stripe' ? 'zc-pay-option--active' : ''}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="stripe"
                    checked={paymentMethod === 'stripe'}
                    onChange={() => setPaymentMethod('stripe')}
                  />
                  <CreditCard size={19} style={{ color: 'var(--zc-primary)' }} />
                  <div>
                    <strong>Credit / Debit Card (Stripe)</strong>
                    <span className="zc-pay-meta">
                      {quote?.paymentProviders.stripe.configured
                        ? 'Secure hosted card checkout'
                        : 'Requires server Stripe key'}
                    </span>
                  </div>
                </label>

                <label
                  className={`zc-pay-option ${paymentMethod === 'payoneer' ? 'zc-pay-option--active' : ''}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="payoneer"
                    checked={paymentMethod === 'payoneer'}
                    onChange={() => setPaymentMethod('payoneer')}
                  />
                  <ShieldCheck size={19} style={{ color: 'var(--zc-primary)' }} />
                  <div>
                    <strong>Payoneer Checkout</strong>
                    <span className="zc-pay-meta">
                      {quote?.paymentProviders.payoneer.configured
                        ? `Ready (${quote.paymentProviders.payoneer.mode.toUpperCase()} mode)`
                        : 'Requires server Payoneer keys'}
                    </span>
                  </div>
                </label>
              </div>

              <button
                type="submit"
                className="zc-btn zc-btn--full"
                style={{ marginTop: 22 }}
                disabled={submitting || quoteLoading || !quote}
              >
                <Lock size={15} />
                {submitting
                  ? 'Creating Secure Payment Session...'
                  : `Pay ${quote ? formatUsd(quote.totalAmount) : ''} USD`}
              </button>
              <div style={{ marginTop: 16 }}>
                <PaymentMethodsStrip label="Protected USD Checkout" showLock />
              </div>
              <p
                style={{
                  margin: '10px 0 0',
                  fontSize: '0.78rem',
                  color: 'var(--zc-muted)',
                  textAlign: 'center',
                }}
              >
                Totals, discounts, taxes, and inventory are verified on the server before payment capture.
                Card details are never stored on our servers.
              </p>
            </div>
          </form>

          <aside className="zc-card-panel zc-card-panel--lilac">
            <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 16 }}>
              Order Summary
            </h2>

            {quoteLoading ? (
              <p style={{ color: 'var(--zc-muted)' }}>Calculating US pricing, discounts &amp; taxes...</p>
            ) : quote ? (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
                  {quote.lines.map((line) => (
                    <div key={line.variantId} className="zc-summary-item">
                      <img src={line.image} alt={line.title} className="zc-summary-item__img" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.92rem', lineHeight: 1.3 }}>
                          {line.title}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--zc-muted)', marginTop: 2 }}>
                          {line.color} · Size {line.size} · Qty {line.quantity}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--zc-muted)' }}>
                          SKU: {line.sku}
                        </div>
                        {line.lineDiscount > 0 && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--zc-primary)', fontWeight: 600 }}>
                            Saved {formatUsd(line.lineDiscount)}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {formatUsd(line.lineTotal)}
                        </div>
                        {line.lineDiscount > 0 && (
                          <div
                            style={{
                              fontSize: '0.78rem',
                              color: 'var(--zc-muted)',
                              textDecoration: 'line-through',
                            }}
                          >
                            {formatUsd(line.regularUnitPrice * line.quantity)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="zc-promo-box">
                  <label className="zc-label" htmlFor="chk-promo" style={{ marginBottom: 6, display: 'block' }}>
                    Promo or Teacher Code
                  </label>
                  <div className="zc-promo-box__row">
                    <input
                      id="chk-promo"
                      type="text"
                      className="zc-input zc-input--sm"
                      placeholder="Enter code"
                      maxLength={32}
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setAppliedPromoQuery(promoInput.trim().toUpperCase());
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="zc-btn zc-btn--outline zc-btn--sm"
                      disabled={quoteLoading || !promoInput.trim()}
                      onClick={() => setAppliedPromoQuery(promoInput.trim().toUpperCase())}
                    >
                      Apply
                    </button>
                  </div>
                  {quote.appliedPromoCode && (
                    <div className="zc-promo-box__status zc-promo-box__status--ok">
                      <span>
                        Code <strong>{quote.appliedPromoCode}</strong> applied (−
                        {formatUsd(quote.promoDiscountAmount ?? 0)})
                      </span>
                      <button
                        type="button"
                        className="zc-promo-box__remove"
                        onClick={() => {
                          setPromoInput('');
                          setAppliedPromoQuery('');
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  {appliedPromoQuery && quote.promoError && (
                    <div className="zc-promo-box__status zc-promo-box__status--err" role="alert">
                      {quote.promoError}
                    </div>
                  )}
                </div>

                <div className="zc-summary-totals">
                  <div className="zc-summary-row">
                    <span>Items Subtotal</span>
                    <span>{formatUsd(quote.subtotalBeforeDiscounts)}</span>
                  </div>
                  {quote.discountTotal > 0 && (
                    <div className="zc-summary-row" style={{ color: 'var(--zc-primary)', fontWeight: 600 }}>
                      <span>
                        Discounts &amp; Savings
                        {quote.appliedPromoCode ? ` (incl. ${quote.appliedPromoCode})` : ''}
                      </span>
                      <span>−{formatUsd(quote.discountTotal)}</span>
                    </div>
                  )}
                  <div className="zc-summary-row">
                    <span>US Shipping</span>
                    <span>
                      {quote.shippingAmount === 0 ? 'FREE' : formatUsd(quote.shippingAmount)}
                    </span>
                  </div>
                  <div className="zc-summary-row">
                    <span>Est. {stateCode} Tax ({(quote.taxRate * 100).toFixed(2)}%)</span>
                    <span>{formatUsd(quote.taxAmount)}</span>
                  </div>
                  <div className="zc-summary-row zc-summary-row--total">
                    <span>Total Due (USD)</span>
                    <span>{formatUsd(quote.totalAmount)}</span>
                  </div>
                </div>
                {quote.shippingAmount > 0 && (
                  <p style={{ marginTop: 12, fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                    Free US shipping on orders over {formatUsd(quote.freeShippingThreshold)}.
                  </p>
                )}
              </>
            ) : (
              <p style={{ color: 'var(--zc-muted)' }}>Review your bag items to continue.</p>
            )}
          </aside>
        </div>
      </div>

      {/* Compact Sticky Mobile Checkout CTA Bar */}
      <div className="zc-checkout-mobile-bar" role="region" aria-label="Checkout total and submit">
        <div className="zc-checkout-mobile-bar__total">
          <span>Total ({totalItemCount})</span>
          <strong className="zc-tabular">
            {quote ? `${formatUsd(quote.totalAmount)} USD` : 'Calculating...'}
          </strong>
        </div>
        <button
          type="submit"
          form="zc-checkout-form"
          className="zc-btn zc-btn--sm"
          disabled={submitting || quoteLoading || !quote}
        >
          <Lock size={14} />
          {submitting ? 'Processing...' : 'Complete Order'}
        </button>
      </div>
    </section>
  );
}
