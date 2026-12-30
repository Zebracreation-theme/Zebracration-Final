import { formatUsd } from '../lib/usStates';
import type { Product } from '../types/store';

interface ProductCardProps {
  product: Product;
  onSelect: (handle: string) => void;
  onQuickAdd: (product: Product) => void;
}

export function ProductCard({ product, onSelect, onQuickAdd }: ProductCardProps) {
  const isOutOfStock = product.totalStock <= 0;
  const preferredVariant =
    product.variants.find((v) => v.isActive && v.size === 'M' && v.stock > 0) ??
    product.variants.find((v) => v.isActive && v.stock > 0);

  return (
    <article className="zc-product-card">
      <div className="zc-product-card__media" onClick={() => onSelect(product.handle)}>
        <img
          src={product.image}
          alt={product.imageAlt || product.title}
          className="zc-product-card__img"
          loading="lazy"
        />
        {isOutOfStock ? (
          <span className="zc-product-card__badge">Sold Out</span>
        ) : (
          product.badge && <span className="zc-product-card__badge">{product.badge}</span>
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
        <div className="zc-product-card__price">
          <span>{formatUsd(product.price)}</span>
          {product.compareAtPrice && product.compareAtPrice > product.price && (
            <span className="zc-product-card__compare">{formatUsd(product.compareAtPrice)}</span>
          )}
        </div>
        {product.discountSavings > 0 && (
          <span className="zc-savings-tag" style={{ marginTop: 6 }}>
            Save {formatUsd(product.discountSavings)}
          </span>
        )}
      </div>
    </article>
  );
}
