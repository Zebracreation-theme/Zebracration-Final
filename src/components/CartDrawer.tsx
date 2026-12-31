import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatUsd } from '../lib/usStates';
import { PaymentMethodsStrip } from './PaymentMethodsStrip';
import type { CartItem, Product } from '../types/store';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  freeShippingThreshold?: number;
  onClose: () => void;
  onUpdateQty: (variantId: string, delta: number) => void;
  onRemove: (variantId: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  products,
  freeShippingThreshold = 100,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const enriched = items
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (!product || !variant) return null;
      const unitRegular = variant.regularPrice;
      const unitCurrent =
        product.regularPrice > 0 && product.discountSavings > 0
          ? Math.max(0, Math.round((unitRegular - (product.discountSavings / product.regularPrice) * unitRegular) * 100) / 100)
          : variant.salePrice !== null && variant.salePrice < unitRegular
            ? variant.salePrice
            : unitRegular;
      return {
        ...item,
        product,
        variant,
        unitRegular,
        unitCurrent,
      };
    })
    .filter(Boolean) as Array<
    CartItem & {
      product: Product;
      variant: Product['variants'][number];
      unitRegular: number;
      unitCurrent: number;
    }
  >;

  const subtotal = enriched.reduce((sum, item) => sum + item.unitCurrent * item.quantity, 0);
  const totalSavings = enriched.reduce(
    (sum, item) => sum + Math.max(0, item.unitRegular - item.unitCurrent) * item.quantity,
    0,
  );
  const safeThreshold = Math.max(1, freeShippingThreshold);
  const remainingForFreeShip = Math.max(0, safeThreshold - subtotal);
  const shippingProgress = Math.min(100, Math.round((subtotal / safeThreshold) * 100));

  return (
    <div className="zc-backdrop" onClick={onClose}>
      <aside
        className="zc-drawer"
        role="dialog"
        aria-label="Your shopping bag"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="zc-drawer__head">
          <h2 className="zc-heading" style={{ fontSize: '1.5rem' }}>
            Your Bag ({enriched.reduce((acc, i) => acc + i.quantity, 0)})
          </h2>
          <button
            type="button"
            className="zc-icon-btn"
            aria-label="Close bag"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {enriched.length > 0 && freeShippingThreshold > 0 && (
          <div className="zc-shipping-bar" role="status" aria-live="polite">
            <p className="zc-shipping-bar__text">
              {remainingForFreeShip > 0 ? (
                <>
                  Add <strong className="zc-tabular">{formatUsd(remainingForFreeShip)}</strong> more
                  to unlock <strong>free US shipping</strong>
                </>
              ) : (
                <>You&apos;ve unlocked <strong>free US shipping</strong>!</>
              )}
            </p>
            <div className="zc-shipping-bar__track" aria-hidden="true">
              <div
                className="zc-shipping-bar__fill"
                style={{ width: `${shippingProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="zc-drawer__body">
          {enriched.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '64px 16px' }}>
              <ShoppingBag
                size={36}
                strokeWidth={1.3}
                style={{ color: 'var(--zc-muted)', margin: '0 auto 14px' }}
              />
              <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Your bag is empty</p>
              <p style={{ margin: '0 0 24px', color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
                Explore teacher dresses, subject prints, and the Occasion Edit.
              </p>
              <button type="button" className="zc-btn zc-btn--secondary" onClick={onClose}>
                Continue Shopping
              </button>
            </div>
          ) : (
            enriched.map((item) => {
              const atStockCap = item.quantity >= item.variant.stock;
              return (
                <div key={item.variantId} className="zc-cart-item">
                  <img
                    src={item.product.image}
                    alt={item.product.imageAlt || item.product.title}
                    className="zc-cart-item__img"
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: '0.94rem', lineHeight: 1.35 }}>
                        {item.product.title}
                      </strong>
                      <button
                        type="button"
                        onClick={() => onRemove(item.variantId)}
                        aria-label={`Remove ${item.product.title}`}
                        style={{
                          background: 'none',
                          border: 0,
                          color: 'var(--zc-muted)',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                      {item.color} · Size {item.size} · {formatUsd(item.unitCurrent)}
                    </span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--zc-muted)' }}>
                      {item.variant.stock > 0
                        ? `Only ${item.variant.stock} available`
                        : 'Out of stock'}
                    </span>
                    <div
                      style={{
                        marginTop: 'auto',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div className="zc-qty">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => onUpdateQty(item.variantId, -1)}
                        >
                          <Minus size={13} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={atStockCap}
                          onClick={() => onUpdateQty(item.variantId, 1)}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                      <strong style={{ fontSize: '0.92rem' }}>
                        {formatUsd(item.unitCurrent * item.quantity)}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {enriched.length > 0 && (
          <div className="zc-drawer__foot">
            {totalSavings > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: 6,
                  fontSize: '0.86rem',
                  color: 'var(--zc-primary)',
                  fontWeight: 600,
                }}
              >
                <span>Estimated Savings</span>
                <span>−{formatUsd(totalSavings)}</span>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: 8,
              }}
            >
              <span style={{ fontWeight: 600 }}>Subtotal (USD)</span>
              <span style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {formatUsd(subtotal)}
              </span>
            </div>
            <p style={{ margin: '0 0 16px', fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
              US shipping, final discounts, and state sales tax verified at checkout.
            </p>
            <button
              type="button"
              className="zc-btn zc-btn--full"
              onClick={() => {
                onClose();
                onCheckout();
              }}
            >
              Check Out
            </button>
            <div style={{ marginTop: 14 }}>
              <PaymentMethodsStrip label="Secure Checkout · USD ($)" showLock compact />
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
