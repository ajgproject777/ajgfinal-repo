import { apiClient, unwrapApiResponse } from './apiClient';

export interface OwnerReviewItem {
  id: string;
  restaurant_id: string;
  user_id: string;
  booking_id: string | null;
  is_verified_visit: boolean;
  reviewer_name: string;
  rating: number;
  comment: string;
  absa_scores: {
    food?: number;
    service?: number;
    ambience?: number;
    value?: number;
  };
  nrc_score: number;
  liwc_score: number;
  dominant_emotion: string;
  created_at: string;
}

export interface OwnerReviewsSummary {
  food: number;
  service: number;
  ambience: number;
  value: number;
  nrc_score: number;
  liwc_score: number;
  dominant_emotion: string;
  rating: number;
  reviews_count: number;
}

export interface OwnerRestaurantReviewsResponse {
  restaurant_id: string;
  restaurant_name: string;
  summary: OwnerReviewsSummary;
  reviews: OwnerReviewItem[];
}

export async function fetchOwnerReviews(
  restaurantId?: string | null
): Promise<OwnerRestaurantReviewsResponse> {
  const query = restaurantId ? `?restaurant_id=${encodeURIComponent(restaurantId)}` : '';
  const res = await apiClient.get<OwnerRestaurantReviewsResponse>(
    `/api/v1/owner/reviews${query}`
  );
  return unwrapApiResponse(res, 'Failed to load reviews and AI sentiment insights.');
}
