import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  GUIDE_CATEGORY_ORDER,
  MEASURING_STEPS,
  SIZE_GUIDE_SPECS,
  detectGuideCategory,
  formatMeasureNum,
  formatMeasureRange,
  formatSingleMeasure,
  getProductFitProfile,
  recommendSizeForMeasurements,
  type FitPreference,
  type GuideCategory,
  type MeasureUnit,
} from '../data/sizeGuide';
import type { Product } from '../types/store';

const IN_TO_CM = 2.54;

function SilhouetteDiagram() {
  return (
    <svg
      viewBox="0 0 180 248"
      className="zc-sg-diagram"
      role="img"
      aria-label="Measurement guide points A Bust, B Waist, C Hip, and D Length"
    >
      {/* Minimalist dress form / garment outline */}
      <path
        d="M72 24 C78 30 102 30 108 24 L132 34 L140 72 L123 76 L118 54 L116 92 C122 114 132 146 138 198 L42 198 C48 146 58 114 64 92 L62 54 L57 76 L40 72 L48 34 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Neckline curve */}
      <path
        d="M72 24 C81 36 99 36 108 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.65"
      />
      {/* A — Bust line */}
      <line x1="48" y1="68" x2="132" y2="68" stroke="var(--zc-primary)" strokeWidth="1.35" strokeDasharray="3 3" />
      <circle cx="34" cy="68" r="9" fill="var(--zc-paper)" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <text x="34" y="71.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--zc-primary)">
        A
      </text>

      {/* B — Waist line */}
      <line x1="56" y1="95" x2="124" y2="95" stroke="var(--zc-primary)" strokeWidth="1.35" strokeDasharray="3 3" />
      <circle cx="34" cy="95" r="9" fill="var(--zc-paper)" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <text x="34" y="98.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--zc-primary)">
        B
      </text>

      {/* C — Hip line */}
      <line x1="46" y1="128" x2="134" y2="128" stroke="var(--zc-primary)" strokeWidth="1.35" strokeDasharray="3 3" />
      <circle cx="34" cy="128" r="9" fill="var(--zc-paper)" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <text x="34" y="131.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--zc-primary)">
        C
      </text>

      {/* D — Length vertical guide */}
      <line x1="152" y1="30" x2="152" y2="198" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <line x1="147" y1="30" x2="157" y2="30" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <line x1="147" y1="198" x2="157" y2="198" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <circle cx="152" cy="114" r="9" fill="var(--zc-paper)" stroke="var(--zc-primary)" strokeWidth="1.2" />
      <text x="152" y="117.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--zc-primary)">
        D
      </text>

      <text x="90" y="226" textAnchor="middle" fontSize="9.5" letterSpacing="1.6" fill="currentColor" opacity="0.55">
        US STANDARD PROPORTIONS
      </text>
    </svg>
  );
}

interface SizeGuidePanelProps {
  product?: Product;
  selectedSize?: string;
  selectedColor?: string;
  initialCategory?: GuideCategory;
  onSelectSize?: (size: string) => void;
  onRequestClose?: () => void;
}

export function SizeGuidePanel({
  product,
  selectedSize,
  selectedColor,
  initialCategory,
  onSelectSize,
  onRequestClose,
}: SizeGuidePanelProps) {
  const autoCategory = product ? detectGuideCategory(product) : initialCategory ?? 'dresses';
  const [category, setCategory] = useState<GuideCategory>(autoCategory);
  const [unit, setUnit] = useState<MeasureUnit>('in');
  const [finderOpen, setFinderOpen] = useState(false);
  const [focusedRow, setFocusedRow] = useState<string>(selectedSize || '');
  const [bustInput, setBustInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [hipInput, setHipInput] = useState('');
  const [fitPref, setFitPref] = useState<FitPreference>('true');

  useEffect(() => {
    setCategory(product ? detectGuideCategory(product) : initialCategory ?? 'dresses');
    setFocusedRow(selectedSize || '');
  }, [product, initialCategory, selectedSize]);

  const spec = SIZE_GUIDE_SPECS[category];
  const fitProfile = useMemo(() => (product ? getProductFitProfile(product) : null), [product]);

  const parseToInches = (raw: string): number | null => {
    const n = Number.parseFloat(raw.trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return unit === 'in' ? n : n / IN_TO_CM;
  };

  const recommendation = useMemo(
    () =>
      recommendSizeForMeasurements(
        spec.rows,
        category,
        parseToInches(bustInput),
        parseToInches(waistInput),
        parseToInches(hipInput),
        fitPref,
      ),
    [spec.rows, category, bustInput, waistInput, hipInput, fitPref, unit],
  );

  const handleUnitChange = (nextUnit: MeasureUnit) => {
    if (nextUnit === unit) return;
    const convert = (val: string) => {
      const n = Number.parseFloat(val.trim());
      if (!Number.isFinite(n) || n <= 0) return '';
      const converted = nextUnit === 'cm' ? n * IN_TO_CM : n / IN_TO_CM;
      return formatMeasureNum(Math.round(converted * 2) / 2);
    };
    setBustInput(convert(bustInput));
    setWaistInput(convert(waistInput));
    setHipInput(convert(hipInput));
    setUnit(nextUnit);
  };

  const availableSizes = useMemo(
    () => (product ? new Set(product.sizes) : null),
    [product],
  );

  const isRowOutOfStock = (size: string) => {
    if (!product || !selectedColor) return false;
    const v = product.variants.find((item) => item.color === selectedColor && item.size === size);
    return v ? v.stock <= 0 : false;
  };

  const activeHighlight = recommendation?.row.size ?? focusedRow;
  const canApplyRecommended = Boolean(
    recommendation &&
      onSelectSize &&
      (!availableSizes || availableSizes.has(recommendation.row.size)),
  );

  const showBustInput = Boolean(spec.columns.bust);
  const showHipInput = Boolean(spec.columns.hip);

  return (
    <div className="zc-sg-content">
      {/* Category Underline Tabs + Unit Segmented Switch */}
      <div className="zc-sg-toolbar">
        <div className="zc-sg-tabs" role="tablist" aria-label="Garment sizing category">
          {GUIDE_CATEGORY_ORDER.map((catId) => {
            const tab = SIZE_GUIDE_SPECS[catId];
            const active = category === catId;
            return (
              <button
                key={catId}
                type="button"
                role="tab"
                aria-selected={active}
                className={`zc-sg-tab ${active ? 'zc-sg-tab--active' : ''}`}
                onClick={() => setCategory(catId)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="zc-sg-units" role="group" aria-label="Measurement units">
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

      {/* Category Summary + Product Fit Scale (when viewing from PDP) */}
      <div className="zc-sg-fit-strip">
        <div className="zc-sg-fit-strip__copy">
          <p className="zc-sg-fit-strip__sub">{spec.subtitle}</p>
          <p className="zc-sg-fit-strip__desc">
            {fitProfile
              ? `${fitProfile.fabricClean ? `${fitProfile.fabricClean}. ` : ''}${spec.fitSummary}`
              : spec.fitSummary}
          </p>
        </div>

        {fitProfile && (
          <div className="zc-sg-scale" aria-label={`Fit profile: ${fitProfile.fitLabel}`}>
            <span className="zc-sg-scale__label">{fitProfile.fitLabel}</span>
            <div className="zc-sg-scale__track">
              <span className={`zc-sg-scale__seg ${fitProfile.fitScaleStep === 0 ? 'zc-sg-scale__seg--active' : ''}`} />
              <span className={`zc-sg-scale__seg ${fitProfile.fitScaleStep === 1 ? 'zc-sg-scale__seg--active' : ''}`} />
              <span className={`zc-sg-scale__seg ${fitProfile.fitScaleStep === 2 ? 'zc-sg-scale__seg--active' : ''}`} />
            </div>
            <div className="zc-sg-scale__ticks">
              <span>Fitted</span>
              <span>True to size</span>
              <span>Relaxed</span>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Size Finder */}
      <div className="zc-sg-finder-wrap">
        <button
          type="button"
          className="zc-sg-finder-toggle"
          aria-expanded={finderOpen}
          onClick={() => setFinderOpen((prev) => !prev)}
        >
          <span>Find your recommended US size</span>
          <span className="zc-sg-finder-toggle__meta">
            {recommendation ? `Suggested: ${recommendation.row.size}` : `Enter ${unit.toUpperCase()} measurements`}
            {finderOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {finderOpen && (
          <div className="zc-sg-finder-panel">
            <div className="zc-sg-finder-inputs">
              {showBustInput && (
                <label className="zc-sg-input-group">
                  <span>{spec.columns.bust} ({unit})</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="0.5"
                    className="zc-input zc-input--sm zc-tabular"
                    placeholder={unit === 'in' ? '37' : '94'}
                    value={bustInput}
                    onChange={(e) => setBustInput(e.target.value)}
                  />
                </label>
              )}
              <label className="zc-sg-input-group">
                <span>Waist ({unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.5"
                  className="zc-input zc-input--sm zc-tabular"
                  placeholder={unit === 'in' ? '30' : '76'}
                  value={waistInput}
                  onChange={(e) => setWaistInput(e.target.value)}
                />
              </label>
              {showHipInput && (
                <label className="zc-sg-input-group">
                  <span>Hip ({unit})</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="0.5"
                    className="zc-input zc-input--sm zc-tabular"
                    placeholder={unit === 'in' ? '40' : '102'}
                    value={hipInput}
                    onChange={(e) => setHipInput(e.target.value)}
                  />
                </label>
              )}
              <div className="zc-sg-input-group">
                <span>Fit preference</span>
                <div className="zc-sg-pref-row" role="group" aria-label="Fit preference">
                  {(['fitted', 'true', 'relaxed'] as FitPreference[]).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      className={`zc-sg-pref-btn ${fitPref === pref ? 'zc-sg-pref-btn--active' : ''}`}
                      onClick={() => setFitPref(pref)}
                    >
                      {pref === 'fitted' ? 'Close' : pref === 'true' ? 'Standard' : 'Relaxed'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {recommendation && (
              <div className="zc-sg-finder-result" role="status" aria-live="polite">
                <div>
                  <strong>
                    Recommended: {recommendation.row.size}
                  </strong>{' '}
                  <span className="zc-sg-muted">US {recommendation.row.us}</span>
                  {recommendation.note && (
                    <p className="zc-sg-finder-result__note">{recommendation.note}</p>
                  )}
                </div>

                <div className="zc-sg-finder-result__actions">
                  {(bustInput || waistInput || hipInput) && (
                    <button
                      type="button"
                      className="zc-inline-link"
                      onClick={() => {
                        setBustInput('');
                        setWaistInput('');
                        setHipInput('');
                      }}
                    >
                      Reset
                    </button>
                  )}
                  {onSelectSize && (
                    canApplyRecommended ? (
                      <button
                        type="button"
                        className="zc-btn zc-btn--sm"
                        onClick={() => {
                          onSelectSize(recommendation.row.size);
                          if (onRequestClose) onRequestClose();
                        }}
                      >
                        <Check size={14} /> Apply {recommendation.row.size}
                        {isRowOutOfStock(recommendation.row.size) ? ' (Out of stock)' : ''}
                      </button>
                    ) : (
                      <span className="zc-sg-muted" style={{ fontSize: '0.8rem' }}>
                        Not offered on this style
                      </span>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Primary Size Measurement Chart */}
      <div className="zc-table-wrap zc-sg-table-wrap">
        <table className="zc-table zc-sg-table zc-tabular">
          <thead>
            <tr>
              <th className="zc-sg-sticky-col">Size</th>
              <th>US</th>
              <th>UK / EU</th>
              {spec.columns.bust && <th>{spec.columns.bust}</th>}
              {spec.columns.waist && <th>{spec.columns.waist}</th>}
              {spec.columns.hip && <th>{spec.columns.hip}</th>}
              {spec.columns.tertiaryMeasure && <th>{spec.columns.tertiaryMeasure}</th>}
              <th>{spec.columns.primaryLength}</th>
              {spec.columns.secondaryLength && <th>{spec.columns.secondaryLength}</th>}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row) => {
              const isHighlighted = activeHighlight === row.size;
              const isSelectedOnPdp = Boolean(selectedSize && selectedSize === row.size);
              const offered = !availableSizes || availableSizes.has(row.size);
              const soldOut = Boolean(product && offered && isRowOutOfStock(row.size));

              return (
                <tr
                  key={row.size}
                  className={`zc-sg-row ${isHighlighted ? 'zc-sg-row--active' : ''} ${
                    !offered ? 'zc-sg-row--unavailable' : ''
                  }`}
                  onClick={() => {
                    setFocusedRow(row.size);
                    if (onSelectSize && offered) {
                      onSelectSize(row.size);
                    }
                  }}
                  title={onSelectSize && offered ? `Select size ${row.size}` : undefined}
                >
                  <td className="zc-sg-sticky-col">
                    <span className="zc-sg-size-cell">
                      <strong>{row.size}</strong>
                      {isSelectedOnPdp && (
                        <Check size={14} strokeWidth={2.3} className="zc-sg-check" aria-label="Selected" />
                      )}
                      {soldOut && <span className="zc-sg-status-note">Out of stock</span>}
                    </span>
                  </td>
                  <td>{row.us}</td>
                  <td className="zc-sg-muted">{row.ukEu}</td>
                  {spec.columns.bust && (
                    <td>{row.bust ? formatMeasureRange(row.bust, unit) : '—'}</td>
                  )}
                  {spec.columns.waist && (
                    <td>{row.waist ? formatMeasureRange(row.waist, unit) : '—'}</td>
                  )}
                  {spec.columns.hip && (
                    <td>{row.hip ? formatMeasureRange(row.hip, unit) : '—'}</td>
                  )}
                  {spec.columns.tertiaryMeasure && (
                    <td>
                      {typeof row.tertiaryMeasure === 'number'
                        ? formatSingleMeasure(row.tertiaryMeasure, unit)
                        : '—'}
                    </td>
                  )}
                  <td>{formatSingleMeasure(row.primaryLength, unit)}</td>
                  {spec.columns.secondaryLength && (
                    <td>
                      {typeof row.secondaryLength === 'number'
                        ? formatSingleMeasure(row.secondaryLength, unit)
                        : '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Concise Measurement & Stretch Notes */}
      <div className="zc-sg-footnotes">
        <span>{spec.measureNote}</span>
        <span aria-hidden="true">·</span>
        <span>Stretch: {spec.stretch}</span>
        {fitProfile && (
          <>
            <span aria-hidden="true">·</span>
            <span>{fitProfile.careSummary}</span>
          </>
        )}
      </div>

      {/* Minimal Measuring Guide with Proportion Sketch */}
      <div className="zc-sg-measure">
        <div className="zc-sg-measure__list">
          <h3 className="zc-sg-measure__heading">How to Measure</h3>
          <dl className="zc-sg-measure__dl">
            {MEASURING_STEPS.map((step) => (
              <div key={step.code} className="zc-sg-measure__item">
                <dt>
                  <span className="zc-sg-measure__code">{step.code}</span>
                  <span>{step.label}</span>
                </dt>
                <dd>{step.detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="zc-sg-measure__figure">
          <SilhouetteDiagram />
        </div>
      </div>
    </div>
  );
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

  if (!open) return null;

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
        <div className="zc-sg-header">
          <div>
            <p className="zc-eyebrow">US Standard Fit</p>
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

        <div className="zc-sg-body">
          <SizeGuidePanel
            product={product}
            selectedSize={selectedSize}
            selectedColor={selectedColor}
            onSelectSize={onSelectSize}
            onRequestClose={onClose}
          />
        </div>
      </div>
    </div>
  );
}
