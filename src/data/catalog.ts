import heroBannerImg from '../assets/images/hero_banner_1798357958610.webp';
import editorialSchoolDayImg from '../assets/images/editorial_school_day_1798357959373.jpg';
import editorialWhyUsImg from '../assets/images/editorial_why_us_1798357959735.jpg';
import scienceDressImg from '../assets/images/product_science_dress_1798357960404.jpg';
import mathDressImg from '../assets/images/product_math_dress_1798357960416.jpg';
import englishDressImg from '../assets/images/product_english_dress_1798357974617.jpg';
import artSkirtImg from '../assets/images/product_art_skirt_1798357974838.jpg';
import historyDressImg from '../assets/images/product_history_dress_1798357989170.jpg';
import occasionBlushImg from '../assets/images/product_occasion_blush_1798357974439.jpg';
import occasionLilacImg from '../assets/images/product_occasion_lilac_1798357974356.jpg';
import occasionPalazzoImg from '../assets/images/product_occasion_palazzo_1798357961334.jpg';
import occasionCreamImg from '../assets/images/product_occasion_cream_1798357990132.jpg';

export const EDITORIAL_MEDIA = {
  heroBanner: heroBannerImg,
  schoolDay: editorialSchoolDayImg,
  whyUs: editorialWhyUsImg,
};

export const ZEBRA_EDIT_CATEGORIES = [
  {
    index: '01',
    title: 'Teacher Dresses',
    text: 'Subject-themed skater dresses for math, science, chemistry, English, art & history.',
    linkLabel: 'Explore styles',
    handle: 'skater-dresses-zebra-creation',
    icon: 'dress',
    image: occasionLilacImg,
    imageAlt: 'Subject-themed teacher skater dress silhouette in soft lilac botanical print',
  },
  {
    index: '02',
    title: 'Teacher Skirts',
    text: 'High-waisted floral, vintage map, dark academia & literary skater skirts in XS–2XL.',
    linkLabel: 'Explore styles',
    handle: 'skirts',
    icon: 'skirt',
    image: artSkirtImg,
    imageAlt: 'Subject-themed high-waisted teacher skater skirt for classroom wear',
  },
  {
    index: '03',
    title: 'Leggings',
    text: 'Printed 4-way stretch high-waisted classroom leggings for active teaching days.',
    linkLabel: 'Explore styles',
    handle: 'leggings',
    icon: 'layers',
    image: occasionPalazzoImg,
    imageAlt: 'Printed high-waisted classroom leggings and co-ord styles',
  },
  {
    index: '04',
    title: 'Sweatshirts',
    text: 'Cozy back to school cotton-poly crewnecks with subject & literary classroom prints.',
    linkLabel: 'Explore styles',
    handle: 'sweatshirts-zebra-creation',
    icon: 'sparkle',
    image: occasionCreamImg,
    imageAlt: 'Back to school teacher sweatshirt crewneck and casual classroom wear',
  },
  {
    index: '05',
    title: 'All Styles',
    text: 'Shop complete teacher dresses, skirts, leggings & celestial eveningwear.',
    linkLabel: 'Explore styles',
    handle: 'all',
    icon: 'grid',
    image: occasionBlushImg,
    imageAlt: 'Complete Zebra Creation teacher apparel and evening dress collection',
  },
];

export const SUBJECT_CATEGORIES = [
  {
    badge: 'Math',
    title: 'Math Teacher',
    text: 'Algebra, geometry, and equation all-over prints crafted for Math teachers.',
    linkLabel: 'Shop Math',
    handle: 'math-teacher-clothing',
    icon: 'compass',
    image: mathDressImg,
    imageAlt: 'Math Teacher geometric equation print classroom dress',
  },
  {
    badge: 'Science',
    title: 'Science Teacher',
    text: 'Chemistry atoms, botanical herbarium & astronomy constellation prints.',
    linkLabel: 'Shop Science',
    handle: 'science-teacher-clothing',
    icon: 'flask',
    image: scienceDressImg,
    imageAlt: 'Science Teacher botanical specimen and chemistry print skater dress',
  },
  {
    badge: 'English',
    title: 'English Teacher',
    text: 'Bookish, vintage manuscript & literary archive silhouettes for book lovers.',
    linkLabel: 'Shop English',
    handle: 'english-teacher-clothing',
    icon: 'book',
    image: englishDressImg,
    imageAlt: 'English Teacher vintage literary manuscript print dress',
  },
  {
    badge: 'Art',
    title: 'Art Teacher',
    text: 'Expressive paint stroke, retro 80s & abstract prints for Art & Drama educators.',
    linkLabel: 'Shop Art',
    handle: 'art-teacher-clothing',
    icon: 'palette',
    image: artSkirtImg,
    imageAlt: 'Art Teacher paint stroke printed skater skirt',
  },
  {
    badge: 'History',
    title: 'History Teacher',
    text: 'Vintage world map, compass rose & historical archival classroom themes.',
    linkLabel: 'Shop History',
    handle: 'history-teacher-clothing',
    icon: 'globe',
    image: historyDressImg,
    imageAlt: 'History and Geography Teacher vintage world map print dress',
  },
];

export const FAQ_ITEMS = [
  {
    id: 'q1',
    question: 'What sizes do teacher dresses come in?',
    answer:
      'Teacher apparel at Zebra Creation runs XS–2XL. Premium dress and eveningwear styles may vary — check each individual product size chart.',
  },
  {
    id: 'q2',
    question: 'Do you have science teacher dresses?',
    answer:
      'Yes — science teacher styles include the Botanical Science Skater Dress, Chemistry molecule designs, Astronomy constellations, and Biology prints.',
  },
  {
    id: 'q3',
    question: 'Do you ship teacher clothing across the USA?',
    answer:
      'Yes — we ship across the United States in USD ($). Shipping costs are calculated at checkout. See our Shipping Policy for delivery timelines.',
  },
  {
    id: 'q4',
    question: 'Are your prints subject-specific?',
    answer:
      'Yes. Vintage-inspired, dye-sublimated retro prints for Math, Science, English, Art, History, Geography, Chemistry, Astronomy, Drama, Computer Science, and Elementary classroom themes.',
  },
  {
    id: 'q5',
    question: 'What is the premium dress collection?',
    answer:
      'Our premium dress collection includes palazzo co-ord sets, chiffon asymmetric tops, wide-leg palazzo trousers, and formal evening dresses.',
  },
  {
    id: 'q6',
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged. See our Refund Policy for full return, exchange, and cancellation terms.',
  },
];
