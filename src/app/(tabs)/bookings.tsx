import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Alert,
  Modal,
  RefreshControl,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useBooking } from '../../store/bookingContext';
import { submitReview } from '../../services/reviewService';
import {
  fetchRestaurantParking,
  reserveBookingParking,
  type RestaurantParkingSummary,
} from '../../services/parkingService';
import { Booking } from '../../data/mockData';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE } from '../../config';

type FilterTab = 'upcoming' | 'history';

export default function BookingsTabRoute() {
  const {
    bookings,
    bookingsLoading,
    bookingsError,
    refreshBookings,
    cancelBooking,
    markBookingReviewed,
    assignBookingParkingSlot,
  } = useBooking();
  const [activeTab, setActiveTab] = useState<FilterTab>('upcoming');
  const [parkingByRestaurant, setParkingByRestaurant] = useState<
    Record<string, RestaurantParkingSummary>
  >({});
  const [reservingParkingId, setReservingParkingId] = useState<string | null>(null);

  useEffect(() => {
    const confirmedRestIds = Array.from(
      new Set(
        bookings
          .filter((b) => b.status === 'confirmed' && !b.parkingSlotCode)
          .map((b) => b.restaurantId)
      )
    );
    if (confirmedRestIds.length === 0) return;

    let active = true;
    Promise.all(
      confirmedRestIds.map((rid) =>
        fetchRestaurantParking(rid)
          .then((summary) => [rid, summary] as const)
          .catch(() => null)
      )
    ).then((entries) => {
      if (!active) return;
      const next: Record<string, RestaurantParkingSummary> = {};
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1];
      }
      if (Object.keys(next).length > 0) {
        setParkingByRestaurant((prev) => ({ ...prev, ...next }));
      }
    });
    return () => {
      active = false;
    };
  }, [bookings]);

  const handleReserveParking = async (booking: Booking) => {
    if (reservingParkingId) return;
    setReservingParkingId(booking.id);
    try {
      const slot = await reserveBookingParking(booking.id);
      assignBookingParkingSlot(booking.id, slot.slotCode);
      Alert.alert(
        'Parking Reserved',
        `Slot ${slot.slotCode} is reserved for booking ${booking.bookingRef || booking.id}.`
      );
      void refreshBookings();
    } catch (err) {
      Alert.alert(
        'Parking Eligibility Window',
        err instanceof Error ? err.message : 'Unable to reserve parking right now.'
      );
    } finally {
      setReservingParkingId(null);
    }
  };

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<Booking | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const openReviewModal = (booking: Booking) => {
    setReviewTarget(booking);
    setReviewRating(5);
    setReviewComment('');
    setReviewError('');
  };

  const handleSubmitReview = async () => {
    if (!reviewTarget || submittingReview) return;
    if (reviewComment.trim().length < 5) {
      setReviewError('Please write at least 5 characters sharing your experience.');
      return;
    }

    setSubmittingReview(true);
    setReviewError('');
    try {
      await submitReview({
        bookingId: reviewTarget.id,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      markBookingReviewed(reviewTarget.id);
      setReviewTarget(null);
      Alert.alert('Thank You!', 'Your verified review has been published and analyzed.');
      void refreshBookings();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const upcomingBookings = bookings.filter(
    (b) => b.status === 'pending' || b.status === 'confirmed'
  );
  const pastBookings = bookings.filter(
    (b) => b.status === 'completed' || b.status === 'cancelled' || b.status === 'rejected'
  );

  const displayList = activeTab === 'upcoming' ? upcomingBookings : pastBookings;

  const handleCancel = (booking: Booking) => {
    const refLabel = booking.bookingRef || booking.id;
    Alert.alert(
      'Cancel Reservation?',
      `Are you sure you want to cancel your table reservation at ${booking.restaurantName} (${refLabel})?`,
      [
        { text: 'Keep Reservation', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelBooking(booking.id);
            } catch (err) {
              Alert.alert(
                'Cancellation Failed',
                err instanceof Error ? err.message : 'Could not cancel booking.'
              );
            }
          },
        },
      ]
    );
  };

  const getStatusBadge = (status: Booking['status']) => {
    switch (status) {
      case 'pending':
        return (
          <View style={[styles.statusBadge, styles.statusBadgePending]}>
            <View style={styles.statusDotAmber} />
            <Text style={styles.statusTextPending}>Pending</Text>
          </View>
        );
      case 'confirmed':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeConfirmed]}>
            <View style={styles.statusDotGreen} />
            <Text style={styles.statusTextConfirmed}>Confirmed</Text>
          </View>
        );
      case 'completed':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeCompleted]}>
            <Ionicons name="checkmark-done" size={12} color={colors.mutedForeground} />
            <Text style={styles.statusTextCompleted}>Completed</Text>
          </View>
        );
      case 'rejected':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeCancelled]}>
            <Ionicons name="ban-outline" size={12} color={colors.error} />
            <Text style={styles.statusTextCancelled}>Rejected</Text>
          </View>
        );
      case 'cancelled':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeCancelled]}>
            <Ionicons name="close-circle" size={12} color={colors.error} />
            <Text style={styles.statusTextCancelled}>Cancelled</Text>
          </View>
        );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}

      {/* Screen Title Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>My Reservations</Text>
          <Text style={styles.subtitle}>Route Bookings & Pre-Orders</Text>
        </View>

        <View style={styles.liveBadge}>
          <Text style={styles.liveBadgeText}>{bookings.length} TOTAL</Text>
        </View>
      </View>

      {/* Segmented Filter Control */}
      <View style={styles.segmentContainer}>
        <Pressable
          style={[
            styles.segmentBtn,
            activeTab === 'upcoming' && styles.segmentBtnActive,
          ]}
          onPress={() => setActiveTab('upcoming')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'upcoming' }}
          accessibilityLabel="Upcoming bookings tab"
        >
          <Text
            style={[
              styles.segmentText,
              activeTab === 'upcoming' && styles.segmentTextActive,
            ]}
          >
            Upcoming ({upcomingBookings.length})
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.segmentBtn,
            activeTab === 'history' && styles.segmentBtnActive,
          ]}
          onPress={() => setActiveTab('history')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'history' }}
          accessibilityLabel="Past and cancelled bookings tab"
        >
          <Text
            style={[
              styles.segmentText,
              activeTab === 'history' && styles.segmentTextActive,
            ]}
          >
            History ({pastBookings.length})
          </Text>
        </Pressable>
      </View>

      {/* Bookings List */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          !DEMO_MODE ? (
            <RefreshControl
              refreshing={bookingsLoading}
              onRefresh={refreshBookings}
              tintColor={colors.brandPrimary}
            />
          ) : undefined
        }
      >
        {!!bookingsError && (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Text style={styles.errorBannerText}>{bookingsError}</Text>
            <Pressable onPress={refreshBookings}>
              <Text style={styles.retryLink}>Retry</Text>
            </Pressable>
          </View>
        )}

        {bookingsLoading && bookings.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.brandPrimary} />
        ) : displayList.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons
                name={activeTab === 'upcoming' ? 'calendar-outline' : 'time-outline'}
                size={40}
                color={colors.brandPrimary}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === 'upcoming'
                ? 'No Upcoming Reservations'
                : 'No Past Reservations'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'upcoming'
                ? 'When you reserve a table along your travel route, it will appear here with ETA arrival countdowns.'
                : 'Completed and cancelled bookings will be archived here.'}
            </Text>
            {activeTab === 'upcoming' && (
              <Pressable
                style={styles.findRestaurantsBtn}
                onPress={() => router.push('/home')}
                accessibilityRole="button"
                accessibilityLabel="Find restaurants along route"
              >
                <Ionicons name="compass-outline" size={18} color={colors.onBrand} />
                <Text style={styles.findRestaurantsBtnText}>Find Restaurants on Route</Text>
              </Pressable>
            )}
          </View>
        ) : (
          displayList.map((booking) => (
            <View key={booking.id} style={styles.bookingCard}>
              {/* Card Header: Ref code & Status */}
              <View style={styles.cardHeader}>
                <View style={styles.refCodeWrapper}>
                  <Text style={styles.refCode}>{booking.bookingRef || booking.id}</Text>
                  {booking.isSimulated && <Text style={styles.refSimulated}>SIMULATED</Text>}
                </View>
                {getStatusBadge(booking.status)}
              </View>

              <View style={styles.divider} />

              {/* Restaurant Meta */}
              <Pressable
                style={styles.restaurantRow}
                onPress={() => router.push(`/restaurant/${booking.restaurantId}`)}
                accessibilityRole="button"
                accessibilityLabel={`View details for ${booking.restaurantName}`}
              >
                <Image source={{ uri: booking.restaurantImage }} style={styles.restaurantThumb} />
                <View style={styles.restaurantInfo}>
                  <Text style={styles.restaurantName} numberOfLines={1}>
                    {booking.restaurantName}
                  </Text>
                  <Text style={styles.restaurantCuisine}>{booking.cuisine}</Text>
                  <Text style={styles.restaurantAddress} numberOfLines={1}>
                    {booking.address}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
              </Pressable>

              <View style={styles.divider} />

              {/* Time, Guests, Food Pre-orders Row */}
              <View style={styles.metaGrid}>
                <View style={styles.metaItem}>
                  <Ionicons name="calendar-outline" size={14} color={colors.brandPrimary} />
                  <Text style={styles.metaItemText}>
                    {booking.date} · {booking.time}
                  </Text>
                </View>

                <View style={styles.metaItem}>
                  <Ionicons name="people-outline" size={14} color={colors.brandPrimary} />
                  <Text style={styles.metaItemText}>
                    {booking.guests} {booking.guests === 1 ? 'Guest' : 'Guests'}
                  </Text>
                </View>

                {booking.items.length > 0 && (
                  <View style={styles.metaItem}>
                    <Ionicons name="fast-food-outline" size={14} color={colors.brandSecondary} />
                    <Text style={styles.metaItemText}>
                      {booking.items.reduce((acc, ci) => acc + ci.quantity, 0)} dishes pre-ordered (₹{booking.totalAmount})
                    </Text>
                  </View>
                )}
              </View>

              {/* Pre-order dishes preview pills */}
              {booking.items.length > 0 && (
                <View style={styles.itemsPillsWrap}>
                  {booking.items.map((ci) => (
                    <View key={ci.menuItem.id} style={styles.itemPill}>
                      <Text style={styles.itemPillText}>
                        {ci.quantity}x {ci.menuItem.name}
                      </Text>
                    </View>
                  ))}
                  {!!booking.orderStatus && (
                    <View style={[styles.itemPill, { borderColor: colors.brandPrimary }]}>
                      <Text style={[styles.itemPillText, { color: colors.brandSecondary }]}>
                        Kitchen: {booking.orderStatus}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {!!booking.rejectionReason && (
                <Text style={styles.rejectionNote}>
                  Reason: {booking.rejectionReason}
                </Text>
              )}

              {/* Parking Status & Reservation for Confirmed Bookings */}
              {booking.status === 'confirmed' && (
                <View style={styles.parkingStrip}>
                  {booking.parkingSlotCode ? (
                    <View style={styles.parkingReservedPill}>
                      <Ionicons name="car" size={14} color={colors.success} />
                      <Text style={styles.parkingReservedText}>
                        Parking Reserved: Slot {booking.parkingSlotCode}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.parkingReserveRow}>
                      <View style={styles.parkingCountWrap}>
                        <Ionicons name="car-outline" size={14} color={colors.secondaryForeground} />
                        <Text style={styles.parkingCountText}>
                          {parkingByRestaurant[booking.restaurantId]
                            ? `${parkingByRestaurant[booking.restaurantId].vacantSlots} / ${parkingByRestaurant[booking.restaurantId].totalSlots} Vacant`
                            : 'Check parking window'}
                        </Text>
                      </View>
                      <Pressable
                        disabled={reservingParkingId === booking.id}
                        style={[
                          styles.parkingReserveBtn,
                          reservingParkingId === booking.id && { opacity: 0.6 },
                        ]}
                        onPress={() => void handleReserveParking(booking)}
                        accessibilityRole="button"
                        accessibilityLabel="Reserve parking slot"
                      >
                        <Text style={styles.parkingReserveBtnText}>
                          {reservingParkingId === booking.id
                            ? 'Reserving…'
                            : 'Reserve Parking Slot'}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              )}

              {/* Card Actions */}
              <View style={styles.cardActions}>
                <Pressable
                  style={styles.actionBtnOutline}
                  onPress={() => router.push(`/restaurant/${booking.restaurantId}`)}
                  accessibilityRole="button"
                  accessibilityLabel="View restaurant menu"
                >
                  <Ionicons name="restaurant-outline" size={15} color={colors.foreground} />
                  <Text style={styles.actionBtnOutlineText}>Restaurant</Text>
                </Pressable>

                <Pressable
                  style={styles.actionBtnOutline}
                  onPress={() => router.push('/map')}
                  accessibilityRole="button"
                  accessibilityLabel="View on route map"
                >
                  <Ionicons name="map-outline" size={15} color={colors.brandPrimary} />
                  <Text style={[styles.actionBtnOutlineText, { color: colors.brandPrimary }]}>Route</Text>
                </Pressable>

                {(booking.status === 'pending' || booking.status === 'confirmed') && (
                  <Pressable
                    style={styles.cancelBtn}
                    onPress={() => handleCancel(booking)}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel reservation"
                  >
                    <Ionicons name="trash-outline" size={15} color={colors.error} />
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </Pressable>
                )}

                {booking.status === 'completed' && (
                  booking.hasReview ? (
                    <View style={styles.reviewedBadge}>
                      <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                      <Text style={styles.reviewedBadgeText}>Reviewed ✓</Text>
                    </View>
                  ) : (
                    <Pressable
                      style={styles.reviewBtn}
                      onPress={() => openReviewModal(booking)}
                      accessibilityRole="button"
                      accessibilityLabel="Rate and review booking"
                    >
                      <Ionicons name="star-outline" size={14} color={colors.onBrand} />
                      <Text style={styles.reviewBtnText}>Rate & Review</Text>
                    </Pressable>
                  )
                )}
              </View>
            </View>
          ))
        )}

        {/* Demo Notice */}
        {DEMO_MODE && (
          <View style={styles.footerNote}>
            <Ionicons name="information-circle-outline" size={15} color={colors.mutedForeground} />
            <Text style={styles.footerNoteText}>
              Reservations are stored in shared client state. All cards reflect live additions made in the Discover flow.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Rate & Review Modal */}
      <Modal
        visible={!!reviewTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setReviewTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Rate {reviewTarget?.restaurantName}
            </Text>
            <Text style={styles.modalSubtitle}>
              Verified review for booking {reviewTarget?.bookingRef || reviewTarget?.id}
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
              placeholder="Share feedback on food taste, service speed, ambience, and value..."
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={1000}
            />

            {!!reviewError && (
              <Text style={styles.reviewErrorText}>{reviewError}</Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setReviewTarget(null)}
                disabled={submittingReview}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalSubmitBtn, submittingReview && { opacity: 0.6 }]}
                onPress={() => void handleSubmitReview()}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    fontSize: typography.fontSize.xl,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  subtitle: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  liveBadge: {
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  liveBadgeText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.secondaryForeground,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceLow,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radius.pill,
  },
  segmentBtnActive: {
    backgroundColor: colors.brandPrimary,
  },
  segmentText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.mutedForeground,
  },
  segmentTextActive: {
    color: colors.onBrand,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 40,
    gap: spacing.lg,
  },
  emptyCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMid,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  emptyTitle: {
    fontSize: typography.fontSize.base,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  emptySubtitle: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    paddingHorizontal: spacing.md,
  },
  findRestaurantsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
    marginTop: spacing.lg,
  },
  findRestaurantsBtnText: {
    color: colors.onBrand,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  bookingCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  refCodeWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  refCode: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
    letterSpacing: 0.5,
  },
  refSimulated: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
    color: colors.warningText,
    backgroundColor: colors.warningBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  statusBadgeConfirmed: {
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
  },
  statusBadgePending: {
    backgroundColor: colors.warningBg,
  },
  statusDotAmber: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.warningText,
  },
  statusTextPending: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.warningText,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    flex: 1,
    color: colors.error,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
  },
  retryLink: {
    color: colors.brandPrimary,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    marginLeft: spacing.sm,
  },
  rejectionNote: {
    color: colors.error,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
  },
  statusDotGreen: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
  },
  statusTextConfirmed: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
  statusBadgeCompleted: {
    backgroundColor: colors.surfaceMid,
  },
  statusTextCompleted: {
    fontSize: 10,
    fontFamily: typography.fontFamily.medium,
    color: colors.mutedForeground,
  },
  statusBadgeCancelled: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
  },
  statusTextCancelled: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
  restaurantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  restaurantThumb: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMid,
  },
  restaurantInfo: {
    flex: 1,
  },
  restaurantName: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  restaurantCuisine: {
    fontSize: 11,
    fontFamily: typography.fontFamily.medium,
    color: colors.brandSecondary,
    marginTop: 1,
  },
  restaurantAddress: {
    fontSize: 10,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  metaGrid: {
    gap: 6,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaItemText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
    color: colors.secondaryForeground,
  },
  itemsPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  itemPill: {
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  itemPillText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.medium,
    color: colors.secondaryForeground,
  },
  cardActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 4,
  },
  actionBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMid,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  actionBtnOutlineText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.foreground,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
  },
  cancelBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  footerNoteText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  reviewBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.onBrand,
  },
  reviewedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.35)',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  reviewedBadgeText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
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
  parkingStrip: {
    marginTop: 2,
  },
  parkingReservedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(110, 231, 183, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.35)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  parkingReservedText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
  parkingReserveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  parkingCountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  parkingCountText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.medium,
    color: colors.secondaryForeground,
  },
  parkingReserveBtn: {
    backgroundColor: 'rgba(255, 107, 53, 0.18)',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  parkingReserveBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandPrimary,
  },
});
