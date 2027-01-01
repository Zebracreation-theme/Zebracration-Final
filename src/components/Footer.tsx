import { useState } from 'react';
import type { FormEvent } from 'react';
import { PackageSearch, ArrowRight } from 'lucide-react';
import { storefrontApi } from '../lib/api';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type { AppView } from '../types/store';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      await storefrontApi.subscribeNewsletter(email.trim());
    } catch {
      // keep UX clean
    }
    setSubscribed(true);
    setEmail('');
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
            </ul>
          </div>
        </div>

        <div className="zc-footer__utility">
          <button
            type="button"
            className="zc-footer__track"
            onClick={() => onNavigate({ name: 'track' })}
          >
            <span className="zc-footer__track-icon" aria-hidden="true">
              <PackageSearch size={19} strokeWidth={1.75} />
            </span>
            <span className="zc-footer__track-copy">
              <strong>Track Your Order</strong>
              <span>Live US carrier updates &amp; fulfillment status</span>
            </span>
            <ArrowRight size={16} className="zc-footer__track-arrow" aria-hidden="true" />
          </button>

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
