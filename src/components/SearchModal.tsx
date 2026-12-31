import { useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Product } from '../types/store';

interface SearchModalProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onSelectProduct: (handle: string) => void;
}

export function SearchModal({ open, products, onClose, onSelectProduct }: SearchModalProps) {
  const [query, setQuery] = useState('');

  if (!open) return null;

  const trimmed = query.trim().toLowerCase();
  const results = trimmed
    ? products.filter(
        (p) =>
          p.title.toLowerCase().includes(trimmed) ||
          p.subject.toLowerCase().includes(trimmed) ||
          p.category.toLowerCase().includes(trimmed) ||
          p.description.toLowerCase().includes(trimmed),
      )
    : products.slice(0, 4);

  return (
    <div className="zc-backdrop zc-backdrop--center" onClick={onClose}>
      <div
        className="zc-search-modal"
        role="dialog"
        aria-label="Search Zebra Creation"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '16px 22px',
            borderBottom: '1px solid var(--zc-line)',
          }}
        >
          <Search size={19} style={{ color: 'var(--zc-muted)', flexShrink: 0 }} />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search skater dresses, skater skirts, leggings, subjects, or occasionwear"
            style={{
              flex: 1,
              border: 0,
              background: 'transparent',
              color: 'var(--zc-ink)',
              fontSize: '0.98rem',
              outline: 'none',
            }}
          />
          <button type="button" className="zc-icon-btn" aria-label="Close search" onClick={onClose}>
            <X size={19} />
          </button>
        </div>

        <div style={{ padding: '18px 22px 24px', maxHeight: '62vh', overflowY: 'auto' }}>
          <p className="zc-caption" style={{ marginBottom: 14 }}>
            {trimmed ? `Results for "${query}" (${results.length})` : 'Popular Searches'}
          </p>

          {results.length === 0 ? (
            <p style={{ color: 'var(--zc-muted)', margin: '20px 0' }}>
              No matching styles found. Try searching for &ldquo;Skater&rdquo;, &ldquo;Leggings&rdquo;,
              &ldquo;Science&rdquo;, or &ldquo;Palazzo&rdquo;.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {results.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => {
                    onSelectProduct(product.handle);
                    onClose();
                    setQuery('');
                  }}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '56px 1fr auto',
                    alignItems: 'center',
                    gap: 14,
                    padding: '8px 10px',
                    border: 0,
                    borderRadius: 14,
                    background: 'transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--zc-lilac)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <img
                    src={product.image}
                    alt={product.title}
                    style={{
                      width: 56,
                      height: 72,
                      objectFit: 'cover',
                      objectPosition: 'center top',
                      borderRadius: 10,
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, color: 'var(--zc-ink)', fontSize: '0.95rem' }}>
                      {product.title}
                    </div>
                    <div style={{ color: 'var(--zc-muted)', fontSize: '0.8rem' }}>
                      {product.subject}
                    </div>
                  </div>
                  <span style={{ fontWeight: 600, color: 'var(--zc-ink)', fontSize: '0.9rem' }}>
                    ${product.price.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
