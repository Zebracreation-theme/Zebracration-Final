import { useState } from 'react';
import type { FormEvent } from 'react';
import { PackageSearch, ArrowRight } from 'lucide-react';
import { isValidTrackingNumber, normalizeTrackingNumberInput } from '../../shared/tracking';
import { storefrontApi } from '../lib/api';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type { AppView } from '../types/store';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const [email, setEmail] = useState('');
  const [newsletterError, setNewsletterError] = useState<string | null>(null);
  const [website, setWebsite] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [trackingIdInput, setTrackingIdInput] = useState('');
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackingNavigating, setTrackingNavigating] = useState(false);

  const handleTrackSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = normalizeTrackingNumberInput(trackingIdInput);
    if (!clean) {
      setTrackingError('Please enter your Tracking ID.');
      return;
    }
    if (!isValidTrackingNumber(clean)) {
      setTrackingError('Enter a valid Tracking ID (6–80 letters, numbers, or hyphens).');
      return;
    }
    setTrackingError(null);
    setTrackingNavigating(true);
    onNavigate({ name: 'track', trackingId: clean });
    window.setTimeout(() => setTrackingNavigating(false), 300);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNewsletterError(null);
    try {
      await storefrontApi.subscribeNewsletter(email.trim(), website);
      setSubscribed(true);
      setEmail('');
      setWebsite('');
    } catch (err) {
      setNewsletterError(err instanceof Error ? err.message : 'Unable to subscribe right now. Please try again.');
    }
  };

  return (
    <footer className="zc-footer">
      <div className="zc-container">
        <div className="zc-footer__grid zc-footer__grid--5">
          <div>
            <p className="zc-eyebrow" style={{ marginBottom: 8 }}>
              Newsletter
            </p>
            <h3 className="zc-footer__heading" style={{ fontSize: '1.5rem' }}>
              New Prints, Thoughtfully Released
            </h3>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--zc-muted)', maxWidth: 320 }}>
              Be first to see new department drops, curated aesthetics, seasonal edits, and Back to
              School classroom collections.
            </p>
            {subscribed ? (
              <p
                style={{
                  marginTop: 14,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'rgba(148, 30, 118, 0.08)',
                  color: 'var(--zc-primary)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                }}
              >
                Welcome to Zebra Creation — you are on the list.
              </p>
            ) : (
              <form className="zc-newsletter-form" onSubmit={handleSubmit}>
                <input
                  className="zc-honeypot"
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your email address"
                  aria-label="Email address"
                  className="zc-input"
                />
                <button type="submit" className="zc-btn zc-btn--sm" style={{ minHeight: 46 }}>
                  Join
                </button>
              </form>
            )}
            {newsletterError && <p className="zc-form-error" role="alert">{newsletterError}</p>}
          </div>

          <div>
            <h4 className="zc-footer__heading">Departments</h4>
            <ul className="zc-footer__links">
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'dresses' })}>Dresses</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'tops' })}>Tops</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'leggings' })}>Leggings</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'bottoms' })}>Bottoms</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'event-dress' })}>Occasion Edit</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'all' })}>All Styles</button></li>
            </ul>
          </div>

          <div>
            <h4 className="zc-footer__heading">Style &amp; Seasonal</h4>
            <ul className="zc-footer__links">
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'styles' })}>Shop by Style Hub</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'dark-academia' })}>Dark Academia</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'cottagecore' })}>Cottagecore</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'celestial' })}>Celestial</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'spring' })}>Spring</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'summer' })}>Summer</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'fall' })}>Fall</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'collection', handle: 'winter' })}>Winter</button></li>
            </ul>
          </div>

          <div>
            <h4 className="zc-footer__heading">Back to School</h4>
            <ul className="zc-footer__links">
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school' })}>Teacher Hub</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school', garment: 'teacher-dresses' })}>Teacher Dresses</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school', garment: 'teacher-sweatshirts' })}>Teacher Sweatshirts</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school', garment: 'teacher-skirts' })}>Teacher Skirts</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school', role: 'stem' })}>STEM &amp; Science</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'back-to-school', role: 'librarian' })}>Librarians</button></li>
            </ul>
          </div>

          <div>
            <h4 className="zc-footer__heading">Care &amp; Info</h4>
            <ul className="zc-footer__links">
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'size-guide' })}>Size &amp; Fit Guide</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'track' })}>Track Your Order</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'account' })}>Customer Account</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'contact' })}>Contact Us</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'policy', handle: 'shipping-policy' })}>Shipping Policy</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'policy', handle: 'refund-policy' })}>Refund Policy</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'policy', handle: 'privacy-policy' })}>Privacy Policy</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => onNavigate({ name: 'policy', handle: 'terms-and-conditions' })}>Terms &amp; Conditions</button></li>
              <li><button type="button" className="zc-footer__link" onClick={() => window.dispatchEvent(new Event('zc:open-cookie-settings'))}>Cookie Preferences</button></li>
            </ul>
          </div>
        </div>

        <div className="zc-footer__utility">
          <div className="zc-footer__track-panel">
            <div className="zc-footer__track-head">
              <span className="zc-footer__track-icon" aria-hidden="true">
                <PackageSearch size={19} strokeWidth={1.75} />
              </span>
              <span className="zc-footer__track-copy">
                <strong>Track Your Order</strong>
                <span>Enter your Tracking ID for shipment status &amp; updates</span>
              </span>
            </div>
            <form
              className="zc-footer__track-form"
              onSubmit={handleTrackSubmit}
              noValidate
            >
              <label htmlFor="footer-tracking-id-input" className="zc-sr-only">
                Tracking ID
              </label>
              <input
                id="footer-tracking-id-input"
                type="text"
                className="zc-input zc-footer__track-input"
                placeholder="Enter Tracking ID"
                value={trackingIdInput}
                onChange={(e) => {
                  setTrackingIdInput(e.target.value);
                  if (trackingError) setTrackingError(null);
                }}
                aria-invalid={Boolean(trackingError)}
                aria-describedby={trackingError ? 'footer-tracking-error' : undefined}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="submit"
                className="zc-btn zc-btn--sm zc-footer__track-btn"
                disabled={trackingNavigating}
              >
                <span>{trackingNavigating ? 'Opening...' : 'Track Order'}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </form>
            {trackingError && (
              <p id="footer-tracking-error" className="zc-footer__track-error" role="alert">
                {trackingError}
              </p>
            )}
          </div>

          <PaymentMethodsStrip label="Accepted Payment Methods" align="right" compact />
        </div>

        <div className="zc-footer__bottom">
          <span>© {new Date().getFullYear()} Zebra Creation. All rights reserved.</span>
          <div className="zc-footer__policies">
            <span>Sizes XS–2XL</span>
            <span>USD ($) · Ships across the USA</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
