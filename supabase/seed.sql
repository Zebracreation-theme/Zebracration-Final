-- =============================================================================
-- Zebra Creation — Idempotent Supabase Seed Data
-- Run via Supabase SQL Editor or `supabase db reset` to populate the exact
-- Zebra Creation editorial catalog, variants, stock, discounts, and settings.
-- =============================================================================

INSERT INTO public.store_settings (
  id, store_name, currency, country_only, flat_shipping_rate,
  free_shipping_threshold, default_tax_rate, state_tax_rates,
  low_stock_threshold, enforce_us_geo_restriction, support_email
) VALUES (
  'default', 'Zebra Creation', 'USD', 'US', 8.95, 100.00, 0.0600,
  '{"CA":0.0725,"NY":0.04,"TX":0.0625,"FL":0.06,"WA":0.065,"IL":0.0625}'::jsonb,
  5, FALSE, 'support@zebracreation.us'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, slug, name, eyebrow, description, image_url, image_alt, seo_title, meta_description, status, sort_order) VALUES
  ('cat-skater-dresses', 'skater-dresses-zebra-creation', 'Teacher Dresses', 'Signature Silhouettes', 'Expressive skater and midi dresses shaped around vintage-inspired classroom prints.', '/media/product_science_dress_1798357960404.jpg', 'Zebra Creation teacher skater dresses', 'Teacher Dresses | Subject-Inspired Prints | Zebra Creation USA', 'Shop expressive teacher skater and midi dresses inspired by Math, Science, English, Art, and History. Fast US shipping in USD.', 'published', 1),
  ('cat-skirts', 'skirts', 'Teacher Skirts', 'Everyday Movement', 'Flowing printed midi skirts made for pairing with your favorite knits and tees.', '/media/product_art_skirt_1798357974838.jpg', 'Printed midi skirts for teachers', 'Teacher Skirts | Printed Midi Skirts | Zebra Creation USA', 'Explore flowing printed teacher midi skirts crafted for comfortable classroom days across the United States.', 'published', 2),
  ('cat-leggings', 'leggings', 'Leggings', 'Casual Edit', 'Comfortable everyday pieces with a subtle subject-inspired point of view.', '/media/editorial_why_us_1798357959735.jpg', 'Printed casual leggings edit', 'Teacher Leggings | Casual Classroom Edit | Zebra Creation USA', 'Discover comfortable subject-inspired leggings designed for educators across the USA.', 'published', 3),
  ('cat-sweatshirts', 'sweatshirts-zebra-creation', 'Sweatshirts', 'Relaxed Layers', 'Soft studio layers inspired by favorite classroom themes and weekends.', '/media/editorial_school_day_1798357959373.jpg', 'Relaxed teacher sweatshirts', 'Teacher Sweatshirts | Relaxed Classroom Layers | Zebra Creation USA', 'Cozy subject-inspired sweatshirts for teachers and educators. Shipped across the United States.', 'published', 4),
  ('cat-event-dress', 'event-dress', 'The Occasion Edit', 'Evening & Events', 'Explore coordinated sets, palazzo styles and eveningwear from our premium collection.', '/media/product_occasion_palazzo_1798357961334.jpg', 'Zebra Creation Occasion Edit eveningwear', 'The Occasion Edit | Palazzo Sets & Eveningwear | Zebra Creation USA', 'Premium coordinated palazzo sets, chiffon blouses, and draped evening gowns shipped across the USA.', 'published', 5),
  ('cat-best-selling', 'best-selling', 'Teacher Favorites', 'Most Loved', 'Discover subject-inspired dresses and expressive pieces for your everyday classroom wardrobe.', '/media/product_math_dress_1798357960416.jpg', 'Best-selling Zebra Creation teacher favorites', 'Teacher Favorites | Best-Selling Dresses & Skirts | Zebra Creation USA', 'Browse Zebra Creation best-selling subject-inspired dresses and skirts loved by US educators.', 'published', 6),
  ('cat-math', 'math-teacher-clothing', 'Math Teacher', 'Shop By Subject', 'Explore designs inspired by numbers, patterns and problem-solving.', '/media/product_math_dress_1798357960416.jpg', 'Math teacher dresses and prints', 'Math Teacher Dresses & Clothing | Zebra Creation USA', 'Geometric and golden-ratio inspired dresses for math educators. US shipping in USD.', 'published', 7),
  ('cat-science', 'science-teacher-clothing', 'Science Teacher', 'Shop By Subject', 'Discover science-led prints and classroom themes.', '/media/product_science_dress_1798357960404.jpg', 'Science teacher dresses and botanical prints', 'Science Teacher Dresses & Clothing | Zebra Creation USA', 'Botanical, laboratory, and vintage field-guide dresses for science teachers across the USA.', 'published', 8),
  ('cat-english', 'english-teacher-clothing', 'English Teacher', 'Shop By Subject', 'Find styles inspired by books, language and literature.', '/media/product_english_dress_1798357974617.jpg', 'English teacher literary print dresses', 'English Teacher Dresses & Literary Prints | Zebra Creation USA', 'Book-inspired and literary archive dresses for English teachers. Fast US delivery.', 'published', 9),
  ('cat-art', 'art-teacher-clothing', 'Art Teacher', 'Shop By Subject', 'Explore creative motifs and expressive prints.', '/media/product_art_skirt_1798357974838.jpg', 'Art teacher painterly printed skirt', 'Art Teacher Clothing & Painterly Skirts | Zebra Creation USA', 'Expressive brushstroke skirts and creative apparel for art educators across the United States.', 'published', 10),
  ('cat-history', 'history-teacher-clothing', 'History Teacher', 'Shop By Subject', 'Discover history-inspired classroom themes.', '/media/product_history_dress_1798357989170.jpg', 'History teacher atlas cartography dress', 'History Teacher Dresses & Cartography Prints | Zebra Creation USA', 'Antique compass and cartography shirt dresses crafted for history educators in the USA.', 'published', 11)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, title, sku, category_id, collections, subject, short_description, description, regular_price, sale_price, badge, fabric, fit_notes, colors, sizes, status, seo_title, meta_description, image_alt) VALUES
  ('zc-science-skater', 'botanical-science-skater-dress', 'Botanical Science Skater Dress', 'ZC-SCI-001', 'cat-science', ARRAY['all','best-selling','skater-dresses-zebra-creation','science-teacher-clothing'], 'Science', 'Vintage botanical specimen skater dress in plum, dusty blush, and sage on ivory.', 'A flattering A-line skater dress detailed with vintage botanical specimens and fine field-guide linework in deep plum, dusty blush, and sage on warm ivory.', 82, 68, 'Bestseller', 'Soft breathable cotton-modal stretch jersey', 'True to size with a gently cinched waist and knee-grazing flare skirt', ARRAY['Warm Ivory','Deep Plum'], ARRAY['XS','S','M','L','XL','2XL'], 'published', 'Botanical Science Skater Dress | Zebra Creation USA', 'Shop the Botanical Science Skater Dress in sizes XS–2XL. Ships across the USA.', 'Botanical Science Skater Dress in plum and sage print on warm ivory'),
  ('zc-math-midi', 'geometric-harmony-midi-dress', 'Geometric Harmony Midi Dress', 'ZC-MTH-002', 'cat-math', ARRAY['all','best-selling','skater-dresses-zebra-creation','math-teacher-clothing'], 'Math', 'Golden-ratio arc and drafting mark short-sleeve midi dress.', 'Inspired by golden-ratio arcs, symmetry, and fine drafting marks. This short-sleeve midi drapes effortlessly from morning bell to faculty meeting.', 72, NULL, 'New Print', 'Midweight wrinkle-resistant knit blend', 'Relaxed midi length designed for easy all-day movement', ARRAY['Drafting Navy','Soft Lilac'], ARRAY['XS','S','M','L','XL','2XL'], 'published', 'Geometric Harmony Midi Dress | Math Teacher Style | Zebra Creation', 'Wrinkle-resistant geometric midi dress inspired by golden-ratio arcs.', 'Geometric Harmony Midi Dress featuring golden-ratio arcs'),
  ('zc-english-skater', 'literary-archive-skater-dress', 'Literary Archive Skater Dress', 'ZC-ENG-003', 'cat-english', ARRAY['all','best-selling','skater-dresses-zebra-creation','english-teacher-clothing'], 'English', 'Classic pleated skater dress with watercolor books and calligraphic notes.', 'Watercolor stacked books, pressed botanicals, and delicate calligraphic notes come together on a classic pleated skater silhouette.', 69, NULL, NULL, 'Combed cotton poplin with soft lining', 'Structured bodice with hidden side pockets', ARRAY['Archive Cream'], ARRAY['XS','S','M','L','XL','2XL'], 'published', 'Literary Archive Skater Dress | English Teacher Dress | Zebra Creation', 'Classic pleated cotton poplin skater dress with stacked books print.', 'Literary Archive Skater Dress with watercolor books print'),
  ('zc-art-skirt', 'painterly-studio-midi-skirt', 'Painterly Studio Midi Skirt', 'ZC-ART-004', 'cat-art', ARRAY['all','best-selling','skirts','art-teacher-clothing'], 'Art', 'Fluid brushstroke high-waisted midi skirt in magenta, lilac, blush, and ochre.', 'Expressive brushstrokes in deep magenta, lilac, blush, and warm ochre bring gallery energy to a swishy high-waisted midi skirt.', 54, NULL, 'Favorite', 'Fluid satin-viscose weave with invisible zip', 'High-rise comfort waistband; pairs with fitted knits or tees', ARRAY['Gallery Multi'], ARRAY['XS','S','M','L','XL','2XL'], 'published', 'Painterly Studio Midi Skirt | Art Teacher Skirt | Zebra Creation', 'High-waisted fluid satin-viscose midi skirt in expressive brushstrokes.', 'Painterly Studio Midi Skirt in magenta, lilac, and warm ochre brushstrokes'),
  ('zc-history-shirt', 'atlas-cartography-shirt-dress', 'Atlas Cartography Shirt Dress', 'ZC-HIS-005', 'cat-history', ARRAY['all','skater-dresses-zebra-creation','history-teacher-clothing'], 'History', 'Belted midi shirt dress printed with antique compass roses and maps.', 'Tailored midi shirt dress featuring antique compass roses, classical engravings, and sepia-plum map lines with a matching fabric belt.', 76, NULL, NULL, 'Crisp cotton-linen blend with matte buttons', 'Classic collared bodice and softly pleated skirt', ARRAY['Sepia Plum'], ARRAY['XS','S','M','L','XL','2XL'], 'published', 'Atlas Cartography Shirt Dress | History Teacher Dress | Zebra Creation', 'Tailored cotton-linen midi shirt dress with vintage map lines.', 'Atlas Cartography Shirt Dress with antique compass roses'),
  ('zc-occ-plum-coord', 'magenta-chiffon-palazzo-set', 'Magenta Chiffon Palazzo Co-ord Set', 'ZC-OCC-006', 'cat-event-dress', ARRAY['all','event-dress'], 'Occasion Edit', 'Two-piece evening chiffon blouse and wide-leg palazzo trousers in deep magenta.', 'Two-piece evening co-ord pairing a softly draped asymmetric chiffon blouse with wide-leg high-waisted palazzo trousers in our signature deep magenta plum.', 128, NULL, 'Premium', 'Lightweight lined shimmer chiffon', 'Flowing tailored drape; ideal for galas, dinners, and celebrations', ARRAY['Magenta Plum'], ARRAY['XS','S','M','L','XL'], 'published', 'Magenta Chiffon Palazzo Co-ord Set | Occasion Edit | Zebra Creation', 'Two-piece magenta plum evening palazzo co-ord set.', 'Magenta Chiffon Palazzo Co-ord Set'),
  ('zc-occ-blush-set', 'blush-asymmetric-chiffon-ensemble', 'Blush Asymmetric Chiffon Top & Palazzo', 'ZC-OCC-007', 'cat-event-dress', ARRAY['all','event-dress'], 'Occasion Edit', 'Blush pink asymmetric cape blouse paired with ivory wide-leg palazzo trousers.', 'Airy blush pink asymmetric cape blouse paired with crisp tailored ivory wide-leg palazzo trousers for effortless evening polish.', 118, NULL, NULL, 'Sheer woven chiffon overlay with crepe trousers', 'Relaxed cape sleeve silhouette with sleek tailored trouser rise', ARRAY['Blush & Ivory'], ARRAY['XS','S','M','L','XL'], 'published', 'Blush Asymmetric Chiffon Top & Palazzo | Zebra Creation USA', 'Blush pink asymmetric cape blouse and tailored ivory palazzo set.', 'Blush Asymmetric Chiffon Top and ivory palazzo trousers'),
  ('zc-occ-lilac-tunic', 'dusty-lilac-pleated-evening-set', 'Dusty Lilac Pleated Two-Piece Set', 'ZC-OCC-008', 'cat-event-dress', ARRAY['all','event-dress'], 'Occasion Edit', 'Sunray pleated tunic and matching wide-leg trousers in dusty lilac.', 'Fine sunray pleats flow from neckline to asymmetric hem over matching wide-leg evening trousers in serene dusty lilac.', 134, NULL, 'Limited', 'Accordion-pleated georgette chiffon with tie belt', 'Adjustable belted waist with fluid full-length trouser', ARRAY['Dusty Lilac'], ARRAY['XS','S','M','L','XL'], 'published', 'Dusty Lilac Pleated Two-Piece Set | Zebra Creation USA', 'Limited-edition accordion-pleated georgette evening set in dusty lilac.', 'Dusty Lilac Pleated Two-Piece Evening Set'),
  ('zc-occ-cream-satin', 'ivory-satin-wrap-champagne-palazzo', 'Ivory Satin Wrap & Champagne Palazzo', 'ZC-OCC-009', 'cat-event-dress', ARRAY['all','event-dress'], 'Occasion Edit', 'Luminous ivory satin wrap blouse with warm champagne palazzo trousers.', 'Luminous ivory satin wrap blouse paired with flowing warm champagne palazzo trousers for understated formal elegance.', 124, NULL, NULL, 'Liquid silk-feel satin blend', 'True wrap bodice allowing customizable waist definition', ARRAY['Ivory & Champagne'], ARRAY['XS','S','M','L','XL'], 'published', 'Ivory Satin Wrap & Champagne Palazzo | Zebra Creation USA', 'Formal ivory satin wrap blouse paired with champagne palazzo trousers.', 'Ivory Satin Wrap Blouse and Champagne Palazzo Trousers'),
  ('zc-occ-plum-capelet', 'berry-plum-capelet-evening-gown', 'Berry Plum Draped Capelet Dress', 'ZC-OCC-010', 'cat-event-dress', ARRAY['all','event-dress'], 'Occasion Edit', 'Floor-grazing chiffon evening gown with fluttering capelet overlay in berry plum.', 'Graceful floor-grazing chiffon gown finished with a softly fluttering capelet overlay in rich berry plum.', 146, NULL, 'Signature', 'Soft triple-layer matte chiffon', 'Flattering empire-drape silhouette with concealed back zipper', ARRAY['Berry Plum'], ARRAY['XS','S','M','L','XL'], 'published', 'Berry Plum Draped Capelet Dress | Zebra Creation USA', 'Signature floor-grazing berry plum evening gown with chiffon capelet.', 'Berry Plum Draped Capelet Evening Gown')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_images (id, product_id, url, alt_text, is_primary, sort_order) VALUES
  ('img-zc-science-skater-1', 'zc-science-skater', '/media/product_science_dress_1798357960404.jpg', 'Botanical Science Skater Dress', TRUE, 0),
  ('img-zc-math-midi-1', 'zc-math-midi', '/media/product_math_dress_1798357960416.jpg', 'Geometric Harmony Midi Dress', TRUE, 0),
  ('img-zc-english-skater-1', 'zc-english-skater', '/media/product_english_dress_1798357974617.jpg', 'Literary Archive Skater Dress', TRUE, 0),
  ('img-zc-art-skirt-1', 'zc-art-skirt', '/media/product_art_skirt_1798357974838.jpg', 'Painterly Studio Midi Skirt', TRUE, 0),
  ('img-zc-history-shirt-1', 'zc-history-shirt', '/media/product_history_dress_1798357989170.jpg', 'Atlas Cartography Shirt Dress', TRUE, 0),
  ('img-zc-occ-plum-coord-1', 'zc-occ-plum-coord', '/media/product_occasion_palazzo_1798357961334.jpg', 'Magenta Chiffon Palazzo Co-ord Set', TRUE, 0),
  ('img-zc-occ-blush-set-1', 'zc-occ-blush-set', '/media/product_occasion_blush_1798357974439.jpg', 'Blush Asymmetric Chiffon Top & Palazzo', TRUE, 0),
  ('img-zc-occ-lilac-tunic-1', 'zc-occ-lilac-tunic', '/media/product_occasion_lilac_1798357974356.jpg', 'Dusty Lilac Pleated Two-Piece Set', TRUE, 0),
  ('img-zc-occ-cream-satin-1', 'zc-occ-cream-satin', '/media/product_occasion_cream_1798357990132.jpg', 'Ivory Satin Wrap & Champagne Palazzo', TRUE, 0),
  ('img-zc-occ-plum-capelet-1', 'zc-occ-plum-capelet', '/media/product_occasion_plum_1798358010587.jpg', 'Berry Plum Draped Capelet Dress', TRUE, 0)
ON CONFLICT (id) DO NOTHING;

-- Generate size/color variants + initial inventory idempotently
WITH variant_seed AS (
  SELECT
    p.id AS product_id,
    p.sku AS base_sku,
    c.color,
    s.size,
    p.regular_price,
    p.sale_price,
    lower(p.id || '-' || left(regexp_replace(c.color, '[^a-zA-Z0-9]', '', 'g'), 3) || '-' || s.size) AS variant_id,
    upper(p.sku || '-' || left(regexp_replace(c.color, '[^a-zA-Z0-9]', '', 'g'), 3) || '-' || s.size) AS variant_sku
  FROM public.products p
  CROSS JOIN LATERAL unnest(p.colors) AS c(color)
  CROSS JOIN LATERAL unnest(p.sizes) AS s(size)
)
INSERT INTO public.product_variants (id, product_id, sku, size, color, regular_price, sale_price, is_active)
SELECT variant_id, product_id, variant_sku, size, color, regular_price, sale_price, TRUE
FROM variant_seed
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inventory (id, variant_id, quantity_available, low_stock_threshold)
SELECT 'inv-' || v.id, v.id,
  CASE v.size WHEN 'XS' THEN 5 WHEN 'S' THEN 8 WHEN 'M' THEN 12 WHEN 'L' THEN 9 WHEN 'XL' THEN 5 ELSE 3 END,
  5
FROM public.product_variants v
ON CONFLICT (variant_id) DO NOTHING;

INSERT INTO public.discount_rules (id, name, scope, target_id, discount_type, value, is_enabled, combinable)
VALUES ('disc-occasion-10', 'Occasion Edit Welcome Event', 'category', 'cat-event-dress', 'percentage', 10, FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- To grant yourself admin access after signing up in Supabase Auth, run:
-- INSERT INTO public.admins (email, full_name, is_active)
-- VALUES ('creatixstudio9@gmail.com', 'Store Administrator', TRUE)
-- ON CONFLICT (email) DO UPDATE SET is_active = TRUE;
