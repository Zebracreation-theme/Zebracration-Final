import { useEffect, useState } from 'react';
import {
  disableAnalyticsAfterConsent,
  hasAnalyticsConsent,
  loadAnalyticsAfterConsent,
  trackPageView,
} from '../lib/analytics';

const CONSENT_KEY = 'zc-cookie-consent-v1';

type ConsentChoice = 'accepted' | 'rejected' | null;

function readConsent(): ConsentChoice {
  try {
    const choice = localStorage.getItem(CONSENT_KEY);
    return choice === 'accepted' || choice === 'rejected' ? choice : null;
  } catch {
    return null;
  }
}

export function CookieConsent({ pathname }: { pathname: string }) {
  const [choice, setChoice] = useState<ConsentChoice>(readConsent);
  const [open, setOpen] = useState(choice === null);

  useEffect(() => {
    const openPreferences = () => setOpen(true);
    window.addEventListener('zc:open-cookie-settings', openPreferences);
    return () => window.removeEventListener('zc:open-cookie-settings', openPreferences);
  }, []);

  useEffect(() => {
    if (choice === 'accepted') {
      loadAnalyticsAfterConsent();
      if (hasAnalyticsConsent()) trackPageView(pathname);
    } else if (choice === 'rejected') {
      disableAnalyticsAfterConsent();
    }
  }, [choice, pathname]);

  const saveChoice = (nextChoice: Exclude<ConsentChoice, null>) => {
    try {
      localStorage.setItem(CONSENT_KEY, nextChoice);
      setChoice(nextChoice);
      setOpen(false);
    } catch {
      setChoice(null);
      setOpen(true);
    }
  };

  if (!open) return null;

  return (
    <aside className="zc-cookie-consent" aria-label="Cookie preferences" aria-live="polite">
      <div className="zc-cookie-consent__copy">
        <strong>Privacy preferences</strong>
        <p>
          Essential storage keeps the store working. Optional analytics load only if you allow
          them; analytics are not configured until the store owner supplies a measurement ID.
        </p>
      </div>
      <div className="zc-cookie-consent__actions">
        <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={() => saveChoice('rejected')}>
          Reject optional
        </button>
        <button type="button" className="zc-btn zc-btn--sm" onClick={() => saveChoice('accepted')}>
          Allow optional
        </button>
      </div>
    </aside>
  );
}
