import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, CreditCard, Lock, ShieldCheck, Wallet } from 'lucide-react';
import { storefrontApi } from '../lib/api';
import { formatUsd, isValidUsZip, US_STATES } from '../lib/usStates';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type { CartItem, CheckoutQuote, CustomerUser, PaymentMethod } from '../types/store';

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
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('NY');
  const [zip, setZip] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paypal');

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

  return (
    <section className="zc-section zc-scheme-paper">
      <div className="zc-container">
        <button
          type="button"
          className="zc-btn zc-btn--text"
          style={{ marginBottom: 24 }}
          onClick={onBack}
        >
          <ArrowLeft size={16} /> Back to Store
        </button>

        <div style={{ marginBottom: 28 }}>
          <p className="zc-eyebrow">United States Checkout · USD ($)</p>
          <h1 className="zc-heading" style={{ fontSize: 'clamp(2rem, 3.6vw, 2.9rem)', marginTop: 8 }}>
            Complete Your Order
          </h1>
        </div>

        <div className="zc-checkout-grid">
          <form onSubmit={handleSubmit} className="zc-card-panel">
            <h2 className="zc-heading" style={{ fontSize: '1.45rem', marginBottom: 18 }}>
              US Shipping Details
            </h2>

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
                  className="zc-input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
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
                  className="zc-input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Brooklyn"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="chk-state">
                  State *
                </label>
                <select
                  id="chk-state"
                  className="zc-input"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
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
                  required
                  className="zc-input"
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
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

              <div className="zc-field zc-field--full">
                <label className="zc-label" htmlFor="chk-notes">
                  Order Notes (Optional)
                </label>
                <textarea
                  id="chk-notes"
                  className="zc-textarea"
                  style={{ minHeight: 78 }}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions..."
                />
              </div>
            </div>

            <div style={{ marginTop: 28, paddingTop: 22, borderTop: '1px solid var(--zc-line)' }}>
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
    </section>
  );
}
