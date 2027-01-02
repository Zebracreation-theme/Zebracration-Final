import heroBannerImg from '../assets/images/hero_banner_1798357958610.webp';
import editorialSchoolDayImg from '../assets/images/editorial_school_day_1798357959373.webp';
import editorialWhyUsImg from '../assets/images/editorial_why_us_1798357959735.webp';
import scienceDressImg from '../assets/images/product_science_dress_1798357960404.webp';
import mathDressImg from '../assets/images/product_math_dress_1798357960416.webp';
import englishDressImg from '../assets/images/product_english_dress_1798357974617.webp';
import artSkirtImg from '../assets/images/product_art_skirt_1798357974838.webp';
import historyDressImg from '../assets/images/product_history_dress_1798357989170.webp';
import occasionBlushImg from '../assets/images/product_occasion_blush_1798357974439.webp';
import occasionLilacImg from '../assets/images/product_occasion_lilac_1798357974356.webp';
import occasionCreamImg from '../assets/images/product_occasion_cream_1798357990132.webp';
import occasionPlumImg from '../assets/images/product_occasion_plum_1798358010587.webp';
import occasionPalazzoImg from '../assets/images/product_occasion_palazzo_1798357961334.webp';

export const EDITORIAL_MEDIA = {
  heroBanner: heroBannerImg,
  schoolDay: editorialSchoolDayImg,
  whyUs: editorialWhyUsImg,
  occasionBlush: occasionBlushImg,
  occasionLilac: occasionLilacImg,
  occasionCream: occasionCreamImg,
  occasionPlum: occasionPlumImg,
  occasionPalazzo: occasionPalazzoImg,
};

export const LEGACY_CLIENT_REDIRECTS: Record<string, string> = {
  'skater-dresses-zebra-creation': 'skater-dresses',
  'teacher-t-shirt-dresses-zebra-creation': 't-shirt-dresses',
  skirts: 'skater-skirts',
  'sweatshirts-zebra-creation': 'crewneck-sweatshirts',
  'tops-tees-zebra-creation': 'tops',
  'best-selling': 'all',
  autumn: 'fall',
  'teacher-clothing': 'back-to-school',
  'shop-by-style': 'styles',
};

/**
 * Primary Department & Discovery Cards on Homepage
 * Editorial couture-arch portrait cards with unobstructed garment visibility and high-contrast ivory copy panels
 */
export const ZEBRA_EDIT_CATEGORIES = [
  {
    kicker: 'Silhouettes',
    title: 'Dresses',
    text: 'All-over print skater dresses & relaxed t-shirt dresses in expressive palettes.',
    linkLabel: 'Explore style',
    handle: 'dresses',
    icon: 'dress',
    image: occasionLilacImg,
    imageAlt: 'Women’s skater dresses and t-shirt dresses at Zebra Creation',
  },
  {
    kicker: 'Everyday Layers',
    title: 'Tops',
    text: 'Crewneck sweatshirts, Comfort Colors long-sleeves & everyday ribbed tank tops.',
    linkLabel: 'Explore style',
    handle: 'tops',
    icon: 'shirt',
    image: occasionCreamImg,
    imageAlt: 'Women’s crewneck sweatshirts, long-sleeve shirts, and tank tops',
  },
  {
    kicker: '4-Way Stretch',
    title: 'Leggings',
    text: 'High-waisted 4-way stretch AOP leggings & recycled flare silhouettes.',
    linkLabel: 'Explore style',
    handle: 'leggings',
    icon: 'layers',
    image: occasionBlushImg,
    imageAlt: 'All-over print and recycled flare leggings for everyday wear and athleisure',
  },
  {
    kicker: 'Skater Skirts',
    title: 'Bottoms',
    text: 'High-waisted AOP skater skirts in Dark Academia, Cottagecore, Coquette & Campus plaid.',
    linkLabel: 'Explore style',
    handle: 'bottoms',
    icon: 'skirt',
    image: artSkirtImg,
    imageAlt: 'High-waisted print-on-demand skater skirts in trending aesthetics',
  },
  {
    kicker: 'Curated Edits',
    title: 'Shop by Style',
    text: 'Cross-department edits across Dark Academia, Cottagecore, Celestial, Gothic & Coquette.',
    linkLabel: 'Explore style',
    handle: 'styles',
    icon: 'sparkle',
    image: occasionPlumImg,
    imageAlt: 'Curated women’s fashion aesthetics across dresses, tops, leggings, and skirts',
  },
];

export const SUBJECT_CATEGORIES = [
  {
    badge: 'Math',
    title: 'Math Teacher',
    text: 'Retro 70s geometric prints, algebra equations & campus tartan styles.',
    linkLabel: 'Shop Math',
    handle: 'math-teacher-clothing',
    icon: 'compass',
    image: mathDressImg,
    imageAlt: 'Math Teacher retro geometric print dress',
  },
  {
    badge: 'Science',
    title: 'Science Teacher',
    text: 'Botanical herbarium skater dresses, chemistry atoms & celestial moon flare leggings.',
    linkLabel: 'Shop Science',
    handle: 'science-teacher-clothing',
    icon: 'flask',
    image: scienceDressImg,
    imageAlt: 'Science Teacher botanical herbarium AOP skater dress',
  },
  {
    badge: 'English',
    title: 'English Teacher',
    text: 'Dark Academia antique books, bookish crewnecks & Comfort Colors long-sleeves.',
    linkLabel: 'Shop English',
    handle: 'english-teacher-clothing',
    icon: 'book',
    image: englishDressImg,
    imageAlt: 'English Teacher Dark Academia literary skater dress',
  },
  {
    badge: 'Art',
    title: 'Art Teacher',
    text: 'Cottagecore wildflower skater skirts, boho mandala leggings & coquette tanks.',
    linkLabel: 'Shop Art',
    handle: 'art-teacher-clothing',
    icon: 'palette',
    image: artSkirtImg,
    imageAlt: 'Art Teacher cottagecore wildflower AOP skater skirt',
  },
  {
    badge: 'History',
    title: 'History Teacher',
    text: 'Vintage cartography skater dresses, Victorian archives & collegiate plaid.',
    linkLabel: 'Shop History',
    handle: 'history-teacher-clothing',
    icon: 'globe',
    image: historyDressImg,
    imageAlt: 'History Teacher vintage world map AOP skater dress',
  },
];

export const BTS_CLOTHING_CATEGORIES = [
  { key: 'teacher-dresses', label: 'Teacher Dresses', description: 'Skater & T-Shirt dresses made for movement and classroom comfort.', image: scienceDressImg },
  { key: 'teacher-tops', label: 'Teacher Tops', description: 'Breathable long-sleeve shirts, relaxed tees & layering tanks.', image: occasionCreamImg },
  { key: 'teacher-sweatshirts', label: 'Teacher Sweatshirts', description: 'Cozy bookish & fall classroom crewneck sweatshirts.', image: occasionPalazzoImg },
  { key: 'teacher-skirts', label: 'Teacher Skirts', description: 'High-waisted AOP skater skirts in campus plaid & botanicals.', image: artSkirtImg },
  { key: 'teacher-leggings', label: 'Teacher Leggings', description: '4-way stretch & flare leggings for art, preschool, and active days.', image: occasionBlushImg },
];

export const BTS_TEACHER_ROLES = [
  { key: 'preschool', label: 'Preschool Teachers', keywords: ['preschool', 'early childhood', 'kindergarten', 'toddler', 'art', 'wildflower', 'groovy'] },
  { key: 'kindergarten', label: 'Kindergarten Teachers', keywords: ['kindergarten', 'elementary', 'apple', 'pastel', 'pencil', 'groovy'] },
  { key: 'elementary', label: 'Elementary School Teachers', keywords: ['elementary', 'math', 'reading', 'apple', 'groovy', 'pastel', 'bookish'] },
  { key: 'middle-school', label: 'Middle School Teachers', keywords: ['middle school', 'middle', 'history', 'science', 'english', 'math'] },
  { key: 'high-school', label: 'High School Teachers', keywords: ['high school', 'high', 'campus', 'plaid', 'dark academia', 'literature', 'history'] },
  { key: 'art', label: 'Art Teachers', keywords: ['art', 'boho', 'botanical', 'cottagecore', 'wildflower', 'mandala'] },
  { key: 'english', label: 'English & Literature Teachers', keywords: ['english', 'literature', 'bookish', 'library', 'dark academia', 'vintage'] },
  { key: 'history', label: 'History Teachers', keywords: ['history', 'cartography', 'vintage', 'victorian', 'library', 'map', 'plaid'] },
  { key: 'stem', label: 'STEM & Science Teachers', keywords: ['stem', 'science', 'math', 'celestial', 'astronomy', 'botanical', 'herbarium', 'equation'] },
  { key: 'librarian', label: 'Librarians & Reading Specialists', keywords: ['librarian', 'reading', 'bookish', 'library', 'dark academia', 'literary'] },
  { key: 'k12-staff', label: 'K-12 School Staff', keywords: ['k-12', 'staff', 'school', 'educator', 'teacher', 'campus', 'classroom'] },
];

export const BTS_DESIGN_COLLECTIONS = [
  { key: 'dark-academia-classroom', label: 'Dark Academia Classroom', keywords: ['dark academia', 'library', 'antique', 'plaid', 'literary'] },
  { key: 'vintage-teacher', label: 'Vintage Teacher', keywords: ['vintage', 'cartography', 'victorian', 'map', 'archive'] },
  { key: 'retro-groovy-teacher', label: 'Retro Groovy Teacher', keywords: ['retro', 'groovy', '70s', 'geometric', 'apple'] },
  { key: 'cottagecore-teacher', label: 'Cottagecore Teacher', keywords: ['cottagecore', 'wildflower', 'botanical', 'floral'] },
  { key: 'bookish-teacher', label: 'Bookish Teacher', keywords: ['bookish', 'books', 'reading', 'library', 'english', 'literary'] },
  { key: 'botanical-classroom', label: 'Botanical Classroom', keywords: ['botanical', 'herbarium', 'wildflower', 'flora', 'science'] },
  { key: 'celestial-science-teacher', label: 'Celestial Science Teacher', keywords: ['celestial', 'astronomy', 'moon', 'star', 'galaxy', 'constellation'] },
  { key: 'minimalist-teacher', label: 'Minimalist Teacher', keywords: ['minimalist', 'comfort', 'neutral', 'ribbed', 'pastel'] },
  { key: 'apple-and-pencil-illustrations', label: 'Apple & Pencil Illustrations', keywords: ['apple', 'pencil', 'tie-dye', 'groovy', 'classroom'] },
];

export const FAQ_ITEMS = [
  {
    id: 'q1',
    question: 'What sizes do your dresses, tops, leggings, and skirts come in?',
    answer:
      'Our skater dresses, t-shirt dresses, skater skirts, leggings, flare leggings, sweatshirts, long-sleeves, and ribbed tanks are offered primarily in XS–2XL. Check each product page size chart for exact garment measurements.',
  },
  {
    id: 'q2',
    question: 'How are the prints applied?',
    answer:
      'Skater dresses, skater skirts, leggings, and flare leggings use vibrant edge-to-edge all-over sublimation printing. T-shirt dresses, crewneck sweatshirts, long-sleeve shirts, and tank tops feature crisp graphic and line-art prints.',
  },
  {
    id: 'q3',
    question: 'Do you ship across the United States?',
    answer:
      'Yes — Zebra Creation ships across the United States in USD ($). Shipping rates and free US shipping thresholds are calculated automatically at checkout.',
  },
  {
    id: 'q4',
    question: 'How do I care for printed dresses, skirts, and leggings?',
    answer:
      'Turn garments inside out and machine wash cold on a gentle cycle. Tumble dry low or hang dry to keep colors vibrant wash after wash.',
  },
  {
    id: 'q5',
    question: 'Are items made to order?',
    answer:
      'Yes — each piece is printed and finished after you place your order to reduce overproduction waste while keeping colors bright and crisp.',
  },
  {
    id: 'q6',
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged. See our Refund Policy for full return, exchange, and cancellation terms.',
  },
];
