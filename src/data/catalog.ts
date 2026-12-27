import heroBannerImg from '../assets/images/hero_banner_1798357958610.jpg';
import editorialSchoolDayImg from '../assets/images/editorial_school_day_1798357959373.jpg';
import editorialWhyUsImg from '../assets/images/editorial_why_us_1798357959735.jpg';
import scienceDressImg from '../assets/images/product_science_dress_1798357960404.jpg';
import mathDressImg from '../assets/images/product_math_dress_1798357960416.jpg';
import englishDressImg from '../assets/images/product_english_dress_1798357974617.jpg';
import artSkirtImg from '../assets/images/product_art_skirt_1798357974838.jpg';
import historyDressImg from '../assets/images/product_history_dress_1798357989170.jpg';
import occasionPalazzoImg from '../assets/images/product_occasion_palazzo_1798357961334.jpg';
import occasionBlushImg from '../assets/images/product_occasion_blush_1798357974439.jpg';
import occasionLilacImg from '../assets/images/product_occasion_lilac_1798357974356.jpg';
import occasionCreamImg from '../assets/images/product_occasion_cream_1798357990132.jpg';
import occasionPlumImg from '../assets/images/product_occasion_plum_1798358010587.jpg';

import type { CollectionMeta, Product } from '../types/store';

export const EDITORIAL_MEDIA = {
  heroBanner: heroBannerImg,
  schoolDay: editorialSchoolDayImg,
  whyUs: editorialWhyUsImg,
};

export const COLLECTIONS: Record<string, CollectionMeta> = {
  all: {
    handle: 'all',
    title: 'All Styles',
    eyebrow: 'Zebra Creation Collection',
    description:
      'Browse the complete Zebra Creation wardrobe — from expressive subject-led teacher dresses to our separate occasionwear edit.',
  },
  'best-selling': {
    handle: 'best-selling',
    title: 'Teacher Favorites',
    eyebrow: 'Most Loved',
    description:
      'Discover subject-inspired dresses and expressive pieces for your everyday classroom wardrobe.',
  },
  'skater-dresses-zebra-creation': {
    handle: 'skater-dresses-zebra-creation',
    title: 'Teacher Dresses',
    eyebrow: 'Signature Silhouettes',
    description:
      'Expressive skater and midi dresses shaped around vintage-inspired classroom prints.',
  },
  skirts: {
    handle: 'skirts',
    title: 'Teacher Skirts',
    eyebrow: 'Everyday Movement',
    description: 'Flowing printed midi skirts made for pairing with your favorite knits and tees.',
  },
  leggings: {
    handle: 'leggings',
    title: 'Leggings',
    eyebrow: 'Casual Edit',
    description: 'Comfortable everyday pieces with a subtle subject-inspired point of view.',
  },
  'sweatshirts-zebra-creation': {
    handle: 'sweatshirts-zebra-creation',
    title: 'Sweatshirts',
    eyebrow: 'Relaxed Layers',
    description: 'Soft studio layers inspired by favorite classroom themes and weekends.',
  },
  'event-dress': {
    handle: 'event-dress',
    title: 'The Occasion Edit',
    eyebrow: 'Evening & Events',
    description:
      'Explore coordinated sets, palazzo styles and eveningwear from our premium collection.',
  },
  'math-teacher-clothing': {
    handle: 'math-teacher-clothing',
    title: 'Math Teacher',
    eyebrow: 'Shop By Subject',
    description: 'Explore designs inspired by numbers, patterns and problem-solving.',
  },
  'science-teacher-clothing': {
    handle: 'science-teacher-clothing',
    title: 'Science Teacher',
    eyebrow: 'Shop By Subject',
    description: 'Discover science-led prints and classroom themes.',
  },
  'english-teacher-clothing': {
    handle: 'english-teacher-clothing',
    title: 'English Teacher',
    eyebrow: 'Shop By Subject',
    description: 'Find styles inspired by books, language and literature.',
  },
  'art-teacher-clothing': {
    handle: 'art-teacher-clothing',
    title: 'Art Teacher',
    eyebrow: 'Shop By Subject',
    description: 'Explore creative motifs and expressive prints.',
  },
  'history-teacher-clothing': {
    handle: 'history-teacher-clothing',
    title: 'History Teacher',
    eyebrow: 'Shop By Subject',
    description: 'Discover history-inspired classroom themes.',
  },
};

export const PRODUCTS: Product[] = [
  {
    id: 'zc-science-skater',
    handle: 'botanical-science-skater-dress',
    title: 'Botanical Science Skater Dress',
    category: 'dresses',
    collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'science-teacher-clothing'],
    subject: 'Science',
    price: 68,
    compareAtPrice: 82,
    badge: 'Bestseller',
    image: scienceDressImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    description:
      'A flattering A-line skater dress detailed with vintage botanical specimens and fine field-guide linework in deep plum, dusty blush, and sage on warm ivory.',
    fabric: 'Soft breathable cotton-modal stretch jersey',
    fit: 'True to size with a gently cinched waist and knee-grazing flare skirt',
  },
  {
    id: 'zc-math-midi',
    handle: 'geometric-harmony-midi-dress',
    title: 'Geometric Harmony Midi Dress',
    category: 'dresses',
    collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'math-teacher-clothing'],
    subject: 'Math',
    price: 72,
    badge: 'New Print',
    image: mathDressImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    description:
      'Inspired by golden-ratio arcs, symmetry, and fine drafting marks. This short-sleeve midi drapes effortlessly from morning bell to faculty meeting.',
    fabric: 'Midweight wrinkle-resistant knit blend',
    fit: 'Relaxed midi length designed for easy all-day movement',
  },
  {
    id: 'zc-english-skater',
    handle: 'literary-archive-skater-dress',
    title: 'Literary Archive Skater Dress',
    category: 'dresses',
    collections: ['all', 'best-selling', 'skater-dresses-zebra-creation', 'english-teacher-clothing'],
    subject: 'English',
    price: 69,
    image: englishDressImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    description:
      'Watercolor stacked books, pressed botanicals, and delicate calligraphic notes come together on a classic pleated skater silhouette.',
    fabric: 'Combed cotton poplin with soft lining',
    fit: 'Structured bodice with hidden side pockets',
  },
  {
    id: 'zc-art-skirt',
    handle: 'painterly-studio-midi-skirt',
    title: 'Painterly Studio Midi Skirt',
    category: 'skirts',
    collections: ['all', 'best-selling', 'skirts', 'art-teacher-clothing'],
    subject: 'Art',
    price: 54,
    badge: 'Favorite',
    image: artSkirtImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    description:
      'Expressive brushstrokes in deep magenta, lilac, blush, and warm ochre bring gallery energy to a swishy high-waisted midi skirt.',
    fabric: 'Fluid satin-viscose weave with invisible zip',
    fit: 'High-rise comfort waistband; pairs with fitted knits or tees',
  },
  {
    id: 'zc-history-shirt',
    handle: 'atlas-cartography-shirt-dress',
    title: 'Atlas Cartography Shirt Dress',
    category: 'dresses',
    collections: ['all', 'skater-dresses-zebra-creation', 'history-teacher-clothing'],
    subject: 'History',
    price: 76,
    image: historyDressImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
    description:
      'Tailored midi shirt dress featuring antique compass roses, classical engravings, and sepia-plum map lines with a matching fabric belt.',
    fabric: 'Crisp cotton-linen blend with matte buttons',
    fit: 'Classic collared bodice and softly pleated skirt',
  },
  {
    id: 'zc-occ-plum-coord',
    handle: 'magenta-chiffon-palazzo-set',
    title: 'Magenta Chiffon Palazzo Co-ord Set',
    category: 'occasion',
    collections: ['all', 'event-dress'],
    subject: 'Occasion Edit',
    price: 128,
    badge: 'Premium',
    image: occasionPalazzoImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Two-piece evening co-ord pairing a softly draped asymmetric chiffon blouse with wide-leg high-waisted palazzo trousers in our signature deep magenta plum.',
    fabric: 'Lightweight lined shimmer chiffon',
    fit: 'Flowing tailored drape; ideal for galas, dinners, and celebrations',
  },
  {
    id: 'zc-occ-blush-set',
    handle: 'blush-asymmetric-chiffon-ensemble',
    title: 'Blush Asymmetric Chiffon Top & Palazzo',
    category: 'occasion',
    collections: ['all', 'event-dress'],
    subject: 'Occasion Edit',
    price: 118,
    image: occasionBlushImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Airy blush pink asymmetric cape blouse paired with crisp tailored ivory wide-leg palazzo trousers for effortless evening polish.',
    fabric: 'Sheer woven chiffon overlay with crepe trousers',
    fit: 'Relaxed cape sleeve silhouette with sleek tailored trouser rise',
  },
  {
    id: 'zc-occ-lilac-tunic',
    handle: 'dusty-lilac-pleated-evening-set',
    title: 'Dusty Lilac Pleated Two-Piece Set',
    category: 'occasion',
    collections: ['all', 'event-dress'],
    subject: 'Occasion Edit',
    price: 134,
    badge: 'Limited',
    image: occasionLilacImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Fine sunray pleats flow from neckline to asymmetric hem over matching wide-leg evening trousers in serene dusty lilac.',
    fabric: 'Accordion-pleated georgette chiffon with tie belt',
    fit: 'Adjustable belted waist with fluid full-length trouser',
  },
  {
    id: 'zc-occ-cream-satin',
    handle: 'ivory-satin-wrap-champagne-palazzo',
    title: 'Ivory Satin Wrap & Champagne Palazzo',
    category: 'occasion',
    collections: ['all', 'event-dress'],
    subject: 'Occasion Edit',
    price: 124,
    image: occasionCreamImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Luminous ivory satin wrap blouse paired with flowing warm champagne palazzo trousers for understated formal elegance.',
    fabric: 'Liquid silk-feel satin blend',
    fit: 'True wrap bodice allowing customizable waist definition',
  },
  {
    id: 'zc-occ-plum-capelet',
    handle: 'berry-plum-capelet-evening-gown',
    title: 'Berry Plum Draped Capelet Dress',
    category: 'occasion',
    collections: ['all', 'event-dress'],
    subject: 'Occasion Edit',
    price: 146,
    badge: 'Signature',
    image: occasionPlumImg,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Graceful floor-grazing chiffon gown finished with a softly fluttering capelet overlay in rich berry plum.',
    fabric: 'Soft triple-layer matte chiffon',
    fit: 'Flattering empire-drape silhouette with concealed back zipper',
  },
];

export const ZEBRA_EDIT_CATEGORIES = [
  {
    title: 'Teacher Dresses',
    text: 'Expressive dresses with subject-inspired prints.',
    linkLabel: 'Explore styles',
    handle: 'skater-dresses-zebra-creation',
    icon: 'dress',
  },
  {
    title: 'Teacher Skirts',
    text: 'Explore printed styles for your everyday wardrobe.',
    linkLabel: 'Explore styles',
    handle: 'skirts',
    icon: 'skirt',
  },
  {
    title: 'Leggings',
    text: 'Discover casual pieces with a point of view.',
    linkLabel: 'Explore styles',
    handle: 'leggings',
    icon: 'layers',
  },
  {
    title: 'Sweatshirts',
    text: 'Explore relaxed styles inspired by classroom interests.',
    linkLabel: 'Explore styles',
    handle: 'sweatshirts-zebra-creation',
    icon: 'sparkle',
  },
  {
    title: 'All Styles',
    text: 'Browse the complete Zebra Creation collection.',
    linkLabel: 'Explore styles',
    handle: 'all',
    icon: 'grid',
  },
];

export const SUBJECT_CATEGORIES = [
  {
    title: 'Math Teacher',
    text: 'Explore designs inspired by numbers, patterns and problem-solving.',
    linkLabel: 'Shop Math',
    handle: 'math-teacher-clothing',
    icon: 'compass',
  },
  {
    title: 'Science Teacher',
    text: 'Discover science-led prints and classroom themes.',
    linkLabel: 'Shop Science',
    handle: 'science-teacher-clothing',
    icon: 'flask',
  },
  {
    title: 'English Teacher',
    text: 'Find styles inspired by books, language and literature.',
    linkLabel: 'Shop English',
    handle: 'english-teacher-clothing',
    icon: 'book',
  },
  {
    title: 'Art Teacher',
    text: 'Explore creative motifs and expressive prints.',
    linkLabel: 'Shop Art',
    handle: 'art-teacher-clothing',
    icon: 'palette',
  },
  {
    title: 'History Teacher',
    text: 'Discover history-inspired classroom themes.',
    linkLabel: 'Shop History',
    handle: 'history-teacher-clothing',
    icon: 'globe',
  },
];

export const FAQ_ITEMS = [
  {
    id: 'q1',
    question: 'What sizes do teacher dresses come in?',
    answer:
      'Teacher apparel at Zebra Creation runs XS–2XL. Premium dress styles may vary — check the individual product size chart.',
  },
  {
    id: 'q2',
    question: 'Do you have science teacher dresses?',
    answer:
      'Yes — science teacher styles include the Botanical Science Skater Dress, Microscope Print Skirt, and Long Sleeve Science Midi Dress.',
  },
  {
    id: 'q3',
    question: 'Do you ship teacher clothing across the USA?',
    answer:
      'Yes — we ship across the United States. Shipping costs are calculated at checkout. See our Shipping Policy for delivery timelines.',
  },
  {
    id: 'q4',
    question: 'Are your prints subject-specific?',
    answer:
      'Yes. Vintage-inspired, retro prints for Math, Science, English, Art, History, Geography, Chemistry, Astronomy, Drama, Computer Science and Elementary classroom themes.',
  },
  {
    id: 'q5',
    question: 'What is the premium dress collection?',
    answer:
      'Our premium dress collection includes palazzo co-ord sets, chiffon asymmetric tops, wide-leg palazzo trousers, and evening two-piece sets.',
  },
  {
    id: 'q6',
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged within 30 days of delivery. See our Refund Policy for full return and cancellation terms.',
  },
];
