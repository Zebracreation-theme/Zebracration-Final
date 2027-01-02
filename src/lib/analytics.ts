const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim() ?? '';
const CONSENT_KEY = 'zc-cookie-consent-v1';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function hasAnalyticsConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}

export function loadAnalyticsAfterConsent(): boolean {
  if (!hasAnalyticsConsent() || !/^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID)) return false;
  if (document.getElementById('zc-google-analytics')) return true;

  window.dataLayer = window.dataLayer ?? [];
  window.gtag = (...args: unknown[]) => window.dataLayer?.push(args);
  window.gtag('js', new Date());
  window.gtag('consent', 'default', { analytics_storage: 'denied' });
  window.gtag('consent', 'update', { analytics_storage: 'granted' });
  window.gtag('config', GA_MEASUREMENT_ID, { send_page_view: false });

  const script = document.createElement('script');
  script.id = 'zc-google-analytics';
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  script.onerror = () => {
    script.remove();
    delete window.gtag;
    delete window.dataLayer;
  };
  document.head.appendChild(script);
  return true;
}

export function disableAnalyticsAfterConsent(): void {
  if (window.gtag) {
    window.gtag('consent', 'update', { analytics_storage: 'denied' });
  }
  document.getElementById('zc-google-analytics')?.remove();
  delete window.gtag;
  delete window.dataLayer;
}

export function trackPageView(pathname: string): void {
  if (!hasAnalyticsConsent() || !window.gtag || !/^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID)) return;
  window.gtag('event', 'page_view', {
    page_path: pathname,
    page_title: document.title,
    page_location: `${window.location.origin}${pathname}`,
  });
}
