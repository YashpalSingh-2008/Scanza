import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import { CheckCircle2, MessageSquare, ShieldCheck, Star } from 'lucide-react';
import type { RestaurantProfile, ReviewRecord, ScanzaOrder } from '../../types/scanza';

interface VerifiedGuestReviewsSectionProps {
  restaurant: RestaurantProfile;
  reviews: ReviewRecord[];
  sessionOrders: ScanzaOrder[];
  onSubmitReview: (
    orderId: string,
    customerName: string,
    rating: number,
    comment: string
  ) => boolean;
}

export const VerifiedGuestReviewsSection: FC<VerifiedGuestReviewsSectionProps> = ({
  restaurant,
  reviews,
  sessionOrders,
  onSubmitReview,
}) => {
  const visibleReviews = reviews.filter((r) => r.moderationStatus !== 'hidden');
  const reviewedOrderIds = new Set(reviews.map((r) => r.orderId).filter(Boolean));
  const reviewedOrderNums = new Set(reviews.map((r) => r.orderNumber));

  const eligibleOrders = sessionOrders.filter(
    (o) =>
      (o.status === 'served' || o.status === 'completed') &&
      !reviewedOrderIds.has(o.id) &&
      !reviewedOrderNums.has(o.orderNumber)
  );

  const [selectedOrderId, setSelectedOrderId] = useState(eligibleOrders[0]?.id || '');
  const [guestName, setGuestName] = useState(eligibleOrders[0]?.customerName || '');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const activeOrderId =
    eligibleOrders.find((o) => o.id === selectedOrderId)?.id || eligibleOrders[0]?.id || '';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeOrderId || !comment.trim()) return;
    const ok = onSubmitReview(activeOrderId, guestName, rating, comment);
    if (ok) {
      setComment('');
      setRating(5);
    }
  };

  return (
    <section
      className="sm-section"
      id="verified-reviews"
      aria-label="Verified Guest Reviews"
      style={{
        marginTop: 32,
        padding: 20,
        borderRadius: 18,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div>
          <h2 className="sm-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={19} color="var(--color-primary)" />
            Verified Guest Reviews
          </h2>
          <p className="sm-section-desc" style={{ marginTop: 2 }}>
            Only guests with served or completed table orders can submit feedback (1 review per order)
          </p>
        </div>

        {visibleReviews.length > 0 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'var(--color-surface-elevated)',
              color: 'var(--color-text-primary)',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <Star size={14} fill="var(--color-highlight)" color="var(--color-highlight)" />
            {restaurant.rating > 0 ? restaurant.rating.toFixed(1) : '—'} ({visibleReviews.length}{' '}
            reviews)
          </div>
        )}
      </div>

      {eligibleOrders.length > 0 ? (
        <form
          onSubmit={handleSubmit}
          data-testid="verified-review-form"
          style={{
            padding: 16,
            borderRadius: 14,
            background: 'var(--color-background-secondary)',
            border: '1px solid var(--color-primary-border)',
            marginBottom: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, color: 'var(--color-primary)', fontSize: 13.5 }}>
            <ShieldCheck size={16} /> Leave a Verified Review for Served Order
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
            <select
              value={activeOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              style={{
                height: 38,
                padding: '0 10px',
                borderRadius: 9,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
              }}
              aria-label="Select served order"
            >
              {eligibleOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.status.toUpperCase()}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Your name"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              style={{
                height: 38,
                padding: '0 12px',
                borderRadius: 9,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
              }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`Rate ${star} stars`}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 4,
                    cursor: 'pointer',
                  }}
                >
                  <Star
                    size={20}
                    fill={star <= rating ? 'var(--color-highlight)' : 'none'}
                    color={star <= rating ? 'var(--color-highlight)' : 'var(--color-text-muted)'}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            required
            placeholder="Share how the dishes and table service were..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 10,
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface)',
              color: 'var(--color-text-primary)',
              resize: 'vertical',
            }}
          />

          <button
            type="submit"
            className="sm-primary-btn"
            style={{ alignSelf: 'flex-start', flex: 'none', height: 38, padding: '0 18px' }}
          >
            <CheckCircle2 size={15} /> Submit Verified Review
          </button>
        </form>
      ) : (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--color-background-secondary)',
            border: '1px solid var(--color-border)',
            fontSize: 12.5,
            color: 'var(--color-text-secondary)',
            marginBottom: 14,
          }}
        >
          Verified review form opens here automatically once an order placed at your table is
          marked <strong>Served</strong> or <strong>Completed</strong>.
        </div>
      )}

      {visibleReviews.length === 0 ? (
        <div
          style={{
            padding: 20,
            borderRadius: 12,
            border: '1px dashed var(--color-border-strong)',
            textAlign: 'center',
            color: 'var(--color-text-muted)',
            fontSize: 13,
          }}
        >
          No verified reviews yet for {restaurant.name}.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {visibleReviews.slice(0, 6).map((rev) => (
            <article
              key={rev.id}
              style={{
                padding: 14,
                borderRadius: 14,
                background: 'var(--color-background-secondary)',
                border: '1px solid var(--color-border)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>{rev.customerName}</strong>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'var(--color-highlight-soft)',
                    color: 'var(--color-highlight)',
                    fontSize: 11.5,
                    fontWeight: 700,
                  }}
                >
                  <Star size={11} fill="var(--color-highlight)" color="var(--color-highlight)" /> {rev.overall.toFixed(1)}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)', marginTop: 2 }}>
                Order {rev.orderNumber} · {rev.date}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--color-text-primary)', lineHeight: 1.5 }}>
                {rev.comment}
              </p>
              {rev.reply && (
                <div
                  style={{
                    marginTop: 8,
                    padding: 8,
                    borderRadius: 8,
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    fontSize: 12,
                  }}
                >
                  <strong>Restaurant Reply:</strong> {rev.reply}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
