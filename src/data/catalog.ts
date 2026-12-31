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
    text: 'Expressive dresses with subject-inspired prints.',
    linkLabel: 'Explore styles',
    handle: 'skater-dresses-zebra-creation',
    icon: 'dress',
    image: occasionLilacImg,
    imageAlt: 'Teacher skater dress silhouette in soft lilac botanical print',
  },
  {
    index: '02',
    title: 'Teacher Skirts',
    text: 'Explore printed styles for your everyday wardrobe.',
    linkLabel: 'Explore styles',
    handle: 'skirts',
    icon: 'skirt',
    image: artSkirtImg,
    imageAlt: 'Printed midi teacher skirt styled for classroom days',
  },
  {
    index: '03',
    title: 'Leggings',
    text: 'Discover casual pieces with a point of view.',
    linkLabel: 'Explore styles',
    handle: 'leggings',
    icon: 'layers',
    image: occasionPalazzoImg,
    imageAlt: 'Comfortable tailored everyday bottoms and co-ord styles',
  },
  {
    index: '04',
    title: 'Sweatshirts',
    text: 'Explore relaxed styles inspired by classroom interests.',
    linkLabel: 'Explore styles',
    handle: 'sweatshirts-zebra-creation',
    icon: 'sparkle',
    image: occasionCreamImg,
    imageAlt: 'Relaxed studio crewneck and elevated casual wear',
  },
  {
    index: '05',
    title: 'All Styles',
    text: 'Browse the complete Zebra Creation collection.',
    linkLabel: 'Explore styles',
    handle: 'all',
    icon: 'grid',
    image: occasionBlushImg,
    imageAlt: 'Complete Zebra Creation apparel and dress collection',
  },
];

export const SUBJECT_CATEGORIES = [
  {
    badge: 'Math',
    title: 'Math Teacher',
    text: 'Designs inspired by numbers, geometry & clean patterns.',
    linkLabel: 'Shop Math',
    handle: 'math-teacher-clothing',
    icon: 'compass',
    image: mathDressImg,
    imageAlt: 'Math Teacher geometric print dress',
  },
  {
    badge: 'Science',
    title: 'Science Teacher',
    text: 'Botanical and laboratory prints built for curious minds.',
    linkLabel: 'Shop Science',
    handle: 'science-teacher-clothing',
    icon: 'flask',
    image: scienceDressImg,
    imageAlt: 'Botanical Science Skater Dress',
  },
  {
    badge: 'English',
    title: 'English Teacher',
    text: 'Tailored silhouettes shaped by books & literature.',
    linkLabel: 'Shop English',
    handle: 'english-teacher-clothing',
    icon: 'book',
    image: englishDressImg,
    imageAlt: 'English literature print midi dress',
  },
  {
    badge: 'Art',
    title: 'Art Teacher',
    text: 'Painterly motifs and expressive studio colorways.',
    linkLabel: 'Shop Art',
    handle: 'art-teacher-clothing',
    icon: 'palette',
    image: artSkirtImg,
    imageAlt: 'Art Teacher painterly print skirt',
  },
  {
    badge: 'History',
    title: 'History Teacher',
    text: 'Heritage prints inspired by maps & archival stories.',
    linkLabel: 'Shop History',
    handle: 'history-teacher-clothing',
    icon: 'globe',
    image: historyDressImg,
    imageAlt: 'History Teacher archival print dress',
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
