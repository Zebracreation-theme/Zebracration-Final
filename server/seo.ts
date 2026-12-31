import { escapeHtml, escapeXml, sanitizeOriginParts } from './security.ts';
import { hydrateCategory, hydrateProduct } from './pricing.ts';
import {
  computeRealProductSales,
  getProductsForCollection,
  isCollectionActiveNow,
  isCollectionIndexable,
  isCustomerFacingProduct,
} from './taxonomy.ts';
import type { LocalStoreState } from './types.ts';

const HOME_SEO_TITLE = 'Women’s Fashion, Dresses, Skirts & Educator Styles | Zebra Creation';
const HOME_SEO_DESCRIPTION =
  'Shop print-on-demand women’s dresses, tops, leggings, skater skirts, curated aesthetics & US Back to School teacher clothing. Sizes XS–2XL, USD pricing, USA shipping.';

const HOME_FAQ_SCHEMA = [
  {
    question: 'What sizes do your dresses, tops, leggings, and skirts come in?',
    answer:
      'Our skater dresses, t-shirt dresses, skater skirts, leggings, flare leggings, sweatshirts, long-sleeves, and ribbed tanks are offered primarily in XS–2XL. Check each product page size chart for exact garment measurements.',
  },
  {
    question: 'How are the prints applied?',
    answer:
      'Skater dresses, skater skirts, leggings, and flare leggings use vibrant edge-to-edge all-over sublimation printing. T-shirt dresses, crewneck sweatshirts, long-sleeve shirts, and tank tops feature crisp graphic and line-art prints.',
  },
  {
    question: 'Do you ship across the United States?',
    answer:
      'Yes — Zebra Creation ships across the United States in USD ($). Shipping rates and free US shipping thresholds are calculated automatically at checkout.',
  },
  {
    question: 'How do I care for printed dresses, skirts, and leggings?',
    answer:
      'Turn garments inside out and machine wash cold on a gentle cycle. Tumble dry low or hang dry to keep colors vibrant wash after wash.',
  },
  {
    question: 'Are items made to order?',
    answer:
      'Yes — each piece is printed and finished after you place your order to reduce overproduction waste while keeping colors bright and crisp.',
  },
  {
    question: 'What is the return policy?',
    answer:
      'Unused items in original condition may be returned or exchanged. See our Refund Policy for full return, exchange, and cancellation terms.',
  },
];

const BTS_FAQS = [
  {
    question: 'Which styles are included in the Back to School teacher edit?',
    answer:
      'Our educator collection features comfortable T-Shirt Dresses, Skater Dresses, Crewneck Sweatshirts, Long-Sleeve Shirts, Skater Skirts, and everyday Leggings designed for movement in the classroom.',
  },
  {
    question: 'Can I shop by grade level or teaching subject?',
    answer:
      'Yes — use the Shop by Teacher Role selector on this page to browse pieces suited for Preschool, Kindergarten, Elementary, Middle School, High School, Art, English, History, STEM, Librarians, and K-12 staff.',
  },
  {
    question: 'What sizes are available?',
    answer:
      'Most styles are available in XS–2XL with relaxed, classroom-friendly fits. Check the size chart on any product page for exact garment measurements.',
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
  const now = new Date();
  const activeRegion = state.store_settings.active_season_region || 'US';

  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = state.products.filter((p) =>
    isCustomerFacingProduct(p, publishedCategoryIds),
  );
  const today = now.toISOString().slice(0, 10);

  const entries: Array<{ loc: string; lastmod: string; priority: string; changefreq: string }> = [
    { loc: `${baseUrl}/`, lastmod: today, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/collections/all`, lastmod: today, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/collections/styles`, lastmod: today, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/collections/back-to-school`, lastmod: today, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/size-guide`, lastmod: today, priority: '0.6', changefreq: 'monthly' },
    { loc: `${baseUrl}/contact`, lastmod: today, priority: '0.5', changefreq: 'monthly' },
    { loc: `${baseUrl}/policies/shipping-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/refund-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
    { loc: `${baseUrl}/policies/privacy-policy`, lastmod: today, priority: '0.4', changefreq: 'yearly' },
  ];

  const seenSlugs = new Set(['all', 'styles', 'back-to-school']);

  for (const cat of publishedCategories) {
    if (seenSlugs.has(cat.slug)) continue;
    const matchedCount = getProductsForCollection(cat, publishedProducts, state.categories).length;
    if (!isCollectionIndexable(cat, matchedCount, now, activeRegion)) continue;
    seenSlugs.add(cat.slug);
    entries.push({
      loc: `${baseUrl}/collections/${encodeURIComponent(cat.slug)}`,
      lastmod: (cat.updated_at || today).slice(0, 10),
      priority: cat.kind === 'department' ? '0.9' : '0.8',
      changefreq: cat.kind === 'campaign' ? 'weekly' : 'weekly',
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
  const now = new Date();
  const activeRegion = state.store_settings.active_season_region || 'US';

  const publishedCategories = state.categories.filter((c) => c.status === 'published');
  const publishedCategoryIds = new Set(publishedCategories.map((c) => c.id));
  const publishedProducts = state.products.filter((p) =>
    isCustomerFacingProduct(p, publishedCategoryIds),
  );
  const { salesByProductId } = computeRealProductSales(state.orders, state.order_items);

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
  } else if (pathname === '/size-guide' || pathname === '/size-guide/') {
    title = 'Size & Fit Guide — US Standard Sizing (XS–2XL) | Zebra Creation';
    description =
      'Complete US women’s apparel sizing charts for dresses, tops, leggings, skater skirts, and occasionwear in inches and centimeters, with UK/EU equivalents.';
    canonical = `${baseUrl}/size-guide`;
    initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
      <h1>Size &amp; Fit Guide</h1>
      <p>${escapeHtml(description)}</p>
    </main>`;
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
        salesByProductId,
      );
      const primaryCat = publishedCategories.find((c) => c.id === dbProduct.category_id);
      const parentCat =
        primaryCat?.parent_id
          ? publishedCategories.find((c) => c.id === primaryCat.parent_id)
          : dbProduct.department
            ? publishedCategories.find(
                (c) => c.kind === 'department' && c.slug === dbProduct.department,
              )
            : undefined;

      title = hydrated.seoTitle;
      description = hydrated.metaDescription;
      canonical = `${baseUrl}/products/${encodeURIComponent(hydrated.handle)}`;
      ogImage = hydrated.image.startsWith('http') ? hydrated.image : `${baseUrl}${hydrated.image}`;

      const availability =
        hydrated.totalStock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock';

      const activeVariants = hydrated.variants.filter((v) => v.isActive);
      const productReviews = (state.product_reviews ?? []).filter(
        (r) => r.product_id === hydrated.id,
      );
      const avgRating =
        productReviews.length > 0
          ? Math.round(
              (productReviews.reduce((acc, r) => acc + r.rating, 0) / productReviews.length) * 10,
            ) / 10
          : null;

      if (activeVariants.length > 1) {
        const groupSchema: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'ProductGroup',
          productGroupID: hydrated.sku,
          name: hydrated.title,
          description: hydrated.description,
          url: canonical,
          brand: { '@type': 'Brand', name: 'Zebra Creation' },
          category: primaryCat?.name ?? hydrated.department ?? hydrated.subject,
          variesBy: ['https://schema.org/size', 'https://schema.org/color'],
          image: hydrated.images.map((i) =>
            i.url.startsWith('http') ? i.url : `${baseUrl}${i.url}`,
          ),
          hasVariant: activeVariants.map((v) => ({
            '@type': 'Product',
            name: `${hydrated.title} — ${v.color} / ${v.size}`,
            sku: v.sku,
            color: v.color,
            size: v.size,
            image: ogImage,
            offers: {
              '@type': 'Offer',
              url: canonical,
              priceCurrency: 'USD',
              price: (v.salePrice ?? v.regularPrice).toFixed(2),
              availability:
                v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              itemCondition: 'https://schema.org/NewCondition',
              shippingDetails: {
                '@type': 'OfferShippingDetails',
                shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'US' },
              },
            },
          })),
        };
        if (avgRating !== null && productReviews.length > 0) {
          groupSchema.aggregateRating = {
            '@type': 'AggregateRating',
            ratingValue: avgRating,
            reviewCount: productReviews.length,
          };
        }
        jsonLdBlocks.push(groupSchema);
      } else {
        const productSchema: Record<string, unknown> = {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: hydrated.title,
          sku: hydrated.sku,
          image: hydrated.images.map((i) =>
            i.url.startsWith('http') ? i.url : `${baseUrl}${i.url}`,
          ),
          description: hydrated.description,
          brand: { '@type': 'Brand', name: 'Zebra Creation' },
          category: primaryCat?.name ?? hydrated.department ?? hydrated.subject,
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
        };
        if (avgRating !== null && productReviews.length > 0) {
          productSchema.aggregateRating = {
            '@type': 'AggregateRating',
            ratingValue: avgRating,
            reviewCount: productReviews.length,
          };
        }
        jsonLdBlocks.push(productSchema);
      }

      const breadcrumbItems: Array<{ '@type': string; position: number; name: string; item: string }> = [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      ];
      if (parentCat && parentCat.id !== primaryCat?.id) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: breadcrumbItems.length + 1,
          name: parentCat.name,
          item: `${baseUrl}/collections/${encodeURIComponent(parentCat.slug)}`,
        });
      }
      if (primaryCat) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: breadcrumbItems.length + 1,
          name: primaryCat.name,
          item: `${baseUrl}/collections/${encodeURIComponent(primaryCat.slug)}`,
        });
      }
      breadcrumbItems.push({
        '@type': 'ListItem',
        position: breadcrumbItems.length + 1,
        name: hydrated.title,
        item: canonical,
      });

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems,
      });

      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        <h1>${escapeHtml(hydrated.title)}</h1>
        <p>${escapeHtml(hydrated.description)}</p>
        <p>Price: $${hydrated.price.toFixed(2)} USD — ${hydrated.totalStock > 0 ? 'In stock & made to order' : 'Out of stock'}</p>
        <img src="${escapeHtml(hydrated.image)}" alt="${escapeHtml(hydrated.imageAlt)}" />
      </main>`;
    } else {
      robots = 'noindex, follow';
      title = 'Product Not Found | Zebra Creation';
    }
  } else if (collectionMatch) {
    const slug = decodeURIComponent(collectionMatch[1]);
    if (slug === 'all') {
      title = 'All Women’s Fashion & Teacher Styles | Zebra Creation';
      description =
        'Browse all verified dresses, tops, leggings, skater skirts, seasonal collections, and Back to School teacher clothing in sizes XS–2XL.';
      canonical = `${baseUrl}/collections/all`;
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'All Styles',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'All Styles', item: canonical },
        ],
      });
    } else if (slug === 'styles') {
      title = 'Shop by Style — Curated Aesthetics & Seasonal Edits | Zebra Creation';
      description =
        'Explore cross-department fashion aesthetics including Dark Academia, Cottagecore, Coquette, Celestial, Gothic, Boho, Preppy, Vintage & Retro, Y2K, and dynamic seasonal edits.';
      canonical = `${baseUrl}/collections/styles`;
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Shop by Style',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'Shop by Style', item: canonical },
        ],
      });
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        <h1>Shop by Style</h1>
        <p>${escapeHtml(description)}</p>
      </main>`;
    } else if (slug === 'back-to-school') {
      title = 'Back to School Teacher Clothing & Classroom Outfits | Zebra Creation';
      description =
        'Shop comfortable, classroom-appropriate clothing for American teachers, librarians, and K-12 staff. Browse by role, garment silhouette, and Back to School design collections.';
      canonical = `${baseUrl}/collections/back-to-school`;
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Back to School Teacher Edit',
        description,
        url: canonical,
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'Back to School', item: canonical },
        ],
      });
      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: BTS_FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      });
      initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
        <h1>Back to School — Teacher Clothing &amp; Classroom Edit</h1>
        <p>${escapeHtml(description)}</p>
      </main>`;
    } else {
      const dbCat = state.categories.find((c) => c.slug === slug);
      if (dbCat) {
        const hydrated = hydrateCategory(
          dbCat,
          publishedProducts,
          state.categories,
          now,
          activeRegion,
        );
        title = hydrated.seoTitle;
        description = hydrated.metaDescription;
        canonical = `${baseUrl}/collections/${encodeURIComponent(hydrated.slug)}`;
        if (hydrated.imageUrl) {
          ogImage = hydrated.imageUrl.startsWith('http')
            ? hydrated.imageUrl
            : `${baseUrl}${hydrated.imageUrl}`;
        }

        // Strict indexability rule: prevent indexing empty, thin, draft, or inactive collections
        const activeNow = isCollectionActiveNow(dbCat, now, activeRegion);
        if (!hydrated.effectiveIndexable || !activeNow) {
          robots = 'noindex, follow';
        }

        const breadcrumbs: Array<{ '@type': string; position: number; name: string; item: string }> = [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
        ];
        if (dbCat.parent_id) {
          const parent = state.categories.find((c) => c.id === dbCat.parent_id);
          if (parent) {
            breadcrumbs.push({
              '@type': 'ListItem',
              position: breadcrumbs.length + 1,
              name: parent.name,
              item: `${baseUrl}/collections/${encodeURIComponent(parent.slug)}`,
            });
          }
        } else if (dbCat.kind === 'style' || dbCat.kind === 'season' || dbCat.kind === 'campaign') {
          breadcrumbs.push({
            '@type': 'ListItem',
            position: breadcrumbs.length + 1,
            name: 'Shop by Style',
            item: `${baseUrl}/collections/styles`,
          });
        }
        breadcrumbs.push({
          '@type': 'ListItem',
          position: breadcrumbs.length + 1,
          name: hydrated.name,
          item: canonical,
        });

        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: hydrated.h1Heading || hydrated.name,
          description: hydrated.description,
          url: canonical,
        });
        jsonLdBlocks.push({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbs,
        });
        if (hydrated.faqs && hydrated.faqs.length > 0) {
          jsonLdBlocks.push({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: hydrated.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer },
            })),
          });
        }

        initialContentHtml = `<main class="zc-container" style="padding:48px 28px">
          <h1>${escapeHtml(hydrated.h1Heading || hydrated.name)}</h1>
          <p>${escapeHtml(hydrated.description)}</p>
        </main>`;
      } else {
        robots = 'noindex, follow';
        title = 'Collection Not Found | Zebra Creation';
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
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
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
