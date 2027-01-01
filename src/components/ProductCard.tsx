import { Heart, ImageOff, Star } from 'lucide-react';
import { formatUsd } from '../lib/usStates';
import type { Product } from '../types/store';

interface ProductCardProps {
  product: Product;
  onSelect: (handle: string) => void;
  onQuickAdd: (product: Product) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (productId: string) => void;
}

export function ProductCard({
  product,
  onSelect,
  onQuickAdd,
  isFavorite = false,
  onToggleFavorite,
}: ProductCardProps) {
  const isOutOfStock = product.totalStock <= 0;
  const preferredVariant =
    product.variants.find((v) => v.isActive && v.size === 'M' && v.stock > 0) ??
    product.variants.find((v) => v.isActive && v.stock > 0);

  return (
    <article className="zc-product-card">
      <div className="zc-product-card__media" onClick={() => onSelect(product.handle)}>
        {product.image ? (
          <img
            src={product.image}
            alt={product.imageAlt || product.title}
            className="zc-product-card__img"
            loading="lazy"
          />
        ) : (
          <div
            className="zc-product-card__img"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--zc-surface-card)',
              color: 'var(--zc-muted)',
            }}
            aria-label={`No image uploaded for ${product.title}`}
          >
            <ImageOff size={28} aria-hidden="true" />
          </div>
        )}
        {isOutOfStock ? (
          <span className="zc-product-card__badge">Sold Out</span>
        ) : (
          product.badge && <span className="zc-product-card__badge">{product.badge}</span>
        )}
        {onToggleFavorite && (
          <button
            type="button"
            className={`zc-product-card__fav ${isFavorite ? 'zc-product-card__fav--active' : ''}`}
            aria-label={isFavorite ? `Remove ${product.title} from favorites` : `Save ${product.title} to favorites`}
            aria-pressed={isFavorite}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product.id);
            }}
          >
            <Heart size={16} strokeWidth={1.8} fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="zc-product-card__quick"
          disabled={isOutOfStock || !preferredVariant}
          onClick={(e) => {
            e.stopPropagation();
            if (!isOutOfStock && preferredVariant) onQuickAdd(product);
          }}
        >
          {isOutOfStock
            ? 'Out of Stock'
            : `Quick Add · Size ${preferredVariant?.size ?? 'M'}`}
        </button>
      </div>

      <div className="zc-product-card__info">
        <span className="zc-product-card__subject">{product.subject}</span>
        <button
          type="button"
          className="zc-product-card__title"
          onClick={() => onSelect(product.handle)}
        >
          {product.title}
        </button>
        <div className="zc-product-card__price zc-tabular">
          <span>{formatUsd(product.price)}</span>
          {product.compareAtPrice && product.compareAtPrice > product.price && (
            <span className="zc-product-card__compare">{formatUsd(product.compareAtPrice)}</span>
          )}
        </div>
        {(product.reviewCount ?? 0) > 0 && (
          <div className="zc-product-card__rating zc-tabular">
            <Star size={12} strokeWidth={1.8} className="zc-star--filled" aria-hidden="true" />
            <span>{(product.ratingAverage ?? 0).toFixed(1)}</span>
            <span className="zc-product-card__rating-muted">({product.reviewCount})</span>
            {product.fitConsensusLabel && (
              <>
                <span className="zc-product-card__rating-muted" aria-hidden="true">·</span>
                <span className="zc-product-card__fit-label">{product.fitConsensusLabel}</span>
              </>
            )}
          </div>
        )}
        {product.discountSavings > 0 && (
          <span className="zc-savings-tag" style={{ marginTop: 6 }}>
            Save {formatUsd(product.discountSavings)}
          </span>
        )}
      </div>
    </article>
  );
}
