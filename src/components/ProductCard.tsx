import type { Product } from '../types/store';

interface ProductCardProps {
  product: Product;
  onSelect: (handle: string) => void;
  onQuickAdd: (product: Product) => void;
}

export function ProductCard({ product, onSelect, onQuickAdd }: ProductCardProps) {
  return (
    <article className="zc-product-card">
      <div className="zc-product-card__media" onClick={() => onSelect(product.handle)}>
        <img
          src={product.image}
          alt={product.title}
          className="zc-product-card__img"
          loading="lazy"
        />
        {product.badge && <span className="zc-product-card__badge">{product.badge}</span>}
        <button
          type="button"
          className="zc-product-card__quick"
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd(product);
          }}
        >
          Quick Add · Size M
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
          <span>${product.price.toFixed(2)}</span>
          {product.compareAtPrice && (
            <span className="zc-product-card__compare">${product.compareAtPrice.toFixed(2)}</span>
          )}
        </div>
      </div>
    </article>
  );
}
