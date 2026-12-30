import { Globe2 } from 'lucide-react';

interface GeoBlockedBannerProps {
  country: string;
}

export function GeoBlockedBanner({ country }: GeoBlockedBannerProps) {
  return (
    <section
      className="zc-section zc-scheme-lilac"
      style={{ minHeight: '72vh', display: 'flex', alignItems: 'center' }}
    >
      <div className="zc-container" style={{ maxWidth: 640, textAlign: 'center' }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 18,
            background: 'var(--zc-paper)',
            color: 'var(--zc-primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 22,
            boxShadow: 'var(--zc-soft-shadow)',
          }}
        >
          <Globe2 size={26} strokeWidth={1.6} />
        </div>
        <p className="zc-eyebrow">United States Storefront</p>
        <h1 className="zc-heading" style={{ fontSize: 'clamp(2rem, 4vw, 2.9rem)', marginTop: 12 }}>
          Currently Serving the United States
        </h1>
        <p style={{ color: 'var(--zc-muted)', marginTop: 16, fontSize: '1rem', lineHeight: 1.75 }}>
          Zebra Creation ships exclusively to valid United States addresses in USD ($). Our store
          detected access from <strong>{country}</strong>, so shopping and checkout are restricted
          outside the US.
        </p>
        <p style={{ color: 'var(--zc-muted)', marginTop: 12, fontSize: '0.9rem' }}>
          If you are traveling or using a VPN, please disable your VPN to continue browsing.
        </p>
      </div>
    </section>
  );
}
