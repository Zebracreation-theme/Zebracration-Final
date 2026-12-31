import { escapeHtml, escapeXml, sanitizeOriginParts } from './security.ts';
import { hydrateCategory, hydrateProduct } from './pricing.ts';
import type { LocalStoreState } from './types.ts';

const HOME_SEO_TITLE = 'Teacher Dresses, Skirts & Leggings | Zebra Creation';
const HOME_SEO_DESCRIPTION =
  'Shop retro-inspired teacher dresses, skater skirts, leggings & sweatshirts for Math, Science, English, Art & History teachers. Plus premium palazzo & evening dresses.';

const HOME_FAQ_SCHEMA = [
  {
    question: 'What sizes do teacher dresses come in?',
    answer:
      'Teacher apparel at Zebra Creation runs XS–2XL. Premium dress styles may vary — check the individual product size chart.',
  },
  {
    question: 'Do you have science teacher dresses?',
    answer:
      'Yes — science teacher styles include the Botanical Science Skater Dress, Chemistry molecule prints, Astronomy constellations, and vintage herbarium silhouettes.',
  },
  {
    question: 'Do you ship teacher clothing across the USA?',
    answer:
      'Yes — we ship across the United States in USD ($). Shipping costs and free US shipping eligibility are calculated at checkout.',
  },
  {
    question: 'Are your prints subject-specific?',
    answer:
      'Yes. Vintage-inspired, retro prints for Math, Science, English, Art, History, Geography, Chemistry, Astronomy, Drama, Computer Science and Elementary classroom themes.',
  },
  {
    question: 'What is the premium dress collection?',
    answer:
      'Our premium dress collection includes wide-leg palazzo co-ord sets, chiffon asymmetric tops, pleated evening sets, and formal gowns.',
  },
  {
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged within our refund policy window for unworn, unwashed items.',
  },
];

function resolveBaseUrl(reqHost: string | undefined, proto: string | undefined): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return sanitizeOriginParts(proto, reqHost, Number(process.env.PORT) || 3000);
}

export function buildRobotsTxt(reqHost?: string, proto?: string): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /products/',
    'Allow: /collections/',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /checkout',
    'Disallow: /order-confirmation',
    'Disallow: /api/',
    'Disallow: /*?*sort_by*',
    'Disallow: /*?*filter*&*filter*',
    'Disallow: /*?*preview_theme_id*',
    '',
    'User-agent: adsbot-google',
    'Allow: /products/',
    'Allow: /collections/',
    'Allow: /contact',
    'Allow: /policies/',
    'Disallow: /admin',
    'Disallow: /checkout',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(state: LocalStoreState, reqHost?: string, proto?: string): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = state.products.filter(
    (p) => p.status === 'published' && (!p.category_id || publishedCategoryIds.has(p.category_id)),
  );
  const today = new Date().toISOString().slice(0, 10);

  const entries: Array<{ loc: string; lastmod: string; priority: string; changefreq: string }> = [
    { loc: `${baseUrl}/`, lastmod: today, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/collections/all`, lastmod: today, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/contact`, lastmod: today, priority: '0.5', changefreq: 'monthly' },
    { loc: `${baseUrl}/policies/shipping-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/refund-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/privacy-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
  ];

  for (const cat of publishedCategories) {
    entries.push({
      loc: `${baseUrl}/collections/${encodeURIComponent(cat.slug)}`,
      lastmod: (cat.updated_at || today).slice(0, 10),
      priority: '0.8',
      changefreq: 'weekly',
    });
  }

  for (const prod of publishedProducts) {
    entries.push({
      loc: `${baseUrl}/products/${encodeURIComponent(prod.slug)}`,
      lastmod: (prod.updated_at || today).slice(0, 10),
      priority: '0.9',
      changefreq: 'daily',
    });
  }

  const urlsXml = entries
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;
}

export function injectSeoIntoHtml(
  template: string,
  pathname: string,
  state: LocalStoreState,
  reqHost?: string,
  proto?: string,
): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = state.products.filter(
    (p) => p.status === 'published' && (!p.category_id || publishedCategoryIds.has(p.category_id)),
  );

  let title = HOME_SEO_TITLE;
  let description = HOME_SEO_DESCRIPTION;
  let canonical = `${baseUrl}${pathname === '/' ? '/' : pathname}`;
  let ogImage = `${baseUrl}/media/hero_banner_1798357958610.webp`;
  let robots = 'index, follow';
  let jsonLdBlocks: Record<string, unknown>[] = [];
  let initialContentHtml = '';

  const productMatch = pathname.match(/^\/products\/([^/]+)\/?$/);
  const collectionMatch = pathname.match(/^\/collections\/([^/]+)\/?$/);

  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/order-confirmation')
  ) {
    robots = 'noindex, nofollow';
    title = 'Zebra Creation — Secure Storefront';
  } else if (productMatch) {
    const slug = decodeURIComponent(productMatch[1]);
    const dbProduct = publishedProducts.find((p) => p.slug === slug);
    if (dbProduct) {
      const hydrated = hydrateProduct(
        dbProduct,
        state.product_images,
        state.product_variants,
        state.inventory,
        state.discount_rules,
        state.categories,
      );
      const cat = publishedCategories.find((c) => c.id === dbProduct.category_id);
      title = hydrated.seoTitle;
      description = hydrated.metaDescription;
      canonical = `${baseUrl}/products/${encodeURIComponent(hydrated.handle)}`;
      ogImage = hydrated.image.startsWith('http') ? hydrated.image : `${baseUrl}${hydrated.image}`;

      const availability =
        hydrated.totalStock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock';

      const productReviews = (state.product_reviews ?? []).filter(
        (r) => r.product_id === hydrated.id,
      );
      const avgRating =
        productReviews.length > 0
          ? Math.round(
              (productReviews.reduce((acc, r) => acc + r.rating, 0) / productReviews.length) * 10,
            ) / 10
          : null;

      const productSchema: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: hydrated.title,
        sku: hydrated.sku,
        image: hydrated.images.map((i) => (i.url.startsWith('http') ? i.url : `${baseUrl}${i.url}`)),
        description: hydrated.description,
        brand: { '@type': 'Brand', name: 'Zebra Creation' },
        category: cat?.name ?? hydrated.subject,
        url: canonical,
        offers: {
          '@type': 'Offer',
          url: canonical,
          priceCurrency: 'USD',
          price: hydrated.price.toFixed(2),
          availability,
          itemCondition: 'https://schema.org/NewCondition',
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
          },
        },
        hasVariant: hydrated.variants
          .filter((v) => v.isActive)
          .map((v) => ({
            '@type': 'Product',
            name: `${hydrated.title} - ${v.color} / ${v.size}`,
            sku: v.sku,
            offers: {
              '@type': 'Offer',
              priceCurrency: 'USD',
              price: (v.salePrice ?? v.regularPrice).toFixed(2),
              availability:
                v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url: canonical,
            },
          })),
      };

      if (avgRating !== null && productReviews.length > 0) {
        productSchema.aggregateRating = {
          '@type': 'AggregateRating',
          ratingValue: avgRating,
          reviewCount: productReviews.length,
        };
      }

      jsonLdBlocks.push(productSchema);

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          ...(cat
            ? [
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: cat.name,
                  item: `${baseUrl}/collections/${encodeURIComponent(cat.slug)}`,
                },
              ]
            : []),
          {
            '@type': 'ListItem',
            position: cat ? 3 : 2,
            name: hydrated.title,
            item: canonical,
          },
        ],
      });

      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        <h1>${escapeHtml(hydrated.title)}</h1>
        <p>${escapeHtml(hydrated.description)}</p>
        <p>Price: $${hydrated.price.toFixed(2)} USD — ${hydrated.totalStock > 0 ? `Only ${hydrated.totalStock} items remaining` : 'Out of stock'}</p>
        <img src="${escapeHtml(hydrated.image)}" alt="${escapeHtml(hydrated.imageAlt)}" />
      </main>`;
    }
  } else if (collectionMatch) {
    const slug = decodeURIComponent(collectionMatch[1]);
    if (slug === 'all') {
      title = 'All Styles | Teacher Dresses, Skirts & Occasionwear | Zebra Creation';
      description =
        'Shop all subject-themed teacher dresses, skirts, leggings, sweatshirts, and premium palazzo & evening dresses at Zebra Creation. Sizes XS–2XL with fast US shipping.';
      canonical = `${baseUrl}/collections/all`;
    } else {
      const dbCat = publishedCategories.find((c) => c.slug === slug);
      if (dbCat) {
        const hydrated = hydrateCategory(dbCat, publishedProducts);
        title = hydrated.seoTitle;
        description = hydrated.metaDescription;
        canonical = `${baseUrl}/collections/${encodeURIComponent(hydrated.slug)}`;
        if (hydrated.imageUrl) {
          ogImage = hydrated.imageUrl.startsWith('http') ? hydrated.imageUrl : `${baseUrl}${hydrated.imageUrl}`;
        }
        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: hydrated.name,
          description: hydrated.description,
          url: canonical,
        });
        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: hydrated.name, item: canonical },
          ],
        });
        initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
          <h1>${escapeHtml(hydrated.name)}</h1>
          <p>${escapeHtml(hydrated.description)}</p>
        </main>`;
      }
    }
  } else {
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      logo: `${baseUrl}/media/hero_banner_1798357958610.webp`,
      sameAs: ['https://zebracreation.store/'],
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/collections/all?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      currenciesAccepted: 'USD',
      paymentAccepted: 'PayPal, Credit Card (Stripe), Payoneer',
      areaServed: { '@type': 'Country', name: 'United States' },
      description,
      sameAs: ['https://zebracreation.store/'],
    });
    jsonLdBlocks.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOME_FAQ_SCHEMA.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  const headInjection = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="${productMatch ? 'product' : 'website'}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:site_name" content="Zebra Creation" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
    ...jsonLdBlocks.map(
      (block) =>
        `<script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`,
    ),
  ].join('\n    ');

  let html = template.replace(/<!--SSR_SEO_HEAD-->[\s\S]*?<!--\/SSR_SEO_HEAD-->/, headInjection);
  if (initialContentHtml) {
    html = html.replace('<!--SSR_SEO_NOSCRIPT-->', initialContentHtml);
  }
  return html;
}
