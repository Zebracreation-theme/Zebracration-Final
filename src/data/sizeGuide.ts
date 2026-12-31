import type { Product } from '../types/store';

export type GuideCategory = 'dresses' | 'tops' | 'leggings' | 'bottoms' | 'occasion';
export type MeasureUnit = 'in' | 'cm';
export type FitPreference = 'fitted' | 'true' | 'relaxed';

export interface GuideSizeRow {
  size: string;
  us: string;
  ukEu: string;
  bust?: [number, number];
  waist?: [number, number];
  hip?: [number, number];
  primaryLength: number;
  secondaryLength?: number;
  tertiaryMeasure?: number;
}

export interface GuideCategorySpec {
  id: GuideCategory;
  label: string;
  subtitle: string;
  fitSummary: string;
  stretch: string;
  columns: {
    bust?: string;
    waist?: string;
    hip?: string;
    primaryLength: string;
    secondaryLength?: string;
    tertiaryMeasure?: string;
  };
  measureNote: string;
  rows: GuideSizeRow[];
}

export const GUIDE_CATEGORY_ORDER: GuideCategory[] = [
  'dresses',
  'tops',
  'leggings',
  'bottoms',
  'occasion',
];

export const SIZE_GUIDE_SPECS: Record<GuideCategory, GuideCategorySpec> = {
  dresses: {
    id: 'dresses',
    label: 'Dresses',
    subtitle: 'Skater Dresses & Relaxed T-Shirt Dresses',
    fitSummary:
      'Skater dresses contour gently at the bodice with an elastic natural waist; T-Shirt dresses drape with a relaxed straight silhouette.',
    stretch: '4-way gentle stretch',
    columns: {
      bust: 'Bust',
      waist: 'Waist',
      hip: 'Hip',
      primaryLength: 'Skater Length',
      secondaryLength: 'Tee Dress Length',
    },
    measureNote: 'Lengths measured from high-point shoulder to hem.',
    rows: [
      { size: 'XS', us: '0–2', ukEu: '4–6 / 32–34', bust: [31.5, 33], waist: [24, 25.5], hip: [34, 35.5], primaryLength: 35.5, secondaryLength: 34.5 },
      { size: 'S', us: '4–6', ukEu: '8–10 / 36–38', bust: [34, 35.5], waist: [26.5, 28], hip: [36.5, 38], primaryLength: 36, secondaryLength: 35.5 },
      { size: 'M', us: '8–10', ukEu: '12–14 / 40–42', bust: [36.5, 38.5], waist: [29, 31], hip: [39, 41], primaryLength: 37, secondaryLength: 36.5 },
      { size: 'L', us: '12–14', ukEu: '16–18 / 44–46', bust: [39.5, 41.5], waist: [32, 34], hip: [42, 44], primaryLength: 38, secondaryLength: 37.5 },
      { size: 'XL', us: '16–18', ukEu: '20–22 / 48–50', bust: [43, 45.5], waist: [35.5, 38], hip: [45.5, 48], primaryLength: 39, secondaryLength: 38.5 },
      { size: '2XL', us: '20–22', ukEu: '24–26 / 52–54', bust: [47, 49.5], waist: [39.5, 42], hip: [49.5, 52], primaryLength: 40, secondaryLength: 39.5 },
    ],
  },
  tops: {
    id: 'tops',
    label: 'Tops',
    subtitle: 'Crewneck Sweatshirts, Long-Sleeves, Tees & Ribbed Tanks',
    fitSummary:
      'Sweatshirts and garment-dyed long-sleeves offer a relaxed unisex-inspired drape; ribbed tanks have a closer contoured fit.',
    stretch: 'Rib knit: high · Fleece & jersey: natural give',
    columns: {
      bust: 'Chest / Bust',
      waist: 'Waist',
      primaryLength: 'Body Length',
      secondaryLength: 'Sleeve (Long)',
    },
    measureNote: 'Body length measured from center shoulder seam to bottom hem; sleeve from center back collar.',
    rows: [
      { size: 'XS', us: '0–2', ukEu: '4–6 / 32–34', bust: [32, 34], waist: [24.5, 26.5], primaryLength: 26, secondaryLength: 31.5 },
      { size: 'S', us: '4–6', ukEu: '8–10 / 36–38', bust: [34.5, 36.5], waist: [27, 29], primaryLength: 27, secondaryLength: 32.5 },
      { size: 'M', us: '8–10', ukEu: '12–14 / 40–42', bust: [37.5, 39.5], waist: [30, 32], primaryLength: 28, secondaryLength: 33.5 },
      { size: 'L', us: '12–14', ukEu: '16–18 / 44–46', bust: [40.5, 43], waist: [33, 35.5], primaryLength: 29, secondaryLength: 34.5 },
      { size: 'XL', us: '16–18', ukEu: '20–22 / 48–50', bust: [44, 47], waist: [36.5, 39.5], primaryLength: 30, secondaryLength: 35.5 },
      { size: '2XL', us: '20–22', ukEu: '24–26 / 52–54', bust: [48, 51], waist: [40.5, 43.5], primaryLength: 31, secondaryLength: 36.5 },
    ],
  },
  leggings: {
    id: 'leggings',
    label: 'Leggings',
    subtitle: 'High-Waisted All-Over Print & Recycled Flare Leggings',
    fitSummary:
      'Supportive high-rise waistband stays comfortably in place during movement with opaque, squat-proof four-way stretch.',
    stretch: '4-way compression stretch',
    columns: {
      waist: 'Waist',
      hip: 'Hip',
      tertiaryMeasure: 'Front Rise',
      primaryLength: 'Classic Inseam',
      secondaryLength: 'Flare Inseam',
    },
    measureNote: 'Inseam measured from crotch seam to ankle hem. Flare styles include extra drape.',
    rows: [
      { size: 'XS', us: '0–2', ukEu: '4–6 / 32–34', waist: [24, 26], hip: [34, 36], tertiaryMeasure: 10, primaryLength: 27.5, secondaryLength: 31.5 },
      { size: 'S', us: '4–6', ukEu: '8–10 / 36–38', waist: [26.5, 28.5], hip: [36.5, 38.5], tertiaryMeasure: 10.5, primaryLength: 28, secondaryLength: 32 },
      { size: 'M', us: '8–10', ukEu: '12–14 / 40–42', waist: [29, 31], hip: [39, 41], tertiaryMeasure: 11, primaryLength: 28.5, secondaryLength: 32 },
      { size: 'L', us: '12–14', ukEu: '16–18 / 44–46', waist: [32, 34.5], hip: [42, 44.5], tertiaryMeasure: 11.5, primaryLength: 29, secondaryLength: 32.5 },
      { size: 'XL', us: '16–18', ukEu: '20–22 / 48–50', waist: [35.5, 38], hip: [45.5, 48], tertiaryMeasure: 12, primaryLength: 29, secondaryLength: 32.5 },
      { size: '2XL', us: '20–22', ukEu: '24–26 / 52–54', waist: [39.5, 42], hip: [49.5, 52], tertiaryMeasure: 12.5, primaryLength: 29.5, secondaryLength: 33 },
    ],
  },
  bottoms: {
    id: 'bottoms',
    label: 'Bottoms',
    subtitle: 'High-Waisted Skater Skirts & Mid-Waist Pencil Skirts',
    fitSummary:
      'Designed to sit cleanly at your natural waist with a comfortable encased elastic band and fluid hemline movement.',
    stretch: 'Comfortable elastic waist · moderate knit stretch',
    columns: {
      waist: 'Waist',
      hip: 'Hip',
      primaryLength: 'Skater Length',
      secondaryLength: 'Pencil Length',
    },
    measureNote: 'Skirt lengths measured from top of waistband to hem.',
    rows: [
      { size: 'XS', us: '0–2', ukEu: '4–6 / 32–34', waist: [24, 26], hip: [34, 36], primaryLength: 16.5, secondaryLength: 23.5 },
      { size: 'S', us: '4–6', ukEu: '8–10 / 36–38', waist: [26.5, 28.5], hip: [36.5, 38.5], primaryLength: 17, secondaryLength: 24 },
      { size: 'M', us: '8–10', ukEu: '12–14 / 40–42', waist: [29, 31], hip: [39, 41], primaryLength: 17.5, secondaryLength: 24.5 },
      { size: 'L', us: '12–14', ukEu: '16–18 / 44–46', waist: [32, 34.5], hip: [42, 44.5], primaryLength: 18.5, secondaryLength: 25 },
      { size: 'XL', us: '16–18', ukEu: '20–22 / 48–50', waist: [35.5, 38], hip: [45.5, 48], primaryLength: 19.5, secondaryLength: 25.5 },
      { size: '2XL', us: '20–22', ukEu: '24–26 / 52–54', waist: [39.5, 42], hip: [49.5, 52], primaryLength: 20, secondaryLength: 26 },
    ],
  },
  occasion: {
    id: 'occasion',
    label: 'Occasion',
    subtitle: 'Evening Gowns, Capelet Dresses & Palazzo Sets',
    fitSummary:
      'Cut for fluid chiffon drape with structured shoulder lines and non-stretch woven lining. Size up if between bust or hip measurements.',
    stretch: 'Minimal woven drape',
    columns: {
      bust: 'Bust',
      waist: 'Waist',
      hip: 'Hip',
      primaryLength: 'Gown Length',
      secondaryLength: 'Palazzo Inseam',
    },
    measureNote: 'Gown length measured shoulder to floor; palazzo trouser inseam includes full-leg drape.',
    rows: [
      { size: 'XS', us: '0–2', ukEu: '4–6 / 32–34', bust: [32, 33.5], waist: [24.5, 26], hip: [34.5, 36], primaryLength: 58, secondaryLength: 30 },
      { size: 'S', us: '4–6', ukEu: '8–10 / 36–38', bust: [34, 35.5], waist: [26.5, 28], hip: [36.5, 38], primaryLength: 58.5, secondaryLength: 30.5 },
      { size: 'M', us: '8–10', ukEu: '12–14 / 40–42', bust: [36.5, 38], waist: [29, 30.5], hip: [39, 40.5], primaryLength: 59, secondaryLength: 31 },
      { size: 'L', us: '12–14', ukEu: '16–18 / 44–46', bust: [39.5, 41.5], waist: [32, 34], hip: [42, 44], primaryLength: 59.5, secondaryLength: 31 },
      { size: 'XL', us: '16–18', ukEu: '20–22 / 48–50', bust: [43, 45], waist: [35.5, 37.5], hip: [45.5, 47.5], primaryLength: 60, secondaryLength: 31.5 },
    ],
  },
};

export const MEASURING_STEPS = [
  {
    code: 'A',
    label: 'Bust',
    detail: 'Measure horizontally around the fullest part of your chest with arms relaxed.',
  },
  {
    code: 'B',
    label: 'Waist',
    detail: 'Measure comfortably around your natural waistline, just above the navel.',
  },
  {
    code: 'C',
    label: 'Hip',
    detail: 'Stand with feet together and measure around the widest part of your hips.',
  },
  {
    code: 'D',
    label: 'Length & Inseam',
    detail: 'Tops & dresses measure from shoulder seam to hem; leggings measure inside leg to ankle.',
  },
];

const IN_TO_CM = 2.54;

export function formatMeasureNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
}

export function formatSingleMeasure(inches: number, unit: MeasureUnit): string {
  if (unit === 'in') return `${formatMeasureNum(inches)}"`;
  const cm = Math.round(inches * IN_TO_CM * 2) / 2;
  return `${formatMeasureNum(cm)} cm`;
}

export function formatMeasureRange([min, max]: [number, number], unit: MeasureUnit): string {
  if (unit === 'in') return `${formatMeasureNum(min)}–${formatMeasureNum(max)}"`;
  const minCm = Math.round(min * IN_TO_CM);
  const maxCm = Math.round(max * IN_TO_CM);
  return `${minCm}–${maxCm} cm`;
}

export function detectGuideCategory(product: Product): GuideCategory {
  const dept = (product.department || '').toLowerCase();
  const type = (product.productType || '').toLowerCase();
  const cat = (product.category || '').toLowerCase();
  const title = (product.title || '').toLowerCase();

  if (
    dept === 'occasion' ||
    cat === 'event-dress' ||
    product.collections.includes('event-dress') ||
    type.includes('gown') ||
    type.includes('palazzo')
  ) {
    return 'occasion';
  }
  if (dept === 'leggings' || type.includes('legging') || cat.includes('legging')) {
    return 'leggings';
  }
  if (
    dept === 'bottoms' ||
    type.includes('skirt') ||
    cat.includes('skirt') ||
    title.includes('skirt')
  ) {
    return 'bottoms';
  }
  if (
    dept === 'tops' ||
    type.includes('shirt') ||
    type.includes('sweatshirt') ||
    type.includes('tank') ||
    type.includes('hoodie') ||
    cat.includes('top') ||
    cat.includes('sweatshirt') ||
    cat.includes('tank')
  ) {
    return 'tops';
  }
  return 'dresses';
}

export function cleanFabricSummary(rawFabric: string): string {
  if (!rawFabric) return '';
  return rawFabric
    .replace(/\s*\([^)]*(?:printify|printful|comfort colors|bella\+canvas|aop)[^)]*\)/gi, '')
    .trim();
}

export interface ProductFitProfile {
  fitScaleStep: 0 | 1 | 2; // 0 = Fitted, 1 = True to Size, 2 = Relaxed
  fitLabel: string;
  stretchLabel: string;
  fabricClean: string;
  careSummary: string;
}

export function getProductFitProfile(product: Product): ProductFitProfile {
  const guideCat = detectGuideCategory(product);
  const spec = SIZE_GUIDE_SPECS[guideCat];
  const combined = `${product.fitStyle || ''} ${product.fit || ''} ${product.productType || ''}`.toLowerCase();

  let fitScaleStep: 0 | 1 | 2 = 1;
  if (
    combined.includes('fitted') ||
    combined.includes('ribbed tank') ||
    combined.includes('pencil') ||
    combined.includes('compression')
  ) {
    fitScaleStep = 0;
  } else if (
    combined.includes('relaxed') ||
    combined.includes('t-shirt dress') ||
    combined.includes('sweatshirt') ||
    combined.includes('hoodie') ||
    combined.includes('oversized') ||
    combined.includes('drape')
  ) {
    fitScaleStep = 2;
  }

  const fitLabel =
    product.fitStyle?.trim() ||
    (fitScaleStep === 0 ? 'Contoured Fit' : fitScaleStep === 2 ? 'Relaxed Fit' : 'True to Size');

  const careSummary =
    product.careInfo?.trim() ||
    'Machine wash cold inside out on gentle cycle; lay flat or tumble dry low.';

  return {
    fitScaleStep,
    fitLabel,
    stretchLabel: spec.stretch,
    fabricClean: cleanFabricSummary(product.fabric),
    careSummary,
  };
}

export function recommendSizeForMeasurements(
  rows: GuideSizeRow[],
  category: GuideCategory,
  bustIn: number | null,
  waistIn: number | null,
  hipIn: number | null,
  fitPref: FitPreference = 'true',
): { row: GuideSizeRow; between?: string; note?: string } | null {
  const candidates: Array<{ val: number; key: 'bust' | 'waist' | 'hip' }> = [];

  const allowBust = category === 'dresses' || category === 'tops' || category === 'occasion';
  const allowHip = category !== 'tops';

  if (allowBust && bustIn && bustIn > 0) candidates.push({ val: bustIn, key: 'bust' });
  if (waistIn && waistIn > 0) candidates.push({ val: waistIn, key: 'waist' });
  if (allowHip && hipIn && hipIn > 0) candidates.push({ val: hipIn, key: 'hip' });

  if (candidates.length === 0) return null;

  let maxIdx = -1;
  let minIdx = rows.length;

  for (const { val, key } of candidates) {
    let idx = rows.findIndex((r) => {
      const range = r[key];
      return range ? val <= range[1] : false;
    });
    if (idx === -1) idx = rows.length - 1;
    if (idx > maxIdx) maxIdx = idx;
    if (idx < minIdx) minIdx = idx;
  }

  let finalIdx = maxIdx;
  if (fitPref === 'relaxed' && finalIdx < rows.length - 1) {
    // Bump one size only if near upper half of matched range or explicitly preferring relaxed drape
    const matchedRow = rows[finalIdx];
    const upperBoundHit = candidates.some(({ val, key }) => {
      const range = matchedRow[key];
      if (!range) return false;
      const midpoint = (range[0] + range[1]) / 2;
      return val >= midpoint;
    });
    if (upperBoundHit) {
      finalIdx += 1;
    }
  } else if (fitPref === 'fitted' && finalIdx > 0 && category !== 'occasion') {
    const lowerRow = rows[finalIdx - 1];
    const closeToLower = candidates.every(({ val, key }) => {
      const range = lowerRow[key];
      return range ? val <= range[1] + 0.5 : true;
    });
    if (closeToLower) {
      finalIdx -= 1;
    }
  }

  const chosen = rows[finalIdx];
  const between =
    minIdx < maxIdx ? `${rows[minIdx].size} and ${rows[maxIdx].size}` : undefined;

  let note: string | undefined;
  if (category === 'occasion' && between) {
    note = `Between ${between} — woven chiffon has minimal stretch, so sizing up gives the cleanest drape.`;
  } else if (between) {
    note = `Between ${between} — ${chosen.size} is recommended for balanced comfort.`;
  } else if (fitPref === 'relaxed' && finalIdx > maxIdx) {
    note = `Adjusted up to ${chosen.size} for a roomier, relaxed silhouette.`;
  }

  return { row: chosen, between, note };
}
