import { useState } from 'react';
import type { FormEvent } from 'react';
import { storefrontApi } from '../lib/api';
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
        <div className="zc-footer__grid">
          <div>
            <p className="zc-eyebrow" style={{ marginBottom: 8 }}>
              Newsletter
            </p>
            <h3 className="zc-footer__heading" style={{ fontSize: '1.55rem' }}>
              A Little Inspiration, Delivered
            </h3>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--zc-muted)', maxWidth: 360 }}>
              Be the first to discover new subject-inspired prints, seasonal classroom edits, and
              occasionwear drops.
            </p>
            {subscribed ? (
              <p
                style={{
                  marginTop: 16,
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: 'rgba(148, 30, 118, 0.08)',
                  color: 'var(--zc-primary)',
                  fontSize: '0.9rem',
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
            <h4 className="zc-footer__heading">Shop</h4>
            <ul className="zc-footer__links">
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'skater-dresses-zebra-creation' })}
                >
                  Teacher Dresses
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'skirts' })}
                >
                  Teacher Skirts
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'best-selling' })}
                >
                  Teacher Favorites
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'event-dress' })}
                >
                  The Occasion Edit
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="zc-footer__heading">Subjects</h4>
            <ul className="zc-footer__links">
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'math-teacher-clothing' })}
                >
                  Math Teacher
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'science-teacher-clothing' })}
                >
                  Science Teacher
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'english-teacher-clothing' })}
                >
                  English Teacher
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'art-teacher-clothing' })}
                >
                  Art Teacher
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'collection', handle: 'history-teacher-clothing' })}
                >
                  History Teacher
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="zc-footer__heading">Care &amp; Info</h4>
            <ul className="zc-footer__links">
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'account' })}
                >
                  Track Order / Account
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'contact' })}
                >
                  Contact Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'policy', handle: 'shipping-policy' })}
                >
                  Shipping Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'policy', handle: 'refund-policy' })}
                >
                  Refund Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'policy', handle: 'privacy-policy' })}
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="zc-footer__link"
                  onClick={() => onNavigate({ name: 'admin' })}
                >
                  Admin Portal
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="zc-footer__bottom">
          <span>© {new Date().getFullYear()} Zebra Creation. All rights reserved.</span>
          <div className="zc-footer__policies">
            <span>Sizes XS–2XL</span>
            <span>USD ($) · Ships across the USA</span>
            <a
              href="https://zebracreation.store/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'underline' }}
            >
              zebracreation.store
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
