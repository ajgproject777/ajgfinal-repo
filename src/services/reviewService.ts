import { DEMO_LATENCY_MS, DEMO_MODE } from '../config';
import { MOCK_RESTAURANTS, RestaurantData } from '../data/mockData';
import { apiClient, unwrapApiResponse } from './apiClient';
import { BackendRestaurantOut, mapBackendRestaurant } from './restaurantService';

export type RecommendationPriority = 'balanced' | 'food' | 'quick_stop' | 'budget';

export interface RecommendationScoreBreakdown {
  food: number;
  service: number;
  ambience: number;
  value: number;
  nrc_emotion: number;
  liwc_trust: number;
  detour_efficiency: number;
  dominant_emotion: string;
}

export interface RecommendationItem {
  restaurant: RestaurantData;
  aiScore: number;
  rank: number;
  isTopPick: boolean;
  scoreBreakdown: RecommendationScoreBreakdown;
}

export interface ReviewItem {
  id: string;
  restaurantId: string;
  userId: string;
  bookingId?: string | null;
  isVerifiedVisit: boolean;
  reviewerName: string;
  rating: number;
  comment: string;
  absaScores: Record<string, number>;
  nrcScore: number;
  liwcScore: number;
  dominantEmotion: string;
  createdAt: string;
}

export interface AspectSummary {
  food: number;
  service: number;
  ambience: number;
  value: number;
  nrcScore: number;
  liwcScore: number;
  dominantEmotion: string;
  rating: number;
  reviewsCount: number;
}

export interface RestaurantReviewsData {
  restaurantId: string;
  restaurantName: string;
  summary: AspectSummary;
  reviews: ReviewItem[];
}

interface BackendRecommendationOut {
  restaurant: BackendRestaurantOut;
  ai_score: number;
  rank: number;
  is_top_pick: boolean;
  score_breakdown: RecommendationScoreBreakdown;
}

interface BackendReviewOut {
  id: string;
  restaurant_id: string;
  user_id: string;
  booking_id?: string | null;
  is_verified_visit?: boolean;
  reviewer_name: string;
  rating: number;
  comment: string;
  absa_scores: Record<string, number>;
  nrc_score: number;
  liwc_score: number;
  dominant_emotion: string;
  created_at: string;
}

interface BackendRestaurantReviewsOut {
  restaurant_id: string;
  restaurant_name: string;
  summary: {
    food: number;
    service: number;
    ambience: number;
    value: number;
    nrc_score: number;
    liwc_score: number;
    dominant_emotion: string;
    rating: number;
    reviews_count: number;
  };
  reviews: BackendReviewOut[];
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function fetchRecommendations(params: {
  priority?: RecommendationPriority;
  cuisine?: string;
  priceRange?: '₹' | '₹₹' | '₹₹₹';
  openOnly?: boolean;
  maxDetourKm?: number;
}): Promise<RecommendationItem[]> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    const filtered = MOCK_RESTAURANTS.filter((r) => {
      if (params.priceRange && r.priceRange !== params.priceRange) return false;
      if (params.openOnly && r.isOpen === false) return false;
      if (params.maxDetourKm !== undefined && r.offRouteKm > params.maxDetourKm) return false;
      return true;
    });
    return filtered.map((r, index) => ({
      restaurant: r,
      aiScore: Math.max(72, 92 - index * 4),
      rank: index + 1,
      isTopPick: index === 0,
      scoreBreakdown: {
        food: 0.78,
        service: 0.74,
        ambience: 0.72,
        value: 0.7,
        nrc_emotion: 0.75,
        liwc_trust: 0.72,
        detour_efficiency: 0.8,
        dominant_emotion: 'joy',
      },
    }));
  }

  const query = new URLSearchParams();
  query.set('priority', params.priority || 'balanced');
  if (params.cuisine?.trim()) query.set('cuisine', params.cuisine.trim());
  if (params.priceRange) query.set('price_range', params.priceRange);
  if (params.openOnly) query.set('open_only', 'true');
  if (params.maxDetourKm !== undefined) {
    query.set('max_detour_km', String(params.maxDetourKm));
  }

  const res = await apiClient.get<BackendRecommendationOut[]>(
    `/api/v1/recommendations?${query.toString()}`,
    { auth: false }
  );
  const rows = unwrapApiResponse(res, 'Could not fetch AI recommendations.');
  return rows.map((row) => ({
    restaurant: mapBackendRestaurant(row.restaurant),
    aiScore: row.ai_score,
    rank: row.rank,
    isTopPick: row.is_top_pick,
    scoreBreakdown: row.score_breakdown,
  }));
}

export async function fetchRestaurantReviews(
  restaurantId: string
): Promise<RestaurantReviewsData> {
  if (DEMO_MODE) {
    await wait(250);
    return {
      restaurantId,
      restaurantName: 'Restaurant',
      summary: {
        food: 0.76,
        service: 0.72,
        ambience: 0.74,
        value: 0.7,
        nrcScore: 0.75,
        liwcScore: 0.71,
        dominantEmotion: 'joy',
        rating: 4.6,
        reviewsCount: 0,
      },
      reviews: [],
    };
  }

  const res = await apiClient.get<BackendRestaurantReviewsOut>(
    `/api/v1/restaurants/${restaurantId}/reviews`,
    { auth: false }
  );
  const data = unwrapApiResponse(res, 'Could not load restaurant reviews.');
  return {
    restaurantId: data.restaurant_id,
    restaurantName: data.restaurant_name,
    summary: {
      food: data.summary.food,
      service: data.summary.service,
      ambience: data.summary.ambience,
      value: data.summary.value,
      nrcScore: data.summary.nrc_score,
      liwcScore: data.summary.liwc_score,
      dominantEmotion: data.summary.dominant_emotion,
      rating: data.summary.rating,
      reviewsCount: data.summary.reviews_count,
    },
    reviews: data.reviews.map((r) => ({
      id: r.id,
      restaurantId: r.restaurant_id,
      userId: r.user_id,
      bookingId: r.booking_id ?? null,
      isVerifiedVisit: r.is_verified_visit ?? Boolean(r.booking_id),
      reviewerName: r.reviewer_name,
      rating: r.rating,
      comment: r.comment,
      absaScores: r.absa_scores || {},
      nrcScore: r.nrc_score,
      liwcScore: r.liwc_score,
      dominantEmotion: r.dominant_emotion,
      createdAt: r.created_at,
    })),
  };
}

export async function submitReview(payload: {
  restaurantId?: string;
  bookingId?: string;
  rating: number;
  comment: string;
}): Promise<ReviewItem> {
  if (DEMO_MODE) {
    await wait(DEMO_LATENCY_MS);
    return {
      id: `demo-rev-${Date.now()}`,
      restaurantId: payload.restaurantId || 'sample-1',
      userId: 'demo-user',
      bookingId: payload.bookingId ?? null,
      isVerifiedVisit: Boolean(payload.bookingId),
      reviewerName: 'Traveller',
      rating: payload.rating,
      comment: payload.comment.trim(),
      absaScores: { food: 0.8, service: 0.8, ambience: 0.75, value: 0.75 },
      nrcScore: 0.85,
      liwcScore: 0.78,
      dominantEmotion: 'joy',
      createdAt: new Date().toISOString(),
    };
  }

  const body: Record<string, unknown> = {
    rating: payload.rating,
    comment: payload.comment.trim(),
  };
  if (payload.bookingId) body.booking_id = payload.bookingId;
  if (payload.restaurantId) body.restaurant_id = payload.restaurantId;

  const res = await apiClient.post<BackendReviewOut>('/api/v1/reviews', body);
  const r = unwrapApiResponse(res, 'Could not submit your review.');
  return {
    id: r.id,
    restaurantId: r.restaurant_id,
    userId: r.user_id,
    bookingId: r.booking_id ?? null,
    isVerifiedVisit: r.is_verified_visit ?? Boolean(r.booking_id),
    reviewerName: r.reviewer_name,
    rating: r.rating,
    comment: r.comment,
    absaScores: r.absa_scores || {},
    nrcScore: r.nrc_score,
    liwcScore: r.liwc_score,
    dominantEmotion: r.dominant_emotion,
    createdAt: r.created_at,
  };
}
