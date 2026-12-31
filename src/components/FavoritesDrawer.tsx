import { Heart, Trash2, X } from 'lucide-react';
import { formatUsd } from '../lib/usStates';
import type { Product } from '../types/store';

interface FavoritesDrawerProps {
  open: boolean;
  favoriteIds: string[];
  products: Product[];
  onClose: () => void;
  onRemove: (productId: string) => void;
  onSelectProduct: (handle: string) => void;
  onExploreAll: () => void;
}

export function FavoritesDrawer({
  open,
  favoriteIds,
  products,
  onClose,
  onRemove,
  onSelectProduct,
  onExploreAll,
}: FavoritesDrawerProps) {
  if (!open) return null;

  const savedProducts = favoriteIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  return (
    <div className="zc-backdrop" onClick={onClose}>
      <aside
        className="zc-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Saved favorites"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="zc-drawer__head">
          <h2 className="zc-heading" style={{ fontSize: '1.5rem' }}>
            Saved Favorites ({savedProducts.length})
          </h2>
          <button
            type="button"
            className="zc-icon-btn"
            aria-label="Close favorites"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="zc-drawer__body">
          {savedProducts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '64px 16px' }}>
              <Heart
                size={36}
                strokeWidth={1.3}
                style={{ color: 'var(--zc-muted)', margin: '0 auto 14px' }}
                aria-hidden="true"
              />
              <p style={{ margin: '0 0 8px', fontWeight: 600 }}>No saved favorites yet</p>
              <p style={{ margin: '0 0 24px', color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
                Tap the heart on any dress, skirt, or sweatshirt to keep it handy for later.
              </p>
              <button
                type="button"
                className="zc-btn zc-btn--secondary"
                onClick={() => {
                  onClose();
                  onExploreAll();
                }}
              >
                Explore All Styles
              </button>
            </div>
          ) : (
            savedProducts.map((product) => (
              <div key={product.id} className="zc-cart-item">
                <button
                  type="button"
                  className="zc-fav-thumb-btn"
                  onClick={() => {
                    onClose();
                    onSelectProduct(product.handle);
                  }}
                  aria-label={`View ${product.title}`}
                >
                  <img
                    src={product.image}
                    alt={product.imageAlt || product.title}
                    className="zc-cart-item__img"
                  />
                </button>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <button
                      type="button"
                      className="zc-fav-title-btn"
                      onClick={() => {
                        onClose();
                        onSelectProduct(product.handle);
                      }}
                    >
                      {product.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(product.id)}
                      aria-label={`Remove ${product.title} from favorites`}
                      style={{
                        background: 'none',
                        border: 0,
                        color: 'var(--zc-muted)',
                        cursor: 'pointer',
                        padding: 2,
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                    {product.subject} · {product.totalStock > 0 ? 'In stock' : 'Sold out'}
                  </span>
                  <div
                    style={{
                      marginTop: 'auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <strong className="zc-tabular" style={{ fontSize: '0.94rem' }}>
                      {formatUsd(product.price)}
                    </strong>
                    <button
                      type="button"
                      className="zc-btn zc-btn--outline zc-btn--sm"
                      style={{ minHeight: 34, padding: '0 14px', fontSize: '0.72rem' }}
                      onClick={() => {
                        onClose();
                        onSelectProduct(product.handle);
                      }}
                    >
                      View Style
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
