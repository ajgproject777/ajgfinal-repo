import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Star,
  Heart,
  ShieldCheck,
  RefreshCw,
  MessageSquare,
  AlertCircle,
} from 'lucide-react';
import { useDashboard } from '../store/DashboardContext';
import {
  fetchOwnerReviews,
  type OwnerRestaurantReviewsResponse,
} from '../services/reviewService';
import { formatDateTime } from '../utils/formatters';

export const ReviewsPage: React.FC = () => {
  const { state } = useDashboard();
  const restaurantId = state.selectedRestaurantId;

  const [data, setData] = useState<OwnerRestaurantReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    if (!restaurantId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOwnerReviews(restaurantId);
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load reviews & AI insights.'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  if (loading && !data) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Loading AI sentiment insights & customer reviews…
      </div>
    );
  }

  const summary = data?.summary;
  const reviews = data?.reviews ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={19} color="var(--brand-orange)" />
            <span>Reviews & AI Sentiment Insights</span>
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Aspect-Based Sentiment Analysis (ABSA), NRC Emotion Lexicon, and LIWC linguistic trust signals for{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {data?.restaurant_name || state.profile?.name || 'your venue'}
            </strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReviews()}
          disabled={loading}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.5rem 0.95rem',
            borderRadius: 8,
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: loading ? 'wait' : 'pointer',
          }}
        >
          <RefreshCw size={14} />
          <span>{loading ? 'Refreshing…' : 'Refresh Insights'}</span>
        </button>
      </div>

      {error && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.8rem 1rem',
            borderRadius: 10,
            backgroundColor: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.3)',
            color: '#EF4444',
            fontSize: '0.84rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <>
          {/* Top Summary Metric Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '1rem',
            }}
          >
            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 12,
                padding: '1.15rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600 }}>
                <Star size={14} color="#FCD34D" /> Average Rating
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.25rem', color: '#FCD34D' }}>
                ★ {summary.rating.toFixed(1)}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {summary.reviews_count} verified review{summary.reviews_count === 1 ? '' : 's'}
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 12,
                padding: '1.15rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600 }}>
                <Heart size={14} color="var(--brand-orange)" /> Dominant Emotion (NRC)
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '0.25rem', textTransform: 'capitalize', color: 'var(--brand-orange)' }}>
                {summary.dominant_emotion}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                NRC Positive Score: {Math.round(summary.nrc_score * 100)}%
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 12,
                padding: '1.15rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600 }}>
                <ShieldCheck size={14} color="#10B981" /> LIWC Linguistic Trust
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.25rem', color: '#10B981' }}>
                {Math.round(summary.liwc_score * 100)}%
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Affect, certainty & dining engagement
              </div>
            </div>
          </div>

          {/* ABSA Aspect Breakdown Card */}
          <div
            style={{
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 12,
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
              Aspect-Based Sentiment Breakdown (ABSA)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '1rem',
              }}
            >
              {(
                [
                  { label: 'Food Quality & Taste', value: summary.food, color: '#EE6C4D' },
                  { label: 'Service Speed & Staff', value: summary.service, color: '#10B981' },
                  { label: 'Ambience & Hygiene', value: summary.ambience, color: '#7BD0FF' },
                  { label: 'Value for Money', value: summary.value, color: '#F59E0B' },
                ] as const
              ).map((aspect) => {
                const pct = Math.round(aspect.value * 100);
                return (
                  <div
                    key={aspect.label}
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderRadius: 10,
                      padding: '0.9rem 1rem',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.82rem' }}>
                      <span style={{ fontWeight: 600 }}>{aspect.label}</span>
                      <span style={{ fontWeight: 800, color: aspect.color }}>{pct}%</span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        backgroundColor: 'rgba(255,255,255,0.06)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 999,
                          backgroundColor: aspect.color,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Verified Customer Reviews List */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 12,
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700 }}>
          <MessageSquare size={17} color="#7BD0FF" />
          <span>Customer Reviews ({reviews.length})</span>
        </div>

        {reviews.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No verified customer reviews submitted yet for this listing.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {reviews.map((rev) => (
              <div
                key={rev.id}
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 10,
                  padding: '1rem 1.15rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{rev.reviewer_name}</span>
                    <span
                      style={{
                        padding: '0.15rem 0.5rem',
                        borderRadius: 999,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        backgroundColor: rev.is_verified_visit
                          ? 'rgba(16,185,129,0.12)'
                          : 'rgba(255,255,255,0.06)',
                        color: rev.is_verified_visit ? '#10B981' : 'var(--text-secondary)',
                        border: rev.is_verified_visit
                          ? '1px solid rgba(16,185,129,0.3)'
                          : '1px solid var(--border-color)',
                      }}
                    >
                      {rev.is_verified_visit ? 'Verified Visit ✓' : 'Walk-In Diner'}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {formatDateTime(rev.created_at)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: 999,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        textTransform: 'capitalize',
                        backgroundColor: 'rgba(123,208,255,0.12)',
                        color: '#7BD0FF',
                        border: '1px solid rgba(123,208,255,0.28)',
                      }}
                    >
                      {rev.dominant_emotion}
                    </span>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: 6,
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        backgroundColor: 'rgba(252,211,77,0.12)',
                        color: '#FCD34D',
                      }}
                    >
                      ★ {rev.rating}.0
                    </span>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {rev.comment}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.15rem' }}>
                  {(['food', 'service', 'ambience', 'value'] as const).map((aspect) => (
                    <span
                      key={aspect}
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--text-muted)',
                        backgroundColor: 'var(--bg-secondary)',
                        padding: '0.15rem 0.5rem',
                        borderRadius: 4,
                        border: '1px solid var(--border-color)',
                        textTransform: 'capitalize',
                      }}
                    >
                      {aspect}: {Math.round((rev.absa_scores[aspect] ?? 0.5) * 100)}%
                    </span>
                  ))}
                  <span
                    style={{
                      fontSize: '0.7rem',
                      color: '#10B981',
                      backgroundColor: 'rgba(16,185,129,0.08)',
                      padding: '0.15rem 0.5rem',
                      borderRadius: 4,
                    }}
                  >
                    LIWC: {Math.round(rev.liwc_score * 100)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
