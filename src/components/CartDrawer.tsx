import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem, Product } from '../types/store';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  onClose: () => void;
  onUpdateQty: (productId: string, size: string, delta: number) => void;
  onRemove: (productId: string, size: string) => void;
  onClear: () => void;
}

export function CartDrawer({
  open,
  items,
  products,
  onClose,
  onUpdateQty,
  onRemove,
  onClear,
}: CartDrawerProps) {
  const [checkedOut, setCheckedOut] = useState(false);

  if (!open) return null;

  const enriched = items
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      return product ? { ...item, product } : null;
    })
    .filter(Boolean) as Array<CartItem & { product: Product }>;

  const subtotal = enriched.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const handleCheckout = () => {
    setCheckedOut(true);
    setTimeout(() => {
      onClear();
    }, 350);
  };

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
            onClick={() => {
              setCheckedOut(false);
              onClose();
            }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="zc-drawer__body">
          {checkedOut ? (
            <div style={{ textAlign: 'center', padding: '48px 16px' }}>
              <p className="zc-eyebrow" style={{ marginBottom: 12 }}>
                Order Preview Complete
              </p>
              <h3 className="zc-heading" style={{ fontSize: '1.8rem', marginBottom: 14 }}>
                Thank you for browsing Zebra Creation
              </h3>
              <p style={{ color: 'var(--zc-muted)', fontSize: '0.94rem', marginBottom: 24 }}>
                Your bag has been cleared. Checkout connects to Shopify payments when deployed to a
                live storefront.
              </p>
              <button
                type="button"
                className="zc-btn"
                onClick={() => {
                  setCheckedOut(false);
                  onClose();
                }}
              >
                Continue Exploring
              </button>
            </div>
          ) : enriched.length === 0 ? (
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
            enriched.map((item) => (
              <div key={`${item.productId}-${item.size}`} className="zc-cart-item">
                <img
                  src={item.product.image}
                  alt={item.product.title}
                  className="zc-cart-item__img"
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: '0.94rem', lineHeight: 1.35 }}>
                      {item.product.title}
                    </strong>
                    <button
                      type="button"
                      onClick={() => onRemove(item.productId, item.size)}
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
                    Size {item.size} · ${item.product.price.toFixed(2)}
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
                        onClick={() => onUpdateQty(item.productId, item.size, -1)}
                      >
                        <Minus size={13} />
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => onUpdateQty(item.productId, item.size, 1)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <strong style={{ fontSize: '0.92rem' }}>
                      ${(item.product.price * item.quantity).toFixed(2)}
                    </strong>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {enriched.length > 0 && !checkedOut && (
          <div className="zc-drawer__foot">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: 8,
              }}
            >
              <span style={{ fontWeight: 600 }}>Subtotal</span>
              <span style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                ${subtotal.toFixed(2)}
              </span>
            </div>
            <p style={{ margin: '0 0 16px', fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
              Shipping and taxes calculated at checkout.
            </p>
            <button type="button" className="zc-btn zc-btn--full" onClick={handleCheckout}>
              Check Out
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
