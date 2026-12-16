import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  Pressable,
  Linking,
  Modal,
  Platform,
  TextInput,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchRestaurantById } from '../../services/restaurantService';
import {
  fetchRestaurantReviews,
  RestaurantReviewsData,
  submitReview,
} from '../../services/reviewService';
import {
  fetchRestaurantParking,
  RestaurantParkingSummary,
} from '../../services/parkingService';
import { RestaurantData } from '../../data/mockData';
import { useBooking } from '../../store/bookingContext';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE } from '../../config';

export default function RestaurantDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const restaurantId = id || 'sample-1';
  const [restaurant, setRestaurant] = useState<RestaurantData | undefined>(undefined);
  const [reviewsData, setReviewsData] = useState<RestaurantReviewsData | null>(null);
  const [parkingSummary, setParkingSummary] = useState<RestaurantParkingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const { getCartSummary } = useBooking();

  const refreshDetailsAndReviews = async () => {
    const [restRes, revRes, parkRes] = await Promise.all([
      fetchRestaurantById(restaurantId),
      fetchRestaurantReviews(restaurantId).catch(() => null),
      fetchRestaurantParking(restaurantId).catch(() => null),
    ]);
    setRestaurant(restRes);
    setReviewsData(revRes);
    setParkingSummary(parkRes);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    Promise.all([
      fetchRestaurantById(restaurantId),
      fetchRestaurantReviews(restaurantId).catch(() => null),
      fetchRestaurantParking(restaurantId).catch(() => null),
    ])
      .then(([data, revData, parkData]) => {
        if (active) {
          setRestaurant(data);
          setReviewsData(revData);
          setParkingSummary(parkData);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Could not load restaurant details.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [restaurantId]);

  const openWriteReviewModal = () => {
    setReviewRating(5);
    setReviewComment('');
    setReviewError('');
    setReviewModalVisible(true);
  };

  const handleSubmitWalkInReview = async () => {
    if (!restaurant || submittingReview) return;
    if (reviewComment.trim().length < 5) {
      setReviewError('Please write at least 5 characters sharing your experience.');
      return;
    }

    setSubmittingReview(true);
    setReviewError('');
    try {
      await submitReview({
        restaurantId: restaurant.id,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviewModalVisible(false);
      await refreshDetailsAndReviews();
      Alert.alert('Review Published', 'Thank you! AI Sentiment Insights have been updated.');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const cartSummary = restaurant ? getCartSummary(restaurant.id) : { count: 0, subtotal: 0 };

  if (loading) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={56} color={colors.error} />
        <Text style={styles.errorTitle}>Unable to Load</Text>
        <Text style={styles.errorSubtitle}>{loadError}</Text>
        <Pressable
          style={styles.backButtonCenter}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backButtonCenterText}>Back to Discover</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!restaurant) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={56} color={colors.error} />
        <Text style={styles.errorTitle}>Restaurant Not Found</Text>
        <Text style={styles.errorSubtitle}>The requested restaurant or cafe could not be located.</Text>
        <Pressable
          style={styles.backButtonCenter}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backButtonCenterText}>Back to Discover</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isRestaurantOpen = restaurant.isOpen !== false;

  const handleCall = () => {
    if (restaurant.phone) {
      Linking.openURL(`tel:${restaurant.phone}`).catch(() => {});
    }
  };

  const handleNavigate = () => {
    // Simulated route directions notice
    router.push('/map');
  };

  return (
    <View style={styles.container}>
      {DEMO_MODE && <DemoBanner />}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Hero Image Container */}
        <View style={styles.heroWrapper}>
          <Image source={{ uri: restaurant.imageUri }} style={styles.heroImage} />
          <View style={styles.heroGradient} />

          {/* Top Bar Floating Controls */}
          <View style={styles.heroHeader}>
            <Pressable
              style={styles.circleIconButton}
              onPress={() => router.back()}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={20} color={colors.foreground} />
            </Pressable>

            {DEMO_MODE && (
              <View style={styles.heroHeaderRight}>
                <View style={styles.samplePill}>
                  <Text style={styles.samplePillText}>SIMULATED DATA</Text>
                </View>
              </View>
            )}
          </View>

          {/* Detour Badge Overlay */}
          <View style={styles.detourFloatingBadge}>
            <Ionicons name="git-branch" size={14} color="#FCD34D" />
            <Text style={styles.detourFloatingText}>
              {restaurant.offRouteKm} km from route ({restaurant.detourMinutes} min detour)
            </Text>
          </View>
        </View>

        {/* Content Body */}
        <View style={styles.body}>
          {/* Title & Rating */}
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{restaurant.name}</Text>
              <Text style={styles.tagline}>{restaurant.tagline}</Text>
            </View>
          </View>

          {/* Meta Badges Row */}
          <View style={styles.metaRow}>
            <View style={styles.ratingBadge}>
              <Ionicons name="star" size={13} color="#FCD34D" />
              <Text style={styles.ratingNumber}>{restaurant.rating}</Text>
              <Text style={styles.reviewsCount}>({restaurant.reviewsCount})</Text>
            </View>

            <View style={styles.metaDivider} />
            <Text style={styles.cuisineText}>{restaurant.cuisine}</Text>

            <View style={styles.metaDivider} />
            <Text style={styles.priceRangeText}>{restaurant.priceRange}</Text>

            <View style={styles.metaDivider} />
            <View style={styles.openPill}>
              <View
                style={[
                  styles.openDot,
                  !isRestaurantOpen && { backgroundColor: colors.error },
                ]}
              />
              <Text
                style={[
                  styles.openText,
                  !isRestaurantOpen && { color: colors.error },
                ]}
              >
                {isRestaurantOpen ? 'Open Now' : 'Closed'}
              </Text>
            </View>
          </View>

          {parkingSummary && parkingSummary.totalSlots > 0 && (
            <View style={styles.parkingBanner}>
              <Ionicons
                name="car-outline"
                size={16}
                color={parkingSummary.vacantSlots > 0 ? colors.success : colors.error}
              />
              <Text style={styles.parkingBannerText}>
                {parkingSummary.vacantSlots > 0
                  ? `Live Parking: ${parkingSummary.vacantSlots}/${parkingSummary.totalSlots} slots vacant (Reserve after booking confirmation)`
                  : `Parking Full (${parkingSummary.occupiedSlots} occupied, ${parkingSummary.reservedSlots} reserved)`}
              </Text>
            </View>
          )}

          {/* Corridor & Address Card */}
          <View style={styles.cardInfo}>
            <View style={styles.infoLine}>
              <Ionicons name="navigate-outline" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>{DEMO_MODE ? 'Travel Route' : 'City'}</Text>
                <Text style={styles.infoValue}>
                  {DEMO_MODE
                    ? `${restaurant.routeCorridor} · ${restaurant.routeKmMark} km`
                    : restaurant.city || restaurant.routeCorridor}
                </Text>
              </View>
            </View>

            <View style={styles.cardSeparator} />

            <View style={styles.infoLine}>
              <Ionicons name="location-outline" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Address</Text>
                <Text style={styles.infoValue}>{restaurant.address}</Text>
              </View>
            </View>

            <View style={styles.cardSeparator} />

            <View style={styles.infoLine}>
              <Ionicons name="time-outline" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Operating Hours</Text>
                <Text style={styles.infoValue}>{restaurant.openingHours}</Text>
              </View>
            </View>

            <View style={styles.quickActionRow}>
              <Pressable
                style={styles.quickActionButton}
                onPress={handleCall}
                accessibilityRole="button"
                accessibilityLabel="Call restaurant"
              >
                <Ionicons name="call-outline" size={16} color={colors.brandPrimary} />
                <Text style={styles.quickActionText}>Call</Text>
              </Pressable>

              <Pressable
                style={styles.quickActionButton}
                onPress={handleNavigate}
                accessibilityRole="button"
                accessibilityLabel="View on route map"
              >
                <Ionicons name="map-outline" size={16} color={colors.brandPrimary} />
                <Text style={styles.quickActionText}>Route Map</Text>
              </Pressable>
            </View>
          </View>

          {/* About Section */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>About This Place</Text>
            <Text style={styles.descriptionText}>{restaurant.description}</Text>
          </View>

          {/* Amenities & Traveller Comforts */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Traveller Amenities</Text>
            <View style={styles.amenitiesWrap}>
              {restaurant.amenities.map((item, idx) => (
                <View key={idx} style={styles.amenityChip}>
                  <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                  <Text style={styles.amenityText}>{item}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Popular Dishes */}
          {restaurant.popularDishes.length > 0 && (
            <View style={styles.section}>
              <View style={styles.dishesHeaderRow}>
                <Text style={styles.sectionHeader}>Signature Dishes</Text>
                <Pressable
                  onPress={() => router.push(`/restaurant/${restaurant.id}/menu`)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="View full menu"
                >
                  <Text style={styles.viewFullMenuLink}>Full Menu →</Text>
                </Pressable>
              </View>
              <View style={styles.dishesGrid}>
                {restaurant.popularDishes.map((dish, idx) => (
                  <View key={idx} style={styles.dishPill}>
                    <Ionicons name="restaurant-outline" size={14} color={colors.brandSecondary} />
                    <Text style={styles.dishPillText}>{dish}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* AI Sentiment Insights Card */}
          {reviewsData && (
            <View style={styles.aiInsightsCard}>
              <View style={styles.aiInsightsHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="sparkles" size={16} color={colors.brandPrimary} />
                  <Text style={styles.sectionHeader}>AI Sentiment Insights</Text>
                </View>
                <View style={styles.emotionTag}>
                  <Text style={styles.emotionTagText}>
                    {reviewsData.summary.dominantEmotion.toUpperCase()}
                  </Text>
                </View>
              </View>

              {(
                [
                  { label: 'Food', value: reviewsData.summary.food, color: '#FF6B35' },
                  { label: 'Service', value: reviewsData.summary.service, color: '#6EE7B7' },
                  { label: 'Ambience', value: reviewsData.summary.ambience, color: '#7BD0FF' },
                  { label: 'Value', value: reviewsData.summary.value, color: '#FCD34D' },
                ] as const
              ).map((metric) => {
                const pct = Math.round(metric.value * 100);
                return (
                  <View key={metric.label} style={styles.aspectBarRow}>
                    <View style={styles.aspectBarLabelRow}>
                      <Text style={styles.aspectBarLabel}>{metric.label}</Text>
                      <Text style={[styles.aspectBarPct, { color: metric.color }]}>{pct}%</Text>
                    </View>
                    <View style={styles.aspectBarTrack}>
                      <View
                        style={[
                          styles.aspectBarFill,
                          { width: `${pct}%`, backgroundColor: metric.color },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Verified & Diner Reviews (always visible with Write a Review) */}
          <View style={styles.section}>
            <View style={styles.dishesHeaderRow}>
              <Text style={styles.sectionHeader}>
                Verified & Diner Reviews ({reviewsData?.reviews.length ?? 0})
              </Text>
              <Pressable
                style={styles.writeReviewBtn}
                onPress={openWriteReviewModal}
                accessibilityRole="button"
                accessibilityLabel="Write a review"
              >
                <Ionicons name="create-outline" size={14} color={colors.onBrand} />
                <Text style={styles.writeReviewBtnText}>Write a Review</Text>
              </Pressable>
            </View>

            {!reviewsData || reviewsData.reviews.length === 0 ? (
              <View style={styles.emptyReviewsBox}>
                <Text style={styles.emptyReviewsText}>
                  No reviews yet. Be the first diner to share your experience!
                </Text>
              </View>
            ) : (
              reviewsData.reviews.map((rev) => (
                <View key={rev.id} style={styles.reviewCard}>
                  <View style={styles.reviewTopRow}>
                    <View style={styles.reviewerNameWrap}>
                      <Text style={styles.reviewerName}>{rev.reviewerName}</Text>
                      <View
                        style={[
                          styles.visitBadge,
                          rev.isVerifiedVisit ? styles.visitBadgeVerified : styles.visitBadgeDiner,
                        ]}
                      >
                        <Text
                          style={[
                            styles.visitBadgeText,
                            rev.isVerifiedVisit ? styles.visitBadgeTextVerified : styles.visitBadgeTextDiner,
                          ]}
                        >
                          {rev.isVerifiedVisit ? 'Verified Visit ✓' : 'Diner Review'}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.reviewRatingPill}>
                      <Ionicons name="star" size={12} color="#FCD34D" />
                      <Text style={styles.reviewRatingText}>{rev.rating}.0</Text>
                    </View>
                  </View>
                  <Text style={styles.reviewDate}>
                    {rev.createdAt ? rev.createdAt.slice(0, 10) : ''} · Emotion: {rev.dominantEmotion}
                  </Text>
                  <Text style={styles.reviewComment}>{rev.comment}</Text>
                </View>
              ))
            )}
          </View>

          {/* Sample Mode Notice */}
          {DEMO_MODE && (
            <View style={styles.noticeBox}>
              <Ionicons name="information-circle-outline" size={18} color={colors.warningText} />
              <Text style={styles.noticeText}>
                Presentation Prototype: Real-time kitchen slot holds and GPS geofence arrival notifications connect in a later phase.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Persistent Bottom Floating Action Bar */}
      <View style={styles.bottomBar}>
        <Pressable
          style={styles.menuButton}
          onPress={() => router.push(`/restaurant/${restaurant.id}/menu`)}
          accessibilityRole="button"
          accessibilityLabel="Open digital menu"
        >
          <Ionicons name="book-outline" size={18} color={colors.brandPrimary} />
          <Text style={styles.menuButtonText}>
            {cartSummary.count > 0 ? `Menu (${cartSummary.count})` : 'Digital Menu'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.bookButton, !isRestaurantOpen && { opacity: 0.5 }]}
          disabled={!isRestaurantOpen}
          onPress={() => router.push(`/reservation/${restaurant.id}`)}
          accessibilityRole="button"
          accessibilityLabel="Reserve table"
        >
          <Text style={styles.bookButtonText}>
            {isRestaurantOpen ? 'Reserve Table' : 'Currently Closed'}
          </Text>
          {isRestaurantOpen && <Ionicons name="arrow-forward" size={16} color={colors.onBrand} />}
        </Pressable>
      </View>

      {/* Write a Review Modal */}
      <Modal
        visible={reviewModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReviewModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Review {restaurant.name}</Text>
            <Text style={styles.modalSubtitle}>
              Visited as a walk-in diner? Rate your meal and help travellers discover great stops.
            </Text>

            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  onPress={() => setReviewRating(star)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Rate ${star} stars`}
                >
                  <Ionicons
                    name={star <= reviewRating ? 'star' : 'star-outline'}
                    size={30}
                    color={star <= reviewRating ? '#FCD34D' : colors.mutedForeground}
                  />
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.reviewInput}
              value={reviewComment}
              onChangeText={(v) => {
                setReviewComment(v);
                setReviewError('');
              }}
              placeholder="Share feedback on food quality, service speed, ambience, and value..."
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={1000}
            />

            {!!reviewError && <Text style={styles.reviewErrorText}>{reviewError}</Text>}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setReviewModalVisible(false)}
                disabled={submittingReview}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalSubmitBtn, submittingReview && { opacity: 0.6 }]}
                onPress={() => void handleSubmitWalkInReview()}
                disabled={submittingReview}
              >
                <Text style={styles.modalSubmitText}>
                  {submittingReview ? 'Submitting…' : 'Submit Review'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingBottom: 110,
  },
  heroWrapper: {
    width: '100%',
    height: 260,
    position: 'relative',
    backgroundColor: colors.surfaceLowest,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroGradient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(14, 13, 12, 0.45)',
  },
  heroHeader: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 36,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  circleIconButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(21, 24, 29, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  heroHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  samplePill: {
    backgroundColor: 'rgba(245, 158, 11, 0.25)',
    borderWidth: 1,
    borderColor: colors.warningBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  samplePillText: {
    color: colors.warningText,
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    letterSpacing: 0.5,
  },
  detourFloatingBadge: {
    position: 'absolute',
    bottom: spacing.md,
    left: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(21, 24, 29, 0.92)',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(252, 211, 77, 0.35)',
  },
  detourFloatingText: {
    color: '#FCD34D',
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  body: {
    padding: spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  name: {
    fontSize: typography.fontSize.xxl,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
    letterSpacing: -0.3,
  },
  tagline: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(252, 211, 77, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  ratingNumber: {
    color: '#FCD34D',
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  reviewsCount: {
    color: colors.mutedForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
  },
  metaDivider: {
    width: 3,
    height: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.mutedForeground,
  },
  cuisineText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.medium,
  },
  priceRangeText: {
    color: colors.brandSecondary,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
  },
  openPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  openDot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
  },
  openText: {
    color: colors.success,
    fontSize: 11,
    fontFamily: typography.fontFamily.semiBold,
  },
  cardInfo: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  infoLabel: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
    color: colors.mutedForeground,
  },
  infoValue: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.foreground,
    marginTop: 1,
  },
  cardSeparator: {
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: 4,
  },
  quickActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMid,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  quickActionText: {
    color: colors.foreground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  section: {
    marginTop: spacing.xl,
  },
  sectionHeader: {
    fontSize: typography.fontSize.md,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
    marginBottom: spacing.sm,
  },
  descriptionText: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
    lineHeight: 21,
  },
  amenitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  amenityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  amenityText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
  },
  dishesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  viewFullMenuLink: {
    color: colors.brandPrimary,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  dishesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  dishPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  dishPillText: {
    color: colors.foreground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    padding: spacing.md,
    marginTop: spacing.xl,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.warningText,
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceLow,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.md,
  },
  menuButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMid,
    paddingVertical: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  menuButtonText: {
    color: colors.foreground,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
  },
  bookButton: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: radius.pill,
  },
  bookButtonText: {
    color: colors.onBrand,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  errorTitle: {
    fontSize: typography.fontSize.xl,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
    marginTop: spacing.md,
  },
  errorSubtitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  backButtonCenter: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  backButtonCenterText: {
    color: colors.onBrand,
    fontFamily: typography.fontFamily.bold,
    fontSize: typography.fontSize.sm,
  },
  aiInsightsCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  aiInsightsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  emotionTag: {
    backgroundColor: 'rgba(123, 208, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(123, 208, 255, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  emotionTagText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.partnerAccent,
    letterSpacing: 0.5,
  },
  aspectBarRow: {
    gap: 4,
  },
  aspectBarLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aspectBarLabel: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.secondaryForeground,
  },
  aspectBarPct: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  aspectBarTrack: {
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMid,
    overflow: 'hidden',
  },
  aspectBarFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  emptyReviewsBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  emptyReviewsText: {
    fontSize: typography.fontSize.xs,
    color: colors.mutedForeground,
  },
  reviewCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    gap: 4,
  },
  reviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  reviewerNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  reviewerName: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  visitBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  visitBadgeVerified: {
    backgroundColor: 'rgba(110, 231, 183, 0.14)',
    borderColor: 'rgba(110, 231, 183, 0.35)',
  },
  visitBadgeDiner: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderColor: colors.borderSubtle,
  },
  visitBadgeText: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
  },
  visitBadgeTextVerified: {
    color: colors.success,
  },
  visitBadgeTextDiner: {
    color: colors.secondaryForeground,
  },
  writeReviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  writeReviewBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.onBrand,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  modalTitle: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  modalSubtitle: {
    fontSize: typography.fontSize.xs,
    color: colors.mutedForeground,
    lineHeight: 17,
  },
  starRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: spacing.sm,
  },
  reviewInput: {
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    color: colors.foreground,
    padding: spacing.md,
    minHeight: 90,
    textAlignVertical: 'top',
    fontSize: typography.fontSize.sm,
  },
  reviewErrorText: {
    color: colors.error,
    fontSize: typography.fontSize.xs,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: spacing.xs,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  modalCancelText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  modalSubmitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.brandPrimary,
  },
  modalSubmitText: {
    color: colors.onBrand,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  reviewRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(252, 211, 77, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  reviewRatingText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: '#FCD34D',
  },
  reviewDate: {
    fontSize: 10,
    color: colors.mutedForeground,
  },
  reviewComment: {
    fontSize: typography.fontSize.xs,
    color: colors.secondaryForeground,
    lineHeight: 18,
    marginTop: 2,
  },
  parkingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.22)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    marginBottom: spacing.md,
  },
  parkingBannerText: {
    flex: 1,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
    color: colors.foreground,
  },
});
