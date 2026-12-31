import { useMemo, useState } from 'react';
import { Mail, Star, Trash2 } from 'lucide-react';
import { adminApi } from '../lib/api';
import type { AdminReviewRecord, ContactMessageRecord } from '../types/store';

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface AdminReviewsPanelProps {
  reviews: AdminReviewRecord[];
  onReload: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminReviewsPanel({
  reviews,
  onReload,
  onFlash,
}: AdminReviewsPanelProps) {
  const [query, setQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (ratingFilter !== 'all' && String(Math.round(r.rating)) !== ratingFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.productTitle.toLowerCase().includes(q) ||
        r.reviewerName.toLowerCase().includes(q) ||
        r.educatorRole.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q)
      );
    });
  }, [reviews, query, ratingFilter]);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await adminApi.deleteReview(id);
      setConfirmDeleteId(null);
      await onReload();
      onFlash('ok', 'Review removed.');
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to delete review.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="zc-card-panel">
      <div className="zc-admin-panel-head">
        <div>
          <h2 className="zc-heading" style={{ fontSize: '1.4rem' }}>
            Customer Reviews ({reviews.length})
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--zc-muted)' }}>
            Review submitted educator feedback across all styles and remove spam or off-topic posts.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="search"
            className="zc-input zc-input--sm"
            placeholder="Search reviews..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 200 }}
          />
          <select
            className="zc-input zc-input--sm"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            style={{ width: 140 }}
            aria-label="Filter by rating"
          >
            <option value="all">All ratings</option>
            <option value="5">5 stars</option>
            <option value="4">4 stars</option>
            <option value="3">3 stars</option>
            <option value="2">2 stars</option>
            <option value="1">1 star</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p style={{ color: 'var(--zc-muted)', marginTop: 18 }}>
          {reviews.length === 0
            ? 'No customer reviews have been submitted yet.'
            : 'No reviews match your current search or rating filter.'}
        </p>
      ) : (
        <div className="zc-admin-list">
          {filtered.map((review) => (
            <article key={review.id} className="zc-admin-list__row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <span
                    className="zc-tabular"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: 'var(--zc-primary)' }}
                  >
                    <Star size={14} fill="currentColor" aria-hidden="true" />
                    {review.rating.toFixed(1)}
                  </span>
                  <strong style={{ fontSize: '0.96rem', color: 'var(--zc-ink)' }}>
                    {review.title}
                  </strong>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--zc-muted)', marginTop: 4 }}>
                  {review.productTitle}
                  {' · '}
                  {review.reviewerName}
                  {review.educatorRole ? ` (${review.educatorRole})` : ''}
                  {review.verifiedPurchase ? ' · Verified Purchase' : ''}
                  {' · '}
                  {formatShortDate(review.createdAt)}
                </div>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: '0.9rem',
                    lineHeight: 1.55,
                    color: 'var(--zc-ink)',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {review.comment}
                </p>
              </div>
              <div style={{ flexShrink: 0 }}>
                {confirmDeleteId === review.id ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="zc-btn zc-btn--sm"
                      disabled={busyId === review.id}
                      onClick={() => void handleDelete(review.id)}
                    >
                      {busyId === review.id ? 'Removing...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      className="zc-btn zc-btn--text"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="zc-btn zc-btn--outline zc-btn--sm"
                    onClick={() => setConfirmDeleteId(review.id)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface AdminMessagesPanelProps {
  messages: ContactMessageRecord[];
  onReload: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminMessagesPanel({
  messages,
  onReload,
  onFlash,
}: AdminMessagesPanelProps) {
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.subject.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q),
    );
  }, [messages, query]);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await adminApi.deleteMessage(id);
      setConfirmDeleteId(null);
      await onReload();
      onFlash('ok', 'Message deleted.');
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Unable to delete message.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="zc-card-panel">
      <div className="zc-admin-panel-head">
        <div>
          <h2 className="zc-heading" style={{ fontSize: '1.4rem' }}>
            Contact Messages ({messages.length})
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--zc-muted)' }}>
            Customer inquiries submitted through the storefront Contact page.
          </p>
        </div>
        <input
          type="search"
          className="zc-input zc-input--sm"
          placeholder="Search messages..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 220 }}
        />
      </div>

      {filtered.length === 0 ? (
        <p style={{ color: 'var(--zc-muted)', marginTop: 18 }}>
          {messages.length === 0
            ? 'Your inbox is empty — no contact messages yet.'
            : 'No messages match your search.'}
        </p>
      ) : (
        <div className="zc-admin-list">
          {filtered.map((msg) => (
            <article key={msg.id} className="zc-admin-list__row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--zc-ink)' }}>
                    {msg.subject || 'Store Inquiry'}
                  </strong>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--zc-muted)', marginTop: 4 }}>
                  {msg.name}
                  {' · '}
                  <a
                    href={`mailto:${encodeURIComponent(msg.email)}`}
                    style={{ color: 'var(--zc-primary)', textDecoration: 'underline' }}
                  >
                    {msg.email}
                  </a>
                  {' · '}
                  {formatShortDate(msg.createdAt)}
                </div>
                <p
                  style={{
                    margin: '10px 0 0',
                    fontSize: '0.92rem',
                    lineHeight: 1.58,
                    color: 'var(--zc-ink)',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {msg.message}
                </p>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <a
                  href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Re: ${msg.subject || 'Zebra Creation Inquiry'}`)}`}
                  className="zc-btn zc-btn--outline zc-btn--sm"
                >
                  <Mail size={14} /> Reply
                </a>
                {confirmDeleteId === msg.id ? (
                  <>
                    <button
                      type="button"
                      className="zc-btn zc-btn--sm"
                      disabled={busyId === msg.id}
                      onClick={() => void handleDelete(msg.id)}
                    >
                      {busyId === msg.id ? 'Removing...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      className="zc-btn zc-btn--text"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="zc-icon-btn"
                    aria-label={`Delete message from ${msg.name}`}
                    onClick={() => setConfirmDeleteId(msg.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
