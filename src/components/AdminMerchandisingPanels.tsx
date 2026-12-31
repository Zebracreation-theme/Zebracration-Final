import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Calendar, GraduationCap, Home } from 'lucide-react';
import { adminApi } from '../lib/api';
import type {
  AvailabilityStatus,
  BtsMatrixItem,
  CategoryRecord,
  HomeContent,
  ProductStatus,
} from '../types/store';

interface AdminSeasonalPanelProps {
  categories: CategoryRecord[];
  activeRegion: string;
  onChangeRegion: (region: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminSeasonalPanel({
  categories,
  activeRegion,
  onChangeRegion,
  onRefresh,
  onFlash,
}: AdminSeasonalPanelProps) {
  const seasonal = categories
    .filter((c) => c.kind === 'season' || c.kind === 'campaign')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        status: ProductStatus;
        isFeatured: boolean;
        scheduleStart: string;
        scheduleEnd: string;
        region: string;
        indexable: boolean;
      }
    >
  >({});

  const getDraft = (c: CategoryRecord) =>
    drafts[c.id] ?? {
      status: c.status,
      isFeatured: Boolean(c.isFeatured),
      scheduleStart: c.scheduleStart ? c.scheduleStart.slice(0, 10) : '',
      scheduleEnd: c.scheduleEnd ? c.scheduleEnd.slice(0, 10) : '',
      region: c.region || 'US',
      indexable: c.indexable !== false,
    };

  const updateDraft = (c: CategoryRecord, patch: Partial<ReturnType<typeof getDraft>>) => {
    setDrafts((prev) => ({ ...prev, [c.id]: { ...getDraft(c), ...patch } }));
  };

  const saveRow = async (c: CategoryRecord) => {
    const d = getDraft(c);
    setSavingId(c.id);
    try {
      await adminApi.saveCategory({
        id: c.id,
        name: c.name,
        slug: c.slug,
        eyebrow: c.eyebrow,
        description: c.description,
        imageUrl: c.imageUrl,
        imageAlt: c.imageAlt,
        seoTitle: c.seoTitle,
        metaDescription: c.metaDescription,
        status: d.status,
        sortOrder: c.sortOrder,
        kind: c.kind,
        parentId: c.parentId,
        h1Heading: c.h1Heading,
        longSeoDescription: c.longSeoDescription,
        isFeatured: d.isFeatured,
        scheduleStart: d.scheduleStart ? new Date(d.scheduleStart).toISOString() : null,
        scheduleEnd: d.scheduleEnd ? new Date(d.scheduleEnd).toISOString() : null,
        region: d.region,
        indexable: d.indexable,
      });
      onFlash('ok', `Updated "${c.name}" schedule & status.`);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[c.id];
        return next;
      });
      await onRefresh();
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to save campaign.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="zc-card-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="zc-heading" style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} /> Seasonal Calendar &amp; Campaign Manager
            </h2>
            <p style={{ color: 'var(--zc-muted)', fontSize: '0.88rem', marginTop: 4 }}>
              Schedule, feature, or deactivate evergreen seasons and temporary campaigns without
              deleting products or changing canonical URLs.
            </p>
          </div>
          <label className="zc-toolbar-field">
            <span>Active Region Calendar</span>
            <select
              className="zc-input"
              style={{ width: 'auto', minHeight: 38 }}
              value={activeRegion}
              onChange={(e) => void onChangeRegion(e.target.value)}
            >
              <option value="US">US — Northern Hemisphere (Primary)</option>
              <option value="EU">EU — Northern Hemisphere</option>
              <option value="AU">AU — Southern Hemisphere</option>
            </select>
          </label>
        </div>
      </div>

      <div className="zc-card-panel">
        <div className="zc-table-wrap">
          <table className="zc-table">
            <thead>
              <tr>
                <th>Collection</th>
                <th>Type</th>
                <th>Items</th>
                <th>Status</th>
                <th>Start Date</th>
                <th>End Date</th>
                <th>Flags</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {seasonal.map((c) => {
                const d = getDraft(c);
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--zc-muted)' }}>
                        /collections/{c.slug}
                      </div>
                    </td>
                    <td>{c.kind === 'season' ? 'Evergreen' : 'Campaign'}</td>
                    <td className="zc-tabular">{c.productCount ?? 0}</td>
                    <td>
                      <select
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.status}
                        onChange={(e) => updateDraft(c, { status: e.target.value as ProductStatus })}
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft / Inactive</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="date"
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.scheduleStart}
                        onChange={(e) => updateDraft(c, { scheduleStart: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.scheduleEnd}
                        onChange={(e) => updateDraft(c, { scheduleEnd: e.target.value })}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={d.isFeatured}
                            onChange={(e) => updateDraft(c, { isFeatured: e.target.checked })}
                          />
                          Featured
                        </label>
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={d.indexable}
                            onChange={(e) => updateDraft(c, { indexable: e.target.checked })}
                          />
                          Indexable
                        </label>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="zc-btn zc-btn--sm"
                        disabled={savingId === c.id}
                        onClick={() => void saveRow(c)}
                      >
                        {savingId === c.id ? 'Saving...' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface AdminBtsAndHomePanelProps {
  btsMatrix: BtsMatrixItem[];
  homeContent: HomeContent;
  onRefresh: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminBtsAndHomePanel({
  btsMatrix,
  homeContent,
  onRefresh,
  onFlash,
}: AdminBtsAndHomePanelProps) {
  const [homeDraft, setHomeDraft] = useState<HomeContent>(homeContent);
  useEffect(() => {
    setHomeDraft(homeContent);
  }, [homeContent]);
  const [savingHome, setSavingHome] = useState(false);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [matrixDrafts, setMatrixDrafts] = useState<
    Record<
      string,
      {
        designStatus: BtsMatrixItem['designStatus'];
        availabilityStatus: AvailabilityStatus;
        launchPriority: BtsMatrixItem['launchPriority'];
      }
    >
  >({});

  const getRowDraft = (row: BtsMatrixItem) =>
    matrixDrafts[row.code] ?? {
      designStatus: row.designStatus,
      availabilityStatus: row.availabilityStatus,
      launchPriority: row.launchPriority,
    };

  const handleSaveHome = async (e: FormEvent) => {
    e.preventDefault();
    setSavingHome(true);
    try {
      await adminApi.saveHomeContent(homeDraft);
      onFlash('ok', 'Homepage content & section visibility updated.');
      await onRefresh();
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to save homepage content.');
    } finally {
      setSavingHome(false);
    }
  };

  const handleSaveMatrixRow = async (row: BtsMatrixItem) => {
    const d = getRowDraft(row);
    setSavingCode(row.code);
    try {
      await adminApi.updateBtsMatrixItem(row.code, d);
      onFlash('ok', `Updated ${row.code} status.`);
      await onRefresh();
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to update BTS row.');
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Homepage CMS */}
      <form onSubmit={handleSaveHome} className="zc-card-panel">
        <h2 className="zc-heading" style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Home size={18} /> Homepage Content &amp; Sections CMS
        </h2>
        <div className="zc-form-grid">
          <div className="zc-field">
            <label className="zc-label">Hero Eyebrow</label>
            <input className="zc-input" value={homeDraft.heroEyebrow} onChange={(e) => setHomeDraft({ ...homeDraft, heroEyebrow: e.target.value })} />
          </div>
          <div className="zc-field">
            <label className="zc-label">Hero Title</label>
            <input className="zc-input" required value={homeDraft.heroTitle} onChange={(e) => setHomeDraft({ ...homeDraft, heroTitle: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full">
            <label className="zc-label">Hero Subtitle</label>
            <input className="zc-input" value={homeDraft.heroSubtitle} onChange={(e) => setHomeDraft({ ...homeDraft, heroSubtitle: e.target.value })} />
          </div>
          <div className="zc-field">
            <label className="zc-label">Primary CTA Label</label>
            <input className="zc-input" value={homeDraft.heroPrimaryCta} onChange={(e) => setHomeDraft({ ...homeDraft, heroPrimaryCta: e.target.value })} />
          </div>
          <div className="zc-field">
            <label className="zc-label">Secondary CTA Label</label>
            <input className="zc-input" value={homeDraft.heroSecondaryCta} onChange={(e) => setHomeDraft({ ...homeDraft, heroSecondaryCta: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full">
            <label className="zc-label">Brand Intro Heading</label>
            <input className="zc-input" value={homeDraft.brandIntroTitle} onChange={(e) => setHomeDraft({ ...homeDraft, brandIntroTitle: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full">
            <label className="zc-label">Brand Intro Copy</label>
            <textarea className="zc-textarea" style={{ minHeight: 72 }} value={homeDraft.brandIntroText} onChange={(e) => setHomeDraft({ ...homeDraft, brandIntroText: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full">
            <label className="zc-label">Back to School Feature Title</label>
            <input className="zc-input" value={homeDraft.btsFeatureTitle} onChange={(e) => setHomeDraft({ ...homeDraft, btsFeatureTitle: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full">
            <label className="zc-label">Back to School Feature Copy</label>
            <textarea className="zc-textarea" style={{ minHeight: 72 }} value={homeDraft.btsFeatureText} onChange={(e) => setHomeDraft({ ...homeDraft, btsFeatureText: e.target.value })} />
          </div>
          <div className="zc-field zc-field--full" style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={homeDraft.showAestheticsSection} onChange={(e) => setHomeDraft({ ...homeDraft, showAestheticsSection: e.target.checked })} />
              Show Department Cards
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={homeDraft.showNewArrivals} onChange={(e) => setHomeDraft({ ...homeDraft, showNewArrivals: e.target.checked })} />
              Show New Arrivals
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={homeDraft.showSeasonalSection} onChange={(e) => setHomeDraft({ ...homeDraft, showSeasonalSection: e.target.checked })} />
              Show Seasonal Strip
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={homeDraft.showBtsSection} onChange={(e) => setHomeDraft({ ...homeDraft, showBtsSection: e.target.checked })} />
              Show Back to School Feature
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={homeDraft.showOccasionSection} onChange={(e) => setHomeDraft({ ...homeDraft, showOccasionSection: e.target.checked })} />
              Show Occasion Edit
            </label>
          </div>
        </div>
        <button type="submit" className="zc-btn zc-btn--sm" style={{ marginTop: 16 }} disabled={savingHome}>
          {savingHome ? 'Saving...' : 'Save Homepage Content'}
        </button>
      </form>

      {/* BTS SKU Matrix Editor */}
      <div className="zc-card-panel">
        <h2 className="zc-heading" style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <GraduationCap size={18} /> Back-to-School SKU Matrix (BTS-DR-01 to BTS-TP-14)
        </h2>
        <p style={{ color: 'var(--zc-muted)', fontSize: '0.88rem', marginBottom: 14 }}>
          Update design readiness, provider verification status, and launch priority honestly — do
          not mark unverified silhouettes as Ready or Verified Available.
        </p>
        <div className="zc-table-wrap">
          <table className="zc-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product Type &amp; Theme</th>
                <th>Design Status</th>
                <th>Availability</th>
                <th>Priority</th>
                <th>Save</th>
              </tr>
            </thead>
            <tbody>
              {btsMatrix.map((row) => {
                const d = getRowDraft(row);
                return (
                  <tr key={row.code}>
                    <td><code>{row.code}</code></td>
                    <td>
                      <strong>{row.productType}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--zc-muted)' }}>{row.theme}</div>
                    </td>
                    <td>
                      <select
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.designStatus}
                        onChange={(e) =>
                          setMatrixDrafts((prev) => ({
                            ...prev,
                            [row.code]: { ...d, designStatus: e.target.value as BtsMatrixItem['designStatus'] },
                          }))
                        }
                      >
                        <option value="ready">Ready</option>
                        <option value="in_design">In Design</option>
                        <option value="planned">Planned</option>
                        <option value="hold">Hold</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.availabilityStatus}
                        onChange={(e) =>
                          setMatrixDrafts((prev) => ({
                            ...prev,
                            [row.code]: { ...d, availabilityStatus: e.target.value as AvailabilityStatus },
                          }))
                        }
                      >
                        <option value="verified_available">Verified Available</option>
                        <option value="alternative_available">Alternative Available</option>
                        <option value="awaiting_verification">Awaiting Verification</option>
                        <option value="unavailable">Unavailable</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="zc-input"
                        style={{ minHeight: 36, fontSize: '0.84rem' }}
                        value={d.launchPriority}
                        onChange={(e) =>
                          setMatrixDrafts((prev) => ({
                            ...prev,
                            [row.code]: { ...d, launchPriority: e.target.value as BtsMatrixItem['launchPriority'] },
                          }))
                        }
                      >
                        <option value="P1">P1</option>
                        <option value="P2">P2</option>
                        <option value="P3">P3</option>
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="zc-btn zc-btn--sm"
                        disabled={savingCode === row.code}
                        onClick={() => void handleSaveMatrixRow(row)}
                      >
                        {savingCode === row.code ? '...' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
