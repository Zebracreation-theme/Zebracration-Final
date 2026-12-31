import { Lock } from 'lucide-react';

interface PaymentMethodsStripProps {
  label?: string;
  align?: 'left' | 'center' | 'right';
  compact?: boolean;
  showLock?: boolean;
}

export function PaymentMethodsStrip({
  label,
  align = 'center',
  compact = false,
  showLock = false,
}: PaymentMethodsStripProps) {
  return (
    <div
      className={`zc-pay-strip zc-pay-strip--${align}${compact ? ' zc-pay-strip--compact' : ''}`}
      aria-label={label || 'Accepted payment methods'}
    >
      {(label || showLock) && (
        <div className="zc-pay-strip__label">
          {showLock && <Lock size={12} strokeWidth={2.2} aria-hidden="true" />}
          <span>{label || 'Guaranteed Safe Checkout · USD ($)'}</span>
        </div>
      )}
      <ul className="zc-pay-strip__list" role="list">
        <li className="zc-pay-badge" title="Visa">
          <svg viewBox="0 0 48 16" width="34" height="12" aria-label="Visa" role="img">
            <text
              x="24"
              y="13"
              textAnchor="middle"
              fill="#1A1F71"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="14.5"
              letterSpacing="-0.5"
            >
              VISA
            </text>
          </svg>
        </li>

        <li className="zc-pay-badge" title="Mastercard">
          <svg viewBox="0 0 36 22" width="28" height="17" aria-label="Mastercard" role="img">
            <circle cx="13.5" cy="11" r="8.2" fill="#EB001B" />
            <circle cx="22.5" cy="11" r="8.2" fill="#F79E1B" fillOpacity="0.92" />
            <path
              d="M18 4.45A8.17 8.17 0 0 1 20.8 11 8.17 8.17 0 0 1 18 17.55 8.17 8.17 0 0 1 15.2 11 8.17 8.17 0 0 1 18 4.45Z"
              fill="#FF5F00"
            />
          </svg>
        </li>

        <li className="zc-pay-badge zc-pay-badge--amex" title="American Express">
          <svg viewBox="0 0 48 16" width="34" height="12" aria-label="American Express" role="img">
            <text
              x="24"
              y="12.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="800"
              fontSize="10.5"
              letterSpacing="0.4"
            >
              AMEX
            </text>
          </svg>
        </li>

        <li className="zc-pay-badge" title="Discover">
          <svg viewBox="0 0 58 16" width="42" height="12" aria-label="Discover" role="img">
            <text
              x="2"
              y="12"
              fill="#231F20"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="800"
              fontSize="9.5"
              letterSpacing="0.2"
            >
              DISC
            </text>
            <circle cx="31.5" cy="8.5" r="4.1" fill="#F47216" />
            <text
              x="36.5"
              y="12"
              fill="#231F20"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="800"
              fontSize="9.5"
              letterSpacing="0.2"
            >
              VER
            </text>
          </svg>
        </li>

        <li className="zc-pay-badge" title="PayPal">
          <svg viewBox="0 0 56 16" width="40" height="12" aria-label="PayPal" role="img">
            <text
              x="28"
              y="12.5"
              textAnchor="middle"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="12"
              letterSpacing="-0.3"
            >
              <tspan fill="#003087">Pay</tspan>
              <tspan fill="#0079C1">Pal</tspan>
            </text>
          </svg>
        </li>

        <li className="zc-pay-badge" title="Payoneer">
          <svg viewBox="0 0 66 16" width="48" height="12" aria-label="Payoneer" role="img">
            <circle
              cx="8.5"
              cy="8"
              r="5.2"
              fill="none"
              stroke="#FF4800"
              strokeWidth="2.4"
            />
            <text
              x="17"
              y="11.8"
              fill="#231F20"
              fontFamily="Arial, Helvetica, sans-serif"
              fontWeight="700"
              fontSize="10"
              letterSpacing="-0.1"
            >
              Payoneer
            </text>
          </svg>
        </li>
      </ul>
    </div>
  );
}
