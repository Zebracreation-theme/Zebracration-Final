import { useMemo } from 'react';
import { Calendar, ChevronRight, Sparkles } from 'lucide-react';
import type { AppView, CategoryRecord, Product } from '../types/store';

interface StyleHubViewProps {
  categories: CategoryRecord[];
  products: Product[];
  currentSeason?: 'spring' | 'summer' | 'fall' | 'winter';
  onNavigate: (view: AppView) => void;
}

export function StyleHubView({
  categories,
  products,
  currentSeason = 'fall',
  onNavigate,
}: StyleHubViewProps) {
  const aesthetics = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'style' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const seasons = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'season' && c.status === 'published')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const campaigns = useMemo(
    () =>
      categories
        .filter((c) => c.kind === 'campaign' && c.status === 'published' && c.isActiveNow !== false)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const getDeptBreakdown = (cat: CategoryRecord): string => {
    const slug = cat.slug.toLowerCase();
    const matched = products.filter(
      (p) =>
        p.collections?.some((c) => c.toLowerCase() === slug) ||
        (p.aestheticTags ?? []).some((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-') === slug),
    );
    const depts = Array.from(new Set(matched.map((p) => p.department).filter(Boolean)));
    if (depts.length === 0) return 'Multi-department aesthetic';
    return depts
      .map((d) => (d ? d.charAt(0).toUpperCase() + d.slice(1) : ''))
      .join(' · ');
  };

  return (
    <main className="zc-hub-page">
      <div className="zc-container">
        <nav className="zc-breadcrumb" aria-label="Breadcrumb">
          <button type="button" onClick={() => onNavigate({ name: 'home' })}>Home</button>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page">Shop by Style</span>
        </nav>

        <header className="zc-hub-header">
          <p className="zc-eyebrow">
            <Sparkles size={13} aria-hidden="true" /> Curated Aesthetics
          </p>
          <h1>Shop by Style &amp; Aesthetic</h1>
          <p>
            Explore dresses, tops, leggings, and skater skirts curated by your favorite moods and
            everyday palettes.
          </p>
        </header>

        <section className="zc-aesthetic-grid" aria-label="Fashion aesthetics">
          {aesthetics.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className="zc-aesthetic-tile"
              onClick={() => onNavigate({ name: 'collection', handle: cat.slug })}
            >
              {cat.imageUrl &&
                ((cat.productCount ?? 0) > 0 || !cat.imageUrl.includes('/media/product_')) && (
                  <img
                    src={cat.imageUrl}
                    alt={cat.imageAlt || cat.name}
                    className="zc-aesthetic-tile__img"
                    loading="lazy"
                  />
                )}
              <div className="zc-aesthetic-tile__body">
                <div className="zc-aesthetic-tile__head">
                  <h2>{cat.name}</h2>
                  <span className="zc-aesthetic-tile__count zc-tabular">
                    {cat.productCount ?? 0} {cat.productCount === 1 ? 'style' : 'styles'}
                  </span>
                </div>
                <p>{cat.description}</p>
                <span className="zc-aesthetic-tile__depts">{getDeptBreakdown(cat)}</span>
                <span className="zc-aesthetic-tile__cta">
                  Explore {cat.name} <ChevronRight size={14} aria-hidden="true" />
                </span>
              </div>
            </button>
          ))}
        </section>

        {/* Seasonal Collections */}
        <section className="zc-hub-seasonal" aria-label="Seasonal collections">
          <div className="zc-hub-seasonal__head">
            <p className="zc-eyebrow">
              <Calendar size={13} aria-hidden="true" /> Seasonal Edits
            </p>
            <h2>Shop by Season</h2>
            <p>
              Fresh seasonal favorites styled across dresses, cozy layers, leggings, and skirts.
            </p>
          </div>

          <div className="zc-season-grid">
            {seasons.map((season) => {
              const isCurrent = season.slug === currentSeason;
              return (
                <button
                  key={season.id}
                  type="button"
                  className={`zc-season-card ${isCurrent ? 'zc-season-card--current' : ''}`}
                  onClick={() => onNavigate({ name: 'collection', handle: season.slug })}
                >
                  {season.imageUrl &&
                    ((season.productCount ?? 0) > 0 || !season.imageUrl.includes('/media/product_')) && (
                      <img src={season.imageUrl} alt={season.imageAlt || season.name} loading="lazy" />
                    )}
                  <div className="zc-season-card__body">
                    <div className="zc-season-card__meta">
                      <span>{season.name}</span>
                      {isCurrent && <span className="zc-tag-subtle">In Season</span>}
                    </div>
                    <small className="zc-tabular">
                      {season.productCount ?? 0} {season.productCount === 1 ? 'style' : 'styles'}
                    </small>
                  </div>
                </button>
              );
            })}
          </div>

          {campaigns.length > 0 && (
            <div className="zc-campaigns-wrap">
              <h3>Featured Events</h3>
              <div className="zc-campaign-grid">
                {campaigns.map((camp) => (
                  <button
                    key={camp.id}
                    type="button"
                    className="zc-campaign-card"
                    onClick={() =>
                      camp.slug === 'back-to-school'
                        ? onNavigate({ name: 'back-to-school' })
                        : onNavigate({ name: 'collection', handle: camp.slug })
                    }
                  >
                    <div>
                      <strong>{camp.name}</strong>
                      <p>{camp.description}</p>
                    </div>
                    <div className="zc-campaign-card__right">
                      <span className="zc-tabular">{camp.productCount ?? 0} styles</span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
