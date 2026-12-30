import { useEffect, useMemo, useState } from 'react';
import { Check, Ruler, X } from 'lucide-react';
import type { Product } from '../types/store';

type GuideCategory = 'teacher' | 'occasion';
type MeasureUnit = 'in' | 'cm';

interface SizeRow {
  size: string;
  usNum: string;
  bust: [number, number];
  waist: [number, number];
  hip: [number, number];
  lengthPrimary: number;
  lengthSecondary: number;
}

const TEACHER_SIZES: SizeRow[] = [
  { size: 'XS', usNum: '0–2', bust: [31.5, 33], waist: [24, 25.5], hip: [34, 35.5], lengthPrimary: 36, lengthSecondary: 44 },
  { size: 'S', usNum: '4–6', bust: [34, 35.5], waist: [26.5, 28], hip: [36.5, 38], lengthPrimary: 36.5, lengthSecondary: 44.5 },
  { size: 'M', usNum: '8–10', bust: [36.5, 38.5], waist: [29, 31], hip: [39, 41], lengthPrimary: 37.5, lengthSecondary: 45.5 },
  { size: 'L', usNum: '12–14', bust: [39.5, 41.5], waist: [32, 34], hip: [42, 44], lengthPrimary: 38.5, lengthSecondary: 46.5 },
  { size: 'XL', usNum: '16–18', bust: [43, 45.5], waist: [35.5, 38], hip: [45.5, 48], lengthPrimary: 39.5, lengthSecondary: 47 },
  { size: '2XL', usNum: '20–22', bust: [47, 49.5], waist: [39.5, 42], hip: [49.5, 52], lengthPrimary: 40.5, lengthSecondary: 47.5 },
];

const OCCASION_SIZES: SizeRow[] = [
  { size: 'XS', usNum: '0–2', bust: [32, 33.5], waist: [24.5, 26], hip: [34.5, 36], lengthPrimary: 30, lengthSecondary: 58 },
  { size: 'S', usNum: '4–6', bust: [34, 35.5], waist: [26.5, 28], hip: [36.5, 38], lengthPrimary: 30.5, lengthSecondary: 58.5 },
  { size: 'M', usNum: '8–10', bust: [36.5, 38], waist: [29, 30.5], hip: [39, 40.5], lengthPrimary: 31, lengthSecondary: 59 },
  { size: 'L', usNum: '12–14', bust: [39.5, 41.5], waist: [32, 34], hip: [42, 44], lengthPrimary: 31, lengthSecondary: 59.5 },
  { size: 'XL', usNum: '16–18', bust: [43, 45], waist: [35.5, 37.5], hip: [45.5, 47.5], lengthPrimary: 31.5, lengthSecondary: 60 },
];

const IN_TO_CM = 2.54;

function formatNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
}

function formatMeasure(inches: number, unit: MeasureUnit): string {
  if (unit === 'in') return `${formatNum(inches)}"`;
  const cm = Math.round(inches * IN_TO_CM * 2) / 2;
  return `${formatNum(cm)} cm`;
}

function formatRange([min, max]: [number, number], unit: MeasureUnit): string {
  if (unit === 'in') return `${formatNum(min)}–${formatNum(max)}"`;
  const minCm = Math.round(min * IN_TO_CM);
  const maxCm = Math.round(max * IN_TO_CM);
  return `${minCm}–${maxCm} cm`;
}

function isOccasionProduct(product: Product): boolean {
  return (
    product.category === 'event-dress' ||
    product.collections.includes('event-dress') ||
    product.subject.toLowerCase().includes('occasion')
  );
}

function recommendSize(
  rows: SizeRow[],
  bustIn: number | null,
  waistIn: number | null,
  hipIn: number | null,
): { row: SizeRow; between?: string } | null {
  const inputs: Array<{ val: number; key: 'bust' | 'waist' | 'hip' }> = [];
  if (bustIn && bustIn > 0) inputs.push({ val: bustIn, key: 'bust' });
  if (waistIn && waistIn > 0) inputs.push({ val: waistIn, key: 'waist' });
  if (hipIn && hipIn > 0) inputs.push({ val: hipIn, key: 'hip' });
  if (inputs.length === 0) return null;

  // Score each size by largest upward index needed so structured styles aren't too tight
  let maxMatchedIdx = -1;
  let minMatchedIdx = rows.length;
  for (const { val, key } of inputs) {
    let idx = rows.findIndex((r) => val <= r[key][1]);
    if (idx === -1) idx = rows.length - 1;
    if (idx > maxMatchedIdx) maxMatchedIdx = idx;
    if (idx < minMatchedIdx) minMatchedIdx = idx;
  }

  const chosen = rows[maxMatchedIdx];
  const between =
    minMatchedIdx < maxMatchedIdx ? `${rows[minMatchedIdx].size} and ${chosen.size}` : undefined;
  return { row: chosen, between };
}

interface SizeGuideModalProps {
  open: boolean;
  product: Product;
  selectedSize: string;
  selectedColor: string;
  onClose: () => void;
  onSelectSize: (size: string) => void;
}

export function SizeGuideModal({
  open,
  product,
  selectedSize,
  selectedColor,
  onClose,
  onSelectSize,
}: SizeGuideModalProps) {
  const defaultTab: GuideCategory = isOccasionProduct(product) ? 'occasion' : 'teacher';
  const [category, setCategory] = useState<GuideCategory>(defaultTab);
  const [unit, setUnit] = useState<MeasureUnit>('in');
  const [focusedRow, setFocusedRow] = useState<string>(selectedSize);
  const [bustInput, setBustInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [hipInput, setHipInput] = useState('');

  useEffect(() => {
    if (!open) return;
    setCategory(isOccasionProduct(product) ? 'occasion' : 'teacher');
    setFocusedRow(selectedSize);
  }, [open, product, selectedSize]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const rows = category === 'teacher' ? TEACHER_SIZES : OCCASION_SIZES;

  const parseToInches = (raw: string): number | null => {
    const n = Number.parseFloat(raw.trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return unit === 'in' ? n : n / IN_TO_CM;
  };

  const recommendation = useMemo(
    () =>
      recommendSize(
        rows,
        parseToInches(bustInput),
        parseToInches(waistInput),
        parseToInches(hipInput),
      ),
    [rows, bustInput, waistInput, hipInput, unit],
  );

  const handleUnitChange = (nextUnit: MeasureUnit) => {
    if (nextUnit === unit) return;
    const convert = (val: string) => {
      const n = Number.parseFloat(val.trim());
      if (!Number.isFinite(n) || n <= 0) return '';
      const converted = nextUnit === 'cm' ? n * IN_TO_CM : n / IN_TO_CM;
      return formatNum(Math.round(converted * 2) / 2);
    };
    setBustInput(convert(bustInput));
    setWaistInput(convert(waistInput));
    setHipInput(convert(hipInput));
    setUnit(nextUnit);
  };

  if (!open) return null;

  const activeHighlight = recommendation?.row.size ?? focusedRow;
  const availableSizes = new Set(product.sizes);
  const canApplyRecommended = recommendation && availableSizes.has(recommendation.row.size);

  const isRowOutOfStock = (size: string) => {
    const v = product.variants.find((item) => item.color === selectedColor && item.size === size);
    return v ? v.stock <= 0 : false;
  };

  return (
    <div
      className="zc-backdrop zc-backdrop--center zc-sg-backdrop"
      onClick={onClose}
    >
      <div
        className="zc-sg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zc-size-guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="zc-sg-header">
          <div>
            <p className="zc-eyebrow">US Standard Sizing</p>
            <h2 id="zc-size-guide-title" className="zc-heading zc-sg-title">
              Size &amp; Fit Guide
            </h2>
          </div>
          <button
            type="button"
            className="zc-icon-btn"
            aria-label="Close size guide"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="zc-sg-body">
          {/* Controls row: Category Tabs + Unit Toggle */}
          <div className="zc-sg-controls">
            <div className="zc-sg-tabs" role="tablist" aria-label="Garment category">
              <button
                type="button"
                role="tab"
                aria-selected={category === 'teacher'}
                className={`zc-chip ${category === 'teacher' ? 'zc-chip--active' : ''}`}
                onClick={() => setCategory('teacher')}
              >
                Teacher Dresses
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={category === 'occasion'}
                className={`zc-chip ${category === 'occasion' ? 'zc-chip--active' : ''}`}
                onClick={() => setCategory('occasion')}
              >
                Occasionwear
              </button>
            </div>

            <div className="zc-sg-units" role="group" aria-label="Measurement unit">
              <button
                type="button"
                className={`zc-sg-unit-btn ${unit === 'in' ? 'zc-sg-unit-btn--active' : ''}`}
                aria-pressed={unit === 'in'}
                onClick={() => handleUnitChange('in')}
              >
                IN
              </button>
              <button
                type="button"
                className={`zc-sg-unit-btn ${unit === 'cm' ? 'zc-sg-unit-btn--active' : ''}`}
                aria-pressed={unit === 'cm'}
                onClick={() => handleUnitChange('cm')}
              >
                CM
              </button>
            </div>
          </div>

          {/* Product Fit Context */}
          <div className="zc-sg-fit-note">
            <Ruler size={16} strokeWidth={1.8} style={{ color: 'var(--zc-primary)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{product.title}:</strong> {product.fit}
              {product.fabric ? <span style={{ color: 'var(--zc-muted)' }}> — {product.fabric}.</span> : null}
            </div>
          </div>

          {/* Interactive Size Finder */}
          <div className="zc-sg-finder">
            <div className="zc-sg-finder__head">
              <span className="zc-label">Find Your Recommended Size ({unit})</span>
              {(bustInput || waistInput || hipInput) && (
                <button
                  type="button"
                  className="zc-inline-link"
                  style={{ fontSize: '0.78rem' }}
                  onClick={() => {
                    setBustInput('');
                    setWaistInput('');
                    setHipInput('');
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            <div className="zc-sg-finder__grid">
              <label className="zc-field">
                <span className="zc-sg-field-label">Bust ({unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  className="zc-input zc-input--sm"
                  placeholder={unit === 'in' ? 'e.g. 37' : 'e.g. 94'}
                  value={bustInput}
                  onChange={(e) => setBustInput(e.target.value)}
                />
              </label>
              <label className="zc-field">
                <span className="zc-sg-field-label">Waist ({unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  className="zc-input zc-input--sm"
                  placeholder={unit === 'in' ? 'e.g. 30' : 'e.g. 76'}
                  value={waistInput}
                  onChange={(e) => setWaistInput(e.target.value)}
                />
              </label>
              <label className="zc-field">
                <span className="zc-sg-field-label">Hip ({unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  className="zc-input zc-input--sm"
                  placeholder={unit === 'in' ? 'e.g. 40' : 'e.g. 102'}
                  value={hipInput}
                  onChange={(e) => setHipInput(e.target.value)}
                />
              </label>
            </div>

            {recommendation && (
              <div className="zc-sg-result" role="status" aria-live="polite">
                <div>
                  <strong>Recommended US Size: {recommendation.row.size}</strong>{' '}
                  <span style={{ color: 'var(--zc-muted)' }}>
                    (US {recommendation.row.usNum})
                  </span>
                  {recommendation.between && (
                    <span className="zc-sg-result__hint">
                      Between {recommendation.between} — we suggest sizing up for comfortable movement.
                    </span>
                  )}
                </div>
                {canApplyRecommended ? (
                  <button
                    type="button"
                    className="zc-btn zc-btn--sm"
                    onClick={() => {
                      onSelectSize(recommendation.row.size);
                      onClose();
                    }}
                  >
                    <Check size={14} /> Select {recommendation.row.size}
                    {isRowOutOfStock(recommendation.row.size) ? ' (Out of Stock)' : ''}
                  </button>
                ) : (
                  <span style={{ fontSize: '0.78rem', color: 'var(--zc-muted)' }}>
                    Not offered on this style
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Measurement Chart Table */}
          <div className="zc-table-wrap zc-sg-table-wrap">
            <table className="zc-table zc-sg-table">
              <thead>
                <tr>
                  <th>Size</th>
                  <th>US</th>
                  <th>Bust</th>
                  <th>Waist</th>
                  <th>Hip</th>
                  <th>{category === 'teacher' ? 'Skater Length' : 'Trouser Inseam'}</th>
                  <th>{category === 'teacher' ? 'Midi Length' : 'Gown Length'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isHighlighted = activeHighlight === row.size;
                  const isSelectedOnPdp = selectedSize === row.size;
                  const offered = availableSizes.has(row.size);
                  const soldOut = offered && isRowOutOfStock(row.size);
                  return (
                    <tr
                      key={row.size}
                      className={`zc-sg-row ${isHighlighted ? 'zc-sg-row--active' : ''}`}
                      onClick={() => {
                        setFocusedRow(row.size);
                        if (offered) {
                          onSelectSize(row.size);
                        }
                      }}
                      title={offered ? `Click to select size ${row.size}` : undefined}
                    >
                      <td>
                        <span className="zc-sg-size-cell">
                          <strong>{row.size}</strong>
                          {isSelectedOnPdp && <span className="zc-sg-badge">Selected</span>}
                          {!isSelectedOnPdp && soldOut && (
                            <span className="zc-sg-badge zc-sg-badge--muted">Sold out</span>
                          )}
                        </span>
                      </td>
                      <td>{row.usNum}</td>
                      <td>{formatRange(row.bust, unit)}</td>
                      <td>{formatRange(row.waist, unit)}</td>
                      <td>{formatRange(row.hip, unit)}</td>
                      <td>{formatMeasure(row.lengthPrimary, unit)}</td>
                      <td>{formatMeasure(row.lengthSecondary, unit)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="zc-sg-caption">
            Click any row to highlight and select that size on the product page. Body measurements reflect standard US women&apos;s sizing; garment lengths are approximate and measured shoulder to hem (or inseam for palazzo trousers).
          </p>

          {/* How to Measure Guide */}
          <div className="zc-sg-how">
            <h3 className="zc-sg-how__title">How to Measure</h3>
            <div className="zc-sg-how__grid">
              <div className="zc-sg-how__card">
                <span className="zc-sg-how__num">01</span>
                <strong>Bust</strong>
                <p>Measure around the fullest part of your chest with the tape level across your back and arms relaxed.</p>
              </div>
              <div className="zc-sg-how__card">
                <span className="zc-sg-how__num">02</span>
                <strong>Waist</strong>
                <p>Measure around your natural waistline — the narrowest point just above your belly button — without pulling tight.</p>
              </div>
              <div className="zc-sg-how__card">
                <span className="zc-sg-how__num">03</span>
                <strong>Hip</strong>
                <p>Stand with feet together and measure around the fullest part of your hips and seat, keeping the tape parallel to the floor.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
