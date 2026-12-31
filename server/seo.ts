import { escapeHtml, escapeXml } from './security.ts';
import { hydrateCategory, hydrateProduct } from './pricing.ts';
import type { LocalStoreState } from './types.ts';

function resolveBaseUrl(reqHost: string | undefined, proto: string | undefined): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const scheme = proto === 'https' ? 'https' : 'http';
  const host = reqHost || 'localhost:3000';
  return `${scheme}://${host}`;
}

export function buildRobotsTxt(reqHost?: string, proto?: string): string {
  const baseUrl = resolveBaseUrl(reqHost, proto);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /checkout',
    'Disallow: /api/',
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
    { loc: `${baseUrl}/contact`, lastmod: today, priority: '0.4', changefreq: 'monthly' },
    { loc: `${baseUrl}/policies/shipping-policy`, lastmod: today, priority: '0.3', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/refund-policy`, lastmod: today, priority: '0.3', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/privacy-policy`, lastmod: today, priority: '0.3', changefreq: 'yearly' },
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

  let title = 'Zebra Creation — Teacher Dresses & Subject-Inspired Prints USA';
  let description =
    'Shop expressive teacher-inspired dresses, subject-led prints, and occasionwear crafted for educators across the United States. USD checkout & fast US shipping.';
  let canonical = `${baseUrl}${pathname === '/' ? '/' : pathname}`;
  let ogImage = `${baseUrl}/media/hero_banner_1798357958610.jpg`;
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

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: hydrated.title,
        sku: hydrated.sku,
        image: hydrated.images.map((i) => (i.url.startsWith('http') ? i.url : `${baseUrl}${i.url}`)),
        description: hydrated.description,
        brand: { '@type': 'Brand', name: 'Zebra Creation' },
        category: cat?.name ?? hydrated.subject,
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
      });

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
      title = 'All Styles | Teacher Dresses & Occasionwear | Zebra Creation USA';
      description = 'Browse the complete Zebra Creation US collection of subject-inspired teacher dresses, skirts, and occasionwear.';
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
      '@type': 'OnlineStore',
      name: state.store_settings.store_name || 'Zebra Creation',
      url: baseUrl,
      currenciesAccepted: 'USD',
      paymentAccepted: 'PayPal, Credit Card (Stripe), Payoneer',
      areaServed: { '@type': 'Country', name: 'United States' },
      description,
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
