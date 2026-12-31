import type {
  DbCategory,
  DbDiscountRule,
  DbInventory,
  DbProduct,
  DbProductImage,
  DbProductVariant,
  DbStoreSettings,
  LocalStoreState,
} from './types.ts';

const NOW = new Date().toISOString();

function buildVariantsForProduct(
  productId: string,
  baseSku: string,
  sizes: string[],
  colors: string[],
  regularPrice: number,
  salePrice: number | null,
  stockMatrix: number[],
): { variants: DbProductVariant[]; inventory: DbInventory[] } {
  const variants: DbProductVariant[] = [];
  const inventory: DbInventory[] = [];
  let idx = 0;

  for (const color of colors) {
    const colorCode = color.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'STD';
    for (const size of sizes) {
      const id = `${productId}-${colorCode.toLowerCase()}-${size.toLowerCase()}`;
      const sku = `${baseSku}-${colorCode}-${size.toUpperCase()}`;
      const qty = stockMatrix[idx % stockMatrix.length] ?? 8;
      variants.push({
        id,
        product_id: productId,
        sku,
        size,
        color,
        regular_price: regularPrice,
        sale_price: salePrice,
        is_active: true,
      });
      inventory.push({
        id: `inv-${id}`,
        variant_id: id,
        quantity_available: qty,
        low_stock_threshold: 5,
        updated_at: NOW,
      });
      idx += 1;
    }
  }
  return { variants, inventory };
}

export function createInitialSeedState(): LocalStoreState {
  const categories: DbCategory[] = [
    {
      id: 'cat-skater-dresses',
      slug: 'skater-dresses-zebra-creation',
      name: 'Teacher Skater Dresses',
      eyebrow: 'Subject-Themed Classroom Outfits',
      description:
        'Shop subject-themed teacher skater dresses — math, science, chemistry, English, art, history & astronomy prints. Soft stretch fabric, XS–2XL.',
      image_url: '/media/product_science_dress_1798357960404.jpg',
      image_alt: 'Zebra Creation subject-themed teacher skater dresses',
      seo_title: 'Teacher Skater Dresses | Subject-Themed Classroom Outfits | Zebra Creation',
      meta_description:
        'Shop subject-themed teacher skater dresses — math, science, chemistry, English, art, history & astronomy prints. Soft stretch fabric, XS–2XL. Perfect classroom outfit or teacher gift.',
      status: 'published',
      sort_order: 1,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-skirts',
      slug: 'skirts',
      name: 'Teacher Skirts',
      eyebrow: 'Subject-Themed Skater Skirts',
      description:
        'Shop teacher skirts — floral, vintage map, dark academia, masquerade & English teacher prints with a flattering high-waisted skater fit in XS–2XL.',
      image_url: '/media/product_art_skirt_1798357974838.jpg',
      image_alt: 'Subject-themed high-waisted teacher skater skirts',
      seo_title: 'Teacher Skirts | Subject-Themed Skater Skirts for Educators | Zebra Creation',
      meta_description:
        'Shop teacher skirts — floral, vintage map, dark academia, masquerade & English teacher prints. High-waisted skater fit, XS–2XL. Perfect classroom wear or teacher appreciation gift.',
      status: 'published',
      sort_order: 2,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-leggings',
      slug: 'leggings',
      name: 'Teacher Leggings',
      eyebrow: 'High-Waisted Printed Leggings',
      description:
        'Shop printed classroom leggings — astronomy, constellation, vintage map, English & retro 80s prints in comfortable 4-way stretch.',
      image_url: '/media/editorial_why_us_1798357959735.jpg',
      image_alt: 'Printed high-waisted teacher leggings in 4-way stretch',
      seo_title: 'Teacher Leggings | Printed High-Waisted Classroom Leggings | Zebra Creation',
      meta_description:
        'Shop teacher leggings — astronomy, constellation, vintage map, English & retro 80s prints. High-waisted, 4-way stretch, XS–2XL. Perfect teacher gift or back to school outfit.',
      status: 'published',
      sort_order: 3,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-sweatshirts',
      slug: 'sweatshirts-zebra-creation',
      name: 'Teacher Sweatshirts',
      eyebrow: 'Back to School Layers',
      description:
        'Cozy back to school teacher sweatshirts featuring grade-level, subject, and literary prints on soft cotton-poly blend crewnecks.',
      image_url: '/media/editorial_school_day_1798357959373.jpg',
      image_alt: 'Back to school subject-themed teacher sweatshirts',
      seo_title: 'Back to School Teacher Sweatshirts | Zebra Creation',
      meta_description:
        'Cozy back to school teacher sweatshirts — grade-level, subject, and literary prints. Soft cotton-poly blend crewnecks. Shop Zebra Creation.',
      status: 'published',
      sort_order: 4,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-event-dress',
      slug: 'event-dress',
      name: 'Premium Dress Collection',
      eyebrow: 'Evening Gowns & Palazzo Sets',
      description:
        'Shop celestial evening gowns, chiffon floral wide-leg palazzo co-ord sets, asymmetric tunics, and formal dresses with pockets.',
      image_url: '/media/product_occasion_palazzo_1798357961334.jpg',
      image_alt: 'Zebra Creation Premium Dress Collection palazzo sets and eveningwear',
      seo_title: 'Formal Evening Gowns | Palazzo Sets & Occasionwear | Zebra Creation',
      meta_description:
        'Shop celestial evening gowns, chiffon wide-leg palazzo co-ord sets, and formal dresses with pockets. Sizes XS–XL with fast US shipping.',
      status: 'published',
      sort_order: 5,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-best-selling',
      slug: 'best-selling',
      name: 'Teachers’ Favorites',
      eyebrow: 'Best Selling Teacher Apparel',
      description:
        'Shop Zebra Creation’s bestselling teacher skater dresses, subject-themed skirts, leggings & botanical classroom styles.',
      image_url: '/media/product_math_dress_1798357960416.jpg',
      image_alt: 'Best selling Zebra Creation teacher dresses and skirts',
      seo_title: 'Best Selling Teacher Dresses & Evening Gowns | Zebra Creation',
      meta_description:
        "Shop Zebra Creation's bestselling teacher skater dresses, subject-themed skirts, leggings & celestial evening gowns. Top-rated styles for classroom wear & teacher gifts.",
      status: 'published',
      sort_order: 6,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-math',
      slug: 'math-teacher-clothing',
      name: 'Math Teacher',
      eyebrow: 'Wear What You Teach',
      description:
        'Math teacher dresses and leggings with algebra, geometry, and equation all-over prints — classroom-ready, comfortable, and subject-specific.',
      image_url: '/media/product_math_dress_1798357960416.jpg',
      image_alt: 'Math teacher dresses and equation print outfits',
      seo_title: 'Math Teacher | Zebra Creation',
      meta_description:
        'Math teacher dresses and leggings with algebra, geometry, and equation all-over prints. Designed for Math teachers who want to wear what they teach — classroom-ready, XS–2XL.',
      status: 'published',
      sort_order: 7,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-science',
      slug: 'science-teacher-clothing',
      name: 'Science Teacher',
      eyebrow: 'Wear What You Teach',
      description:
        'Science teacher dresses, skirts, and leggings with Chemistry atoms, botanical field-guide, Astronomy constellations, and Biology designs.',
      image_url: '/media/product_science_dress_1798357960404.jpg',
      image_alt: 'Science teacher botanical and chemistry print dresses',
      seo_title: 'Science Teacher | Zebra Creation',
      meta_description:
        'Science teacher dresses, skirts, and leggings with subject-specific prints — Chemistry atoms, Astronomy constellations, Physics equations, and Biology designs.',
      status: 'published',
      sort_order: 8,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-english',
      slug: 'english-teacher-clothing',
      name: 'English Teacher',
      eyebrow: 'Wear What You Teach',
      description:
        'English teacher dresses, skirts, and leggings with bookish, vintage manuscript, and literary all-over prints crafted for educators.',
      image_url: '/media/product_english_dress_1798357974617.jpg',
      image_alt: 'English teacher vintage manuscript and literary dresses',
      seo_title: 'English Teacher | Zebra Creation',
      meta_description:
        'English teacher dresses, skirts, and leggings with bookish, vintage manuscript, and literary all-over prints. Designed for English, Literature, Reading, and Library teachers.',
      status: 'published',
      sort_order: 9,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-art',
      slug: 'art-teacher-clothing',
      name: 'Art Teacher',
      eyebrow: 'Wear What You Teach',
      description:
        'Art teacher dresses and skirts with paint stroke, retro 80s, and abstract all-over prints made for Art, Drama, and Theater educators.',
      image_url: '/media/product_art_skirt_1798357974838.jpg',
      image_alt: 'Art teacher paint stroke printed skater skirt',
      seo_title: 'Art Teacher | Zebra Creation',
      meta_description:
        'Art teacher dresses and skirts with paint stroke, retro 80s, and abstract all-over prints. Made for Art, Drama, and Theater teachers who want their outfit to match their creative energy.',
      status: 'published',
      sort_order: 10,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: 'cat-history',
      slug: 'history-teacher-clothing',
      name: 'History Teacher',
      eyebrow: 'Wear What You Teach',
      description:
        'History and Geography teacher dresses, skirts, and leggings featuring vintage world map, compass rose, and historical cartography prints.',
      image_url: '/media/product_history_dress_1798357989170.jpg',
      image_alt: 'History and Geography teacher vintage map print dress',
      seo_title: 'History Teacher | Zebra Creation',
      meta_description:
        'History and Geography teacher dresses, skirts, and leggings with vintage world map, treasure map, and historical all-over prints. Perfect for Social Studies teachers.',
      status: 'published',
      sort_order: 11,
      created_at: NOW,
      updated_at: NOW,
    },
  ];

  const rawProducts: Array<{
    id: string;
    slug: string;
    title: string;
    sku: string;
    category_id: string;
    collections: string[];
    subject: string;
    short_description: string;
    description: string;
    regular_price: number;
    sale_price: number | null;
    badge: string | null;
    fabric: string;
    fit_notes: string;
    colors: string[];
    sizes: string[];
    image: string;
    image_alt: string;
    stockMatrix: number[];
    seo_title: string;
    meta_description: string;
  }> = [
    {
      id: 'zc-science-skater',
      slug: 'botanical-science-skater-dress',
      title: 'Botanical Science Skater Dress',
      sku: 'ZC-SCI-001',
      category_id: 'cat-science',
      collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'science-teacher-clothing'],
      subject: 'Science',
      short_description: 'Vintage botanical specimen skater dress in plum, dusty blush, and sage on ivory.',
      description: 'A flattering A-line skater dress detailed with vintage botanical specimens and fine field-guide linework in deep plum, dusty blush, and sage on warm ivory.',
      regular_price: 82,
      sale_price: 68,
      badge: 'Bestseller',
      fabric: 'Soft breathable cotton-modal stretch jersey',
      fit_notes: 'True to size with a gently cinched waist and knee-grazing flare skirt',
      colors: ['Warm Ivory', 'Deep Plum'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      image: '/media/product_science_dress_1798357960404.jpg',
      image_alt: 'Botanical Science Skater Dress in plum and sage print on warm ivory',
      stockMatrix: [6, 9, 12, 8, 4, 2, 5, 7, 10, 6, 3, 2],
      seo_title: 'Science Teacher Dress — Vintage Botanical & Herbarium Print | Zebra Creation',
      meta_description: 'Shop the Botanical Science Skater Dress in sizes XS–2XL. Dye-sublimated vintage botanical print on soft stretch jersey for science teachers.',
    },
    {
      id: 'zc-math-midi',
      slug: 'geometric-harmony-midi-dress',
      title: 'Geometric Harmony Midi Dress',
      sku: 'ZC-MTH-002',
      category_id: 'cat-math',
      collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'math-teacher-clothing'],
      subject: 'Math',
      short_description: 'Golden-ratio arc and geometric equation classroom midi dress for Math teachers.',
      description: 'Inspired by golden-ratio arcs, algebra symmetry, and fine drafting marks. This wrinkle-resistant midi teacher dress drapes effortlessly from morning bell to faculty meetings.',
      regular_price: 72,
      sale_price: null,
      badge: 'New Print',
      fabric: 'Midweight wrinkle-resistant knit blend',
      fit_notes: 'Relaxed midi length designed for easy all-day classroom movement',
      colors: ['Drafting Navy', 'Soft Lilac'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      image: '/media/product_math_dress_1798357960416.jpg',
      image_alt: 'Math Teacher Geometric Harmony Midi Dress featuring golden-ratio arcs',
      stockMatrix: [4, 11, 14, 9, 5, 3, 3, 6, 8, 5, 4, 1],
      seo_title: 'Math Teacher Dress | Geometric Harmony Classroom Outfit | Zebra Creation',
      meta_description: 'Wrinkle-resistant geometric midi dress inspired by golden-ratio arcs and math prints. Classroom-ready sizes XS–2XL with USD checkout.',
    },
    {
      id: 'zc-english-skater',
      slug: 'literary-archive-skater-dress',
      title: 'Literary Archive Skater Dress',
      sku: 'ZC-ENG-003',
      category_id: 'cat-english',
      collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'english-teacher-clothing'],
      subject: 'English',
      short_description: 'Vintage letter and watercolor book print skater dress | English Teacher outfit.',
      description: 'Watercolor stacked books, vintage manuscript letters, and delicate calligraphic notes come together on a classic pleated A-line skater silhouette with pockets.',
      regular_price: 69,
      sale_price: null,
      badge: null,
      fabric: 'Combed cotton poplin with soft lining',
      fit_notes: 'Structured bodice with hidden side pockets',
      colors: ['Archive Cream'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      image: '/media/product_english_dress_1798357974617.jpg',
      image_alt: 'Vintage Letter Print Skater Dress | English Teacher Outfit',
      stockMatrix: [7, 10, 15, 11, 6, 3],
      seo_title: 'Vintage Letter Print Skater Dress | English Teacher Outfit | Zebra Creation',
      meta_description: 'Classic pleated cotton poplin skater dress with stacked books and literary manuscript print plus pockets. Ships across the USA.',
    },
    {
      id: 'zc-art-skirt',
      slug: 'painterly-studio-midi-skirt',
      title: 'Painterly Studio Midi Skirt',
      sku: 'ZC-ART-004',
      category_id: 'cat-art',
      collections: ['all', 'best-selling', 'skirts', 'art-teacher-clothing'],
      subject: 'Art',
      short_description: 'High-waisted paint stroke skater skirt in magenta, lilac, blush & ochre.',
      description: 'Expressive brushstrokes in deep magenta, lilac, blush, and warm ochre bring studio energy to a swishy high-waisted teacher skirt crafted for Art and Drama educators.',
      regular_price: 54,
      sale_price: null,
      badge: 'Favorite',
      fabric: 'Fluid satin-viscose weave with invisible zip',
      fit_notes: 'High-rise comfort waistband; pairs with fitted knits or tees',
      colors: ['Gallery Multi'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      image: '/media/product_art_skirt_1798357974838.jpg',
      image_alt: 'Painterly Studio Midi Skirt | Art Teacher Skater Skirt',
      stockMatrix: [5, 8, 12, 9, 4, 2],
      seo_title: 'Painterly Studio Midi Skirt | Art Teacher Outfit | Zebra Creation',
      meta_description: 'High-waisted fluid teacher skirt in expressive paint-stroke prints. Sizes XS–2XL for Art, Drama, and creative classroom wear.',
    },
    {
      id: 'zc-history-shirt',
      slug: 'atlas-cartography-shirt-dress',
      title: 'Atlas Cartography Shirt Dress',
      sku: 'ZC-HIS-005',
      category_id: 'cat-history',
      collections: ['all', 'skater-dresses-zebra-creation', 'history-teacher-clothing'],
      subject: 'History',
      short_description: 'Vintage world map & compass rose shirt dress for History and Geography teachers.',
      description: 'Tailored midi shirt dress featuring antique compass roses, classical engravings, and vintage world map lines crafted for History, Geography, and Social Studies teachers.',
      regular_price: 76,
      sale_price: null,
      badge: null,
      fabric: 'Crisp cotton-linen blend with matte buttons',
      fit_notes: 'Classic collared bodice and softly pleated skirt',
      colors: ['Sepia Plum'],
      sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      image: '/media/product_history_dress_1798357989170.jpg',
      image_alt: 'Atlas Cartography Shirt Dress with vintage world map and compass roses',
      stockMatrix: [3, 7, 10, 7, 4, 2],
      seo_title: 'Atlas Cartography Shirt Dress | History Teacher Outfit | Zebra Creation',
      meta_description: 'Tailored vintage map and antique compass shirt dress for History & Geography teachers. Classroom-ready in sizes XS–2XL.',
    },
    {
      id: 'zc-occ-plum-coord',
      slug: 'magenta-chiffon-palazzo-set',
      title: 'Magenta Chiffon Palazzo Co-ord Set',
      sku: 'ZC-OCC-006',
      category_id: 'cat-event-dress',
      collections: ['all', 'event-dress'],
      subject: 'Occasion Edit',
      short_description: 'Two-piece evening chiffon blouse and wide-leg palazzo trousers in deep magenta.',
      description: 'Two-piece evening co-ord pairing a softly draped asymmetric chiffon blouse with wide-leg high-waisted palazzo trousers in our signature deep magenta plum.',
      regular_price: 128,
      sale_price: null,
      badge: 'Premium',
      fabric: 'Lightweight lined shimmer chiffon',
      fit_notes: 'Flowing tailored drape; ideal for galas, dinners, and celebrations',
      colors: ['Magenta Plum'],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      image: '/media/product_occasion_palazzo_1798357961334.jpg',
      image_alt: 'Magenta Chiffon Palazzo Co-ord Set',
      stockMatrix: [4, 7, 9, 6, 3],
      seo_title: 'Magenta Chiffon Palazzo Co-ord Set | Occasion Edit | Zebra Creation',
      meta_description: 'Two-piece magenta plum evening palazzo co-ord set in lined shimmer chiffon. US shipping in USD.',
    },
    {
      id: 'zc-occ-blush-set',
      slug: 'blush-asymmetric-chiffon-ensemble',
      title: 'Blush Asymmetric Chiffon Top & Palazzo',
      sku: 'ZC-OCC-007',
      category_id: 'cat-event-dress',
      collections: ['all', 'event-dress'],
      subject: 'Occasion Edit',
      short_description: 'Blush pink asymmetric cape blouse paired with ivory wide-leg palazzo trousers.',
      description: 'Airy blush pink asymmetric cape blouse paired with crisp tailored ivory wide-leg palazzo trousers for effortless evening polish.',
      regular_price: 118,
      sale_price: null,
      badge: null,
      fabric: 'Sheer woven chiffon overlay with crepe trousers',
      fit_notes: 'Relaxed cape sleeve silhouette with sleek tailored trouser rise',
      colors: ['Blush & Ivory'],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      image: '/media/product_occasion_blush_1798357974439.jpg',
      image_alt: 'Blush Asymmetric Chiffon Top and ivory palazzo trousers',
      stockMatrix: [3, 6, 8, 5, 4],
      seo_title: 'Blush Asymmetric Chiffon Top & Palazzo | Zebra Creation USA',
      meta_description: 'Effortless blush pink asymmetric cape blouse and tailored ivory palazzo set. Shipped across the USA.',
    },
    {
      id: 'zc-occ-lilac-tunic',
      slug: 'dusty-lilac-pleated-evening-set',
      title: 'Dusty Lilac Pleated Two-Piece Set',
      sku: 'ZC-OCC-008',
      category_id: 'cat-event-dress',
      collections: ['all', 'event-dress'],
      subject: 'Occasion Edit',
      short_description: 'Sunray pleated tunic and matching wide-leg trousers in dusty lilac.',
      description: 'Fine sunray pleats flow from neckline to asymmetric hem over matching wide-leg evening trousers in serene dusty lilac.',
      regular_price: 134,
      sale_price: null,
      badge: 'Limited',
      fabric: 'Accordion-pleated georgette chiffon with tie belt',
      fit_notes: 'Adjustable belted waist with fluid full-length trouser',
      colors: ['Dusty Lilac'],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      image: '/media/product_occasion_lilac_1798357974356.jpg',
      image_alt: 'Dusty Lilac Pleated Two-Piece Evening Set',
      stockMatrix: [2, 4, 5, 3, 1],
      seo_title: 'Dusty Lilac Pleated Two-Piece Set | Zebra Creation USA',
      meta_description: 'Limited-edition accordion-pleated georgette evening set in dusty lilac. Available exclusively for US shipping.',
    },
    {
      id: 'zc-occ-cream-satin',
      slug: 'ivory-satin-wrap-champagne-palazzo',
      title: 'Ivory Satin Wrap & Champagne Palazzo',
      sku: 'ZC-OCC-009',
      category_id: 'cat-event-dress',
      collections: ['all', 'event-dress'],
      subject: 'Occasion Edit',
      short_description: 'Luminous ivory satin wrap blouse with warm champagne palazzo trousers.',
      description: 'Luminous ivory satin wrap blouse paired with flowing warm champagne palazzo trousers for understated formal elegance.',
      regular_price: 124,
      sale_price: null,
      badge: null,
      fabric: 'Liquid silk-feel satin blend',
      fit_notes: 'True wrap bodice allowing customizable waist definition',
      colors: ['Ivory & Champagne'],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      image: '/media/product_occasion_cream_1798357990132.jpg',
      image_alt: 'Ivory Satin Wrap Blouse and Champagne Palazzo Trousers',
      stockMatrix: [4, 6, 7, 5, 2],
      seo_title: 'Ivory Satin Wrap & Champagne Palazzo | Zebra Creation USA',
      meta_description: 'Formal ivory satin wrap blouse paired with warm champagne palazzo trousers. USD checkout & US delivery.',
    },
    {
      id: 'zc-occ-plum-capelet',
      slug: 'berry-plum-capelet-evening-gown',
      title: 'Berry Plum Draped Capelet Dress',
      sku: 'ZC-OCC-010',
      category_id: 'cat-event-dress',
      collections: ['all', 'event-dress'],
      subject: 'Occasion Edit',
      short_description: 'Floor-grazing chiffon evening gown with fluttering capelet overlay in berry plum.',
      description: 'Graceful floor-grazing chiffon gown finished with a softly fluttering capelet overlay in rich berry plum.',
      regular_price: 146,
      sale_price: null,
      badge: 'Signature',
      fabric: 'Soft triple-layer matte chiffon',
      fit_notes: 'Flattering empire-drape silhouette with concealed back zipper',
      colors: ['Berry Plum'],
      sizes: ['XS', 'S', 'M', 'L', 'XL'],
      image: '/media/product_occasion_plum_1798358010587.jpg',
      image_alt: 'Berry Plum Draped Capelet Evening Gown',
      stockMatrix: [3, 5, 8, 4, 2],
      seo_title: 'Berry Plum Draped Capelet Dress | Zebra Creation USA',
      meta_description: 'Signature floor-grazing berry plum evening gown with triple-layer matte chiffon capelet. Ships across the USA.',
    },
  ];

  const products: DbProduct[] = [];
  const product_images: DbProductImage[] = [];
  const product_variants: DbProductVariant[] = [];
  const inventory: DbInventory[] = [];

  for (const item of rawProducts) {
    products.push({
      id: item.id,
      slug: item.slug,
      title: item.title,
      sku: item.sku,
      category_id: item.category_id,
      collections: item.collections,
      subject: item.subject,
      short_description: item.short_description,
      description: item.description,
      regular_price: item.regular_price,
      sale_price: item.sale_price,
      badge: item.badge,
      fabric: item.fabric,
      fit_notes: item.fit_notes,
      colors: item.colors,
      sizes: item.sizes,
      status: 'published',
      seo_title: item.seo_title,
      meta_description: item.meta_description,
      image_alt: item.image_alt,
      created_at: NOW,
      updated_at: NOW,
    });

    product_images.push({
      id: `img-${item.id}-1`,
      product_id: item.id,
      url: item.image,
      alt_text: item.image_alt,
      is_primary: true,
      sort_order: 0,
    });

    const built = buildVariantsForProduct(
      item.id,
      item.sku,
      item.sizes,
      item.colors,
      item.regular_price,
      item.sale_price,
      item.stockMatrix,
    );
    product_variants.push(...built.variants);
    inventory.push(...built.inventory);
  }

  const discount_rules: DbDiscountRule[] = [
    {
      id: 'disc-occasion-10',
      name: 'Occasion Edit Welcome Event',
      scope: 'category',
      target_id: 'cat-event-dress',
      discount_type: 'percentage',
      value: 10,
      starts_at: null,
      expires_at: null,
      is_enabled: false,
      combinable: false,
      created_at: NOW,
      updated_at: NOW,
    },
  ];

  const store_settings: DbStoreSettings = {
    id: 'default',
    store_name: 'Zebra Creation',
    currency: 'USD',
    country_only: 'US',
    flat_shipping_rate: 8.95,
    free_shipping_threshold: 100,
    default_tax_rate: 0.06,
    state_tax_rates: {
      CA: 0.0725,
      NY: 0.04,
      TX: 0.0625,
      FL: 0.06,
      WA: 0.065,
      IL: 0.0625,
    },
    low_stock_threshold: 5,
    enforce_us_geo_restriction: process.env.ENFORCE_US_GEO_RESTRICTION === 'true',
    support_email: 'support@zebracreation.us',
    updated_at: NOW,
  };

  return {
    admins: [],
    categories,
    products,
    product_images,
    product_variants,
    inventory,
    discount_rules,
    customers: [],
    orders: [],
    order_items: [],
    payment_transactions: [],
    store_settings,
    newsletter_subscribers: [],
    contact_messages: [],
    product_reviews: [],
    promo_codes: [],
  };
}
