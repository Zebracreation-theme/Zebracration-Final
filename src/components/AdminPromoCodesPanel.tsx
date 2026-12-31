import { useState } from 'react';
import type { FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { adminApi } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import type { PromoCode } from '../types/store';

interface AdminPromoCodesPanelProps {
  promos: PromoCode[];
  onReload: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminPromoCodesPanel({
  promos,
  onReload,
  onFlash,
}: AdminPromoCodesPanelProps) {
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('15');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApi.savePromo({
        code: code.trim().toUpperCase(),
        description: description.trim(),
        discountType,
        value: Number(value),
        minOrderAmount: Number(minOrderAmount || 0),
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.999Z`).toISOString() : null,
        isEnabled,
      });
      setCode('');
      setDescription('');
      setValue('15');
      setMinOrderAmount('0');
      setMaxUses('');
      setExpiresAt('');
      setIsEnabled(true);
      await onReload();
      onFlash('ok', 'Checkout promo code saved.');
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to save promo code.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (promo: PromoCode) => {
    try {
      await adminApi.savePromo({
        id: promo.id,
        code: promo.code,
        description: promo.description,
        discountType: promo.discountType,
        value: promo.value,
        minOrderAmount: promo.minOrderAmount,
        maxUses: promo.maxUses,
        startsAt: promo.startsAt,
        expiresAt: promo.expiresAt,
        isEnabled: !promo.isEnabled,
      });
      await onReload();
      onFlash('ok', `${promo.code} ${promo.isEnabled ? 'paused' : 'activated'}.`);
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to update promo code.');
    }
  };

  const handleDelete = async (id: string, label: string) => {
    try {
      await adminApi.deletePromo(id);
      setConfirmDeleteId(null);
      await onReload();
      onFlash('ok', `Deleted promo code ${label}.`);
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to delete promo code.');
    }
  };

  return (
    <div className="zc-admin-two-col" style={{ marginTop: 28 }}>
      <form className="zc-card-panel" onSubmit={handleCreate}>
        <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 6 }}>
          New Checkout Promo Code
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: '0.84rem', color: 'var(--zc-muted)' }}>
          Create seasonal or teacher discount codes validated strictly on the server at checkout.
        </p>

        <div className="zc-form-grid">
          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-code">
              Code *
            </label>
            <input
              id="promo-code"
              type="text"
              className="zc-input"
              required
              minLength={3}
              maxLength={32}
              placeholder="e.g., TEACH15"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            />
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-type">
              Type
            </label>
            <select
              id="promo-type"
              className="zc-input"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'fixed')}
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed USD ($)</option>
            </select>
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-val">
              Value *
            </label>
            <input
              id="promo-val"
              type="number"
              className="zc-input zc-tabular"
              required
              min="0.01"
              max={discountType === 'percentage' ? 95 : 1000}
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-min">
              Min Order (USD)
            </label>
            <input
              id="promo-min"
              type="number"
              className="zc-input zc-tabular"
              min="0"
              step="0.01"
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
            />
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-max-uses">
              Max Uses (Optional)
            </label>
            <input
              id="promo-max-uses"
              type="number"
              className="zc-input zc-tabular"
              min="1"
              placeholder="Unlimited"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="promo-expires">
              Expires (Optional)
            </label>
            <input
              id="promo-expires"
              type="date"
              className="zc-input"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>

          <div className="zc-field zc-field--full">
            <label className="zc-label" htmlFor="promo-desc">
              Description (Optional)
            </label>
            <input
              id="promo-desc"
              type="text"
              className="zc-input"
              maxLength={200}
              placeholder="e.g., Seasonal US teacher appreciation"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="zc-field zc-field--full">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
              />
              <span>Active immediately</span>
            </label>
          </div>
        </div>

        <button type="submit" className="zc-btn zc-btn--full" style={{ marginTop: 18 }} disabled={saving}>
          {saving ? 'Saving Code...' : 'Create Promo Code'}
        </button>
      </form>

      <div className="zc-card-panel">
        <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
          Checkout Promo Codes ({promos.length})
        </h2>
        {promos.length === 0 ? (
          <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
            No checkout promo codes created yet. Add one on the left to enable seasonal teacher codes at checkout.
          </p>
        ) : (
          <div className="zc-table-wrap">
            <table className="zc-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Discount</th>
                  <th>Uses</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {promos.map((promo) => (
                  <tr key={promo.id}>
                    <td>
                      <strong className="zc-tabular">{promo.code}</strong>
                      {promo.description && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--zc-muted)' }}>
                          {promo.description}
                        </div>
                      )}
                      {(promo.minOrderAmount > 0 || promo.expiresAt) && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--zc-muted)', marginTop: 2 }}>
                          {promo.minOrderAmount > 0 ? `Min ${formatUsd(promo.minOrderAmount)}` : ''}
                          {promo.minOrderAmount > 0 && promo.expiresAt ? ' · ' : ''}
                          {promo.expiresAt
                            ? `Ends ${new Date(promo.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                            : ''}
                        </div>
                      )}
                    </td>
                    <td className="zc-tabular">
                      {promo.discountType === 'percentage'
                        ? `${promo.value}% off`
                        : `${formatUsd(promo.value)} off`}
                    </td>
                    <td className="zc-tabular">
                      {promo.usesCount}
                      {promo.maxUses !== null ? ` / ${promo.maxUses}` : ''}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                        style={{ minHeight: 32, padding: '0 10px', fontSize: '0.72rem' }}
                        onClick={() => void handleToggle(promo)}
                      >
                        {promo.isEnabled ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {confirmDeleteId === promo.id ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="zc-btn zc-btn--sm"
                            style={{ minHeight: 30, padding: '0 10px', fontSize: '0.72rem' }}
                            onClick={() => void handleDelete(promo.id, promo.code)}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="zc-btn zc-btn--text"
                            style={{ fontSize: '0.75rem' }}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="zc-icon-btn"
                          aria-label={`Delete promo code ${promo.code}`}
                          onClick={() => setConfirmDeleteId(promo.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
