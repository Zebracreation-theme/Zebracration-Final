import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Product } from '../types/store';
import { ProductCard } from './ProductCard';

interface RecentlyViewedCarouselProps {
  products: Product[];
  favoriteIds: string[];
  onToggleFavorite: (productId: string) => void;
  onSelectProduct: (handle: string) => void;
  onQuickAdd: (product: Product) => void;
  onClearHistory: () => void;
}

export function RecentlyViewedCarousel({
  products,
  favoriteIds,
  onToggleFavorite,
  onSelectProduct,
  onQuickAdd,
  onClearHistory,
}: RecentlyViewedCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const syncScrollControls = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (el) {
      el.scrollLeft = 0;
    }
    syncScrollControls();
    window.addEventListener('resize', syncScrollControls);
    return () => window.removeEventListener('resize', syncScrollControls);
  }, [products, syncScrollControls]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const firstSlide = el.querySelector<HTMLElement>('.zc-recent-slide');
    const step = firstSlide ? firstSlide.offsetWidth + 20 : Math.max(260, el.clientWidth * 0.75);
    el.scrollBy({ left: direction * step * 2, behavior: 'smooth' });
  };

  if (products.length === 0) {
    return null;
  }

  return (
    <section className="zc-recent-section" aria-labelledby="recently-viewed-heading">
      <div className="zc-recent-head">
        <div>
          <p className="zc-eyebrow">Your Browsing Trail</p>
          <h2
            id="recently-viewed-heading"
            className="zc-heading"
            style={{ fontSize: 'clamp(1.75rem, 2.8vw, 2.3rem)', marginTop: 6 }}
          >
            Recently Viewed Styles
          </h2>
        </div>

        <div className="zc-recent-controls">
          <button
            type="button"
            className="zc-reviews__clear-filter"
            onClick={onClearHistory}
          >
            Clear history
          </button>
          <div className="zc-recent-nav" role="group" aria-label="Scroll recently viewed styles">
            <button
              type="button"
              className="zc-carousel-arrow"
              aria-label="Previous recently viewed styles"
              disabled={!canScrollPrev}
              onClick={() => scrollByStep(-1)}
            >
              <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="zc-carousel-arrow"
              aria-label="Next recently viewed styles"
              disabled={!canScrollNext}
              onClick={() => scrollByStep(1)}
            >
              <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={trackRef}
        className="zc-recent-track"
        role="region"
        aria-label="Recently viewed styles carousel"
        tabIndex={0}
        onScroll={syncScrollControls}
      >
        {products.map((product) => (
          <div key={product.id} className="zc-recent-slide">
            <ProductCard
              product={product}
              isFavorite={favoriteIds.includes(product.id)}
              onToggleFavorite={onToggleFavorite}
              onSelect={onSelectProduct}
              onQuickAdd={onQuickAdd}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
