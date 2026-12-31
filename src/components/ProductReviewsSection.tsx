import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle2, MessageSquarePlus, Star, X } from 'lucide-react';
import { storefrontApi } from '../lib/api';
import type { FitFeedback, ProductReview, ProductReviewSummary } from '../types/store';

interface ProductReviewsSectionProps {
  productId: string;
  productTitle: string;
  onSummaryChange?: (summary: ProductReviewSummary | null) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Fair',
  3: 'Good for class',
  4: 'Really like it',
  5: 'Love it for class',
};

const FIT_OPTIONS: Array<{ value: FitFeedback; label: string }> = [
  { value: 'runs_small', label: 'Runs Small' },
  { value: 'true_to_size', label: 'True to Size' },
  { value: 'runs_large', label: 'Runs Large' },
];

const FIT_LABEL_MAP: Record<FitFeedback, string> = {
  runs_small: 'Runs Small',
  true_to_size: 'True to Size',
  runs_large: 'Runs Large',
};

type SortOption = 'newest' | 'highest' | 'lowest';

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function createEmptySummary(): ProductReviewSummary {
  return {
    totalReviews: 0,
    averageRating: 0,
    breakdown: ([5, 4, 3, 2, 1] as const).map((stars) => ({
      stars,
      count: 0,
      percentage: 0,
    })),
    fitSummary: { runsSmall: 0, trueToSize: 0, runsLarge: 0, total: 0 },
  };
}

function StarRow({ rating, size = 15 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="zc-stars" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          strokeWidth={1.75}
          className={n <= rounded ? 'zc-star--filled' : 'zc-star--empty'}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function ProductReviewsSection({
  productId,
  productTitle,
  onSummaryChange,
}: ProductReviewsSectionProps) {
  const [summary, setSummary] = useState<ProductReviewSummary>(createEmptySummary);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [formOpen, setFormOpen] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [educatorRole, setEducatorRole] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [fitFeedback, setFitFeedback] = useState<FitFeedback | null>('true_to_size');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await storefrontApi.getProductReviews(productId);
      setSummary(data.summary);
      setReviews(data.reviews);
      onSummaryChange?.(data.summary);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load customer reviews.');
      onSummaryChange?.(null);
    } finally {
      setLoading(false);
    }
  }, [productId, onSummaryChange]);

  useEffect(() => {
    setStarFilter(null);
    setSortBy('newest');
    setFormOpen(false);
    setSubmitSuccess(false);
    setSubmitError(null);
    void fetchReviews();
  }, [fetchReviews]);

  useEffect(() => {
    if (formOpen && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [formOpen]);

  const filteredAndSorted = useMemo(() => {
    const filtered =
      starFilter === null ? reviews : reviews.filter((r) => Math.round(r.rating) === starFilter);
    const copy = [...filtered];
    if (sortBy === 'highest') {
      copy.sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt));
    } else if (sortBy === 'lowest') {
      copy.sort((a, b) => a.rating - b.rating || b.createdAt.localeCompare(a.createdAt));
    } else {
      copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return copy;
  }, [reviews, starFilter, sortBy]);

  const handleToggleForm = () => {
    setSubmitError(null);
    setSubmitSuccess(false);
    setFormOpen((prev) => !prev);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(false);

    if (rating < 1 || rating > 5) {
      setSubmitError('Please select a star rating from 1 to 5.');
      return;
    }
    if (reviewerName.trim().length < 2) {
      setSubmitError('Please enter your name (at least 2 characters).');
      return;
    }
    if (title.trim().length < 3) {
      setSubmitError('Please add a short headline for your review.');
      return;
    }
    if (comment.trim().length < 10) {
      setSubmitError('Please share at least a sentence about your experience.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await storefrontApi.submitProductReview(productId, {
        reviewerName: reviewerName.trim(),
        educatorRole: educatorRole.trim(),
        rating,
        fitFeedback,
        title: title.trim(),
        comment: comment.trim(),
      });
      setSummary(res.summary);
      setReviews(res.reviews);
      onSummaryChange?.(res.summary);
      setStarFilter(null);
      setSortBy('newest');
      setReviewerName('');
      setEducatorRole('');
      setRating(0);
      setHoverRating(0);
      setFitFeedback('true_to_size');
      setTitle('');
      setComment('');
      setFormOpen(false);
      setSubmitSuccess(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit your review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStarPreview = hoverRating || rating;
  const dominantFit = useMemo(() => {
    const { runsSmall, trueToSize, runsLarge, total } = summary.fitSummary;
    if (total === 0) return null;
    if (trueToSize >= runsSmall && trueToSize >= runsLarge) return 'True to Size';
    if (runsSmall > runsLarge) return 'Runs Slightly Small';
    return 'Runs Slightly Large';
  }, [summary.fitSummary]);

  const fitMarkerPercent = useMemo(() => {
    const { runsSmall, trueToSize, runsLarge, total } = summary.fitSummary;
    if (total === 0) return 50;
    const weighted = (runsSmall * 0 + trueToSize * 50 + runsLarge * 100) / total;
    return Math.round(weighted);
  }, [summary.fitSummary]);

  return (
    <section id="product-reviews" className="zc-reviews" aria-labelledby="reviews-heading">
      <div className="zc-reviews__summary-grid">
        {/* Left: Average Score & CTA */}
        <div className="zc-reviews__overview">
          <p className="zc-eyebrow">Educator Feedback</p>
          <h2 id="reviews-heading" className="zc-heading zc-reviews__heading">
            Customer Reviews
          </h2>

          {summary.totalReviews > 0 ? (
            <div className="zc-reviews__score-row">
              <span className="zc-reviews__big-score zc-tabular">
                {summary.averageRating.toFixed(1)}
              </span>
              <div>
                <StarRow rating={summary.averageRating} size={18} />
                <p className="zc-reviews__count">
                  Based on <span className="zc-tabular">{summary.totalReviews}</span>{' '}
                  {summary.totalReviews === 1 ? 'review' : 'reviews'}
                </p>
              </div>
            </div>
          ) : (
            <p className="zc-reviews__empty-lead">
              No reviews yet for {productTitle}. Share how it fits and feels through a full
              classroom day.
            </p>
          )}

          <div className="zc-reviews__cta-row">
            <button
              type="button"
              className="zc-btn zc-btn--outline zc-btn--sm"
              onClick={handleToggleForm}
              aria-expanded={formOpen}
            >
              {formOpen ? <X size={15} /> : <MessageSquarePlus size={15} />}
              <span>{formOpen ? 'Close Review Form' : 'Write a Review'}</span>
            </button>
          </div>
        </div>

        {/* Right: Rating Breakdown & Classroom Fit */}
        <div className="zc-reviews__breakdown">
          <div className="zc-rating-bars" role="group" aria-label="Filter reviews by star rating">
            {summary.breakdown.map((bucket) => {
              const isSelected = starFilter === bucket.stars;
              const disabled = bucket.count === 0 && !isSelected;
              return (
                <button
                  key={bucket.stars}
                  type="button"
                  className={`zc-rating-bar-row ${isSelected ? 'zc-rating-bar-row--active' : ''}`}
                  disabled={disabled}
                  onClick={() =>
                    setStarFilter((prev) => (prev === bucket.stars ? null : bucket.stars))
                  }
                  aria-pressed={isSelected}
                  aria-label={`Filter by ${bucket.stars} star reviews (${bucket.count})`}
                >
                  <span className="zc-rating-bar__label zc-tabular">
                    {bucket.stars} {bucket.stars === 1 ? 'star' : 'stars'}
                  </span>
                  <span className="zc-rating-bar__track" aria-hidden="true">
                    <span
                      className="zc-rating-bar__fill"
                      style={{ width: `${bucket.percentage}%` }}
                    />
                  </span>
                  <span className="zc-rating-bar__meta zc-tabular">
                    {bucket.percentage}% ({bucket.count})
                  </span>
                </button>
              );
            })}
          </div>

          {summary.fitSummary.total > 0 && (
            <div className="zc-fit-meter" aria-label={`Fit feedback: ${dominantFit}`}>
              <div className="zc-fit-meter__head">
                <span className="zc-fit-meter__title">Classroom Fit Consensus</span>
                <span className="zc-fit-meter__value">
                  {dominantFit} · {summary.fitSummary.total}{' '}
                  {summary.fitSummary.total === 1 ? 'response' : 'responses'}
                </span>
              </div>
              <div className="zc-fit-meter__track" aria-hidden="true">
                <span
                  className="zc-fit-meter__marker"
                  style={{ left: `${fitMarkerPercent}%` }}
                />
              </div>
              <div className="zc-fit-meter__labels">
                <span>Runs Small</span>
                <span>True to Size</span>
                <span>Runs Large</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {submitSuccess && (
        <div className="zc-alert zc-alert--ok zc-reviews__notice" role="status">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>Thank you for sharing your feedback — your review is now live.</span>
        </div>
      )}

      {formOpen && (
        <form
          className="zc-review-form"
          onSubmit={handleSubmit}
          noValidate
          aria-label="Submit a product review"
        >
          <div className="zc-review-form__head">
            <h3 className="zc-heading zc-review-form__title">Share Your Classroom Feedback</h3>
            <p className="zc-review-form__sub">
              Your review helps fellow educators choose prints, sizing, and comfort with confidence.
            </p>
          </div>

          <div className="zc-review-form__rating">
            <span className="zc-label">Overall Rating *</span>
            <div className="zc-star-picker-row">
              <div
                className="zc-star-picker"
                role="radiogroup"
                aria-label="Select a star rating"
                onMouseLeave={() => setHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((value) => {
                  const filled = value <= activeStarPreview;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={rating === value}
                      aria-label={`${value} ${value === 1 ? 'star' : 'stars'} — ${RATING_LABELS[value]}`}
                      className={`zc-star-picker__btn ${filled ? 'zc-star-picker__btn--active' : ''}`}
                      onMouseEnter={() => setHoverRating(value)}
                      onClick={() => setRating(value)}
                    >
                      <Star size={24} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              <span className="zc-star-picker__caption">
                {activeStarPreview > 0
                  ? `${activeStarPreview} / 5 · ${RATING_LABELS[activeStarPreview]}`
                  : 'Select 1–5 stars'}
              </span>
            </div>
          </div>

          <div className="zc-form-grid-2">
            <div className="zc-field">
              <label className="zc-label" htmlFor="review-name">
                Your Name *
              </label>
              <input
                ref={nameInputRef}
                id="review-name"
                type="text"
                className="zc-input"
                maxLength={80}
                placeholder="e.g., Maya R."
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                required
              />
            </div>

            <div className="zc-field">
              <label className="zc-label" htmlFor="review-role">
                Role or Subject (optional)
              </label>
              <input
                id="review-role"
                type="text"
                className="zc-input"
                maxLength={80}
                placeholder="e.g., 5th Grade Science Teacher"
                value={educatorRole}
                onChange={(e) => setEducatorRole(e.target.value)}
              />
            </div>
          </div>

          <div className="zc-review-form__fit">
            <span className="zc-label">How did this piece fit? (optional)</span>
            <div className="zc-segmented" role="group" aria-label="Fit feedback">
              {FIT_OPTIONS.map((opt) => {
                const active = fitFeedback === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`zc-segmented__btn ${active ? 'zc-segmented__btn--active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setFitFeedback(active ? null : opt.value)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="zc-field">
            <label className="zc-label" htmlFor="review-title">
              Review Headline *
            </label>
            <input
              id="review-title"
              type="text"
              className="zc-input"
              maxLength={120}
              placeholder="Summarize your impression in a few words"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="zc-field">
            <div className="zc-field-label-row">
              <label className="zc-label" htmlFor="review-comment">
                Your Review *
              </label>
              <span className="zc-char-count zc-tabular">{comment.length} / 1500</span>
            </div>
            <textarea
              id="review-comment"
              className="zc-textarea"
              rows={4}
              maxLength={1500}
              placeholder="Share details on fabric comfort, pockets, drape, print clarity, or sizing."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
            />
          </div>

          {submitError && (
            <div className="zc-alert zc-alert--error" role="alert">
              {submitError}
            </div>
          )}

          <div className="zc-review-form__actions">
            <button type="submit" className="zc-btn" disabled={submitting}>
              {submitting ? 'Publishing...' : 'Submit Review'}
            </button>
            <button
              type="button"
              className="zc-btn zc-btn--text"
              onClick={() => setFormOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Review List */}
      <div className="zc-reviews__list-wrap">
        {loading ? (
          <p className="zc-reviews__status">Loading customer reviews...</p>
        ) : loadError ? (
          <div className="zc-reviews__error">
            <p>{loadError}</p>
            <button type="button" className="zc-btn zc-btn--outline zc-btn--sm" onClick={() => void fetchReviews()}>
              Try Again
            </button>
          </div>
        ) : reviews.length === 0 ? (
          <div className="zc-reviews__empty-box">
            <p className="zc-reviews__empty-title">No educator reviews yet</p>
            <p className="zc-reviews__empty-desc">
              Own this style? Click <strong>Write a Review</strong> above to help other teachers
              with fit and comfort notes.
            </p>
          </div>
        ) : (
          <>
            <div className="zc-reviews__toolbar">
              <div className="zc-reviews__filter-status">
                <span>
                  Showing <strong className="zc-tabular">{filteredAndSorted.length}</strong> of{' '}
                  <strong className="zc-tabular">{reviews.length}</strong>{' '}
                  {reviews.length === 1 ? 'review' : 'reviews'}
                </span>
                {starFilter !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {starFilter} {starFilter === 1 ? 'star' : 'stars'}
                    </span>
                    <button
                      type="button"
                      className="zc-reviews__clear-filter"
                      onClick={() => setStarFilter(null)}
                    >
                      Clear filter
                    </button>
                  </>
                )}
              </div>

              <label className="zc-reviews__sort">
                <span>Sort by</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="zc-select zc-reviews__select"
                >
                  <option value="newest">Most Recent</option>
                  <option value="highest">Highest Rated</option>
                  <option value="lowest">Lowest Rated</option>
                </select>
              </label>
            </div>

            {filteredAndSorted.length === 0 ? (
              <p className="zc-reviews__status">
                No reviews match {starFilter} {starFilter === 1 ? 'star' : 'stars'}.{' '}
                <button
                  type="button"
                  className="zc-reviews__clear-filter"
                  onClick={() => setStarFilter(null)}
                >
                  Show all reviews
                </button>
              </p>
            ) : (
              <div className="zc-reviews__list">
                {filteredAndSorted.map((review) => (
                  <article key={review.id} className="zc-review-item">
                    <div className="zc-review-item__top">
                      <StarRow rating={review.rating} size={14} />
                      <h3 className="zc-review-item__title">{review.title}</h3>
                    </div>

                    <div className="zc-review-item__meta">
                      <span className="zc-review-item__author">{review.reviewerName}</span>
                      {review.educatorRole && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{review.educatorRole}</span>
                        </>
                      )}
                      {review.verifiedPurchase && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="zc-review-item__verified">Verified Purchase</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <time dateTime={review.createdAt}>{formatReviewDate(review.createdAt)}</time>
                    </div>

                    <p className="zc-review-item__comment">{review.comment}</p>

                    {review.fitFeedback && (
                      <p className="zc-review-item__fit">
                        Fit feedback: <strong>{FIT_LABEL_MAP[review.fitFeedback]}</strong>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
