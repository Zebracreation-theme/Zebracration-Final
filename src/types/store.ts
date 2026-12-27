export interface Product {
  id: string;
  handle: string;
  title: string;
  category: 'dresses' | 'skirts' | 'leggings' | 'sweatshirts' | 'occasion';
  collections: string[];
  subject: string;
  price: number;
  compareAtPrice?: number;
  badge?: string;
  image: string;
  sizes: string[];
  description: string;
  fabric: string;
  fit: string;
}

export interface CartItem {
  productId: string;
  size: string;
  quantity: number;
}

export interface CollectionMeta {
  handle: string;
  title: string;
  eyebrow: string;
  description: string;
}

export type AppView =
  | { name: 'home' }
  | { name: 'collection'; handle: string }
  | { name: 'product'; handle: string }
  | { name: 'contact' }
  | { name: 'policy'; handle: 'shipping-policy' | 'refund-policy' | 'privacy-policy' };
