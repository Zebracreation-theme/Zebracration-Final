import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SIZE_GUIDE_SPECS,
  cleanFabricSummary,
  detectGuideCategory,
  formatMeasureRange,
  formatSingleMeasure,
  getProductFitProfile,
  recommendSizeForMeasurements,
} from '../src/data/sizeGuide';
import type { Product } from '../src/types/store';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'p-1',
    handle: 'test-item',
    title: 'Test Apparel',
    sku: 'ZC-1',
    categoryId: 'cat-1',
    category: 'dresses',
    collections: ['dresses'],
    subject: 'Fashion',
    price: 45,
    regularPrice: 45,
    salePrice: null,
    discountSavings: 0,
    appliedDiscounts: [],
    image: '',
    imageAlt: '',
    images: [],
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    colors: ['Default'],
    variants: [],
    totalStock: 10,
    shortDescription: '',
    description: '',
    fabric: 'Polyester-spandex AOP knit (Printify / Printful)',
    fit: 'Flared fit silhouette.',
    status: 'published',
    seoTitle: '',
    metaDescription: '',
    ...overrides,
  };
}

test('detectGuideCategory maps dresses, tops, leggings, bottoms, and occasionwear accurately', () => {
  assert.equal(detectGuideCategory(makeProduct({ department: 'dresses', productType: 'Skater Dress' })), 'dresses');
  assert.equal(detectGuideCategory(makeProduct({ department: 'tops', productType: 'Crewneck Sweatshirt' })), 'tops');
  assert.equal(detectGuideCategory(makeProduct({ department: 'leggings', productType: 'Flare Leggings' })), 'leggings');
  assert.equal(detectGuideCategory(makeProduct({ department: 'bottoms', productType: 'Skater Skirt' })), 'bottoms');
  assert.equal(detectGuideCategory(makeProduct({ department: 'occasion', category: 'event-dress' })), 'occasion');
});

test('cleanFabricSummary removes internal POD supplier parentheticals', () => {
  assert.equal(cleanFabricSummary('Polyester-spandex AOP knit (Printify / Printful)'), 'Polyester-spandex AOP knit');
  assert.equal(cleanFabricSummary('100% ring-spun cotton (Comfort Colors / Bella+Canvas)'), '100% ring-spun cotton');
});

test('recommendSizeForMeasurements computes calibrated size with fit preference', () => {
  const dressRows = SIZE_GUIDE_SPECS.dresses.rows;
  const standard = recommendSizeForMeasurements(dressRows, 'dresses', 37.5, 30, 40, 'true');
  assert.ok(standard);
  assert.equal(standard.row.size, 'M');

  const relaxed = recommendSizeForMeasurements(dressRows, 'dresses', 38.2, 30.8, 40.5, 'relaxed');
  assert.ok(relaxed);
  assert.equal(relaxed.row.size, 'L');

  const leggingsRows = SIZE_GUIDE_SPECS.leggings.rows;
  const leggingsRec = recommendSizeForMeasurements(leggingsRows, 'leggings', null, 27.5, 37.5, 'true');
  assert.ok(leggingsRec);
  assert.equal(leggingsRec.row.size, 'S');
});

test('measurement formatting supports inches and centimeters accurately', () => {
  assert.equal(formatMeasureRange([34, 35.5], 'in'), '34–35.5"');
  assert.equal(formatMeasureRange([34, 35.5], 'cm'), '86–90 cm');
  assert.equal(formatSingleMeasure(36, 'in'), '36"');
  assert.equal(formatSingleMeasure(36, 'cm'), '91.5 cm');
});

test('getProductFitProfile classifies contoured, standard, and relaxed fits', () => {
  const tank = getProductFitProfile(makeProduct({ department: 'tops', fitStyle: 'Fitted', productType: 'Tank Top' }));
  assert.equal(tank.fitScaleStep, 0);

  const sweatshirt = getProductFitProfile(
    makeProduct({ department: 'tops', fitStyle: 'Relaxed Fit', productType: 'Crewneck Sweatshirt' }),
  );
  assert.equal(sweatshirt.fitScaleStep, 2);
});
