import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE } from '../../config';
import { MOCK_RESTAURANTS } from '../../data/mockData';
import {
  fetchMyRestaurants,
  fetchMyVerification,
  fetchOwnerBookings,
  fetchOwnerMenu,
  toggleOwnerMenuItem,
  toggleRestaurantOpen,
  updateBookingStatus,
  type OwnerBooking,
  type OwnerBookingAction,
  type OwnerMenuItem,
  type OwnerRestaurant,
  type OwnerVerificationRecord,
} from '../../services/ownerService';
import { useAuth } from '../../store/auth';
import { useBooking } from '../../store/bookingContext';
import { colors, radius, spacing, typography } from '../../theme/tokens';

const DOC_LABELS: Record<string, string> = {
  fssai_license: 'FSSAI License',
  gstin_certificate: 'GSTIN Certificate',
  business_registration: 'Business Registration',
};

function getKycBannerConfig(
  status: string,
  verification: OwnerVerificationRecord | null
) {
  switch (status) {
    case 'verified':
      return {
        title: 'Verified DineGo Partner',
        subtitle: verification?.license_number
          ? `${DOC_LABELS[verification.document_type] ?? verification.document_type} (${verification.license_number}) verified. Your listing is live to travellers.`
          : 'Your listing is verified and live for traveller discovery and bookings.',
        bg: 'rgba(110, 231, 183, 0.1)',
        border: 'rgba(110, 231, 183, 0.35)',
        color: colors.success,
        icon: 'shield-checkmark' as const,
      };
    case 'rejected':
      return {
        title: 'KYC Verification Rejected',
        subtitle:
          verification?.rejection_reason ||
          'Your verification submission was rejected. Contact DineGo support for re-submission.',
        bg: 'rgba(248, 113, 113, 0.1)',
        border: 'rgba(248, 113, 113, 0.35)',
        color: colors.error,
        icon: 'alert-circle' as const,
      };
    case 'suspended':
      return {
        title: 'Listing Suspended',
        subtitle:
          'Your restaurant or cafe is currently suspended from traveller discovery by platform admin.',
        bg: 'rgba(248, 113, 113, 0.1)',
        border: 'rgba(248, 113, 113, 0.35)',
        color: colors.error,
        icon: 'ban' as const,
      };
    default:
      return {
        title: 'Pending KYC Verification',
        subtitle: verification
          ? `${DOC_LABELS[verification.document_type] ?? verification.document_type} (${verification.license_number || 'Submitted'}) is awaiting admin approval before appearing in public discovery.`
          : 'Your listing is awaiting KYC approval by DineGo Admin.',
        bg: 'rgba(251, 191, 36, 0.1)',
        border: 'rgba(251, 191, 36, 0.35)',
        color: '#FBBF24',
        icon: 'time' as const,
      };
  }
}

function getBookingStatusStyle(status: string) {
  switch (status) {
    case 'confirmed':
      return { bg: 'rgba(110, 231, 183, 0.14)', color: colors.success, label: 'CONFIRMED' };
    case 'rejected':
    case 'cancelled':
      return { bg: 'rgba(248, 113, 113, 0.14)', color: colors.error, label: status.toUpperCase() };
    case 'completed':
      return { bg: 'rgba(123, 208, 255, 0.14)', color: colors.partnerAccent, label: 'COMPLETED' };
    default:
      return { bg: 'rgba(251, 191, 36, 0.14)', color: '#FBBF24', label: 'PENDING' };
  }
}

function LiveOwnerDashboard() {
  const { signOut, setSelectedRole } = useAuth();
  const [restaurants, setRestaurants] = useState<OwnerRestaurant[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [verifications, setVerifications] = useState<OwnerVerificationRecord[]>([]);
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  const [menuItems, setMenuItems] = useState<OwnerMenuItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [busyMenuId, setBusyMenuId] = useState<string | null>(null);
  const [togglingOpen, setTogglingOpen] = useState(false);

  // Reject reason modal state
  const [rejectTarget, setRejectTarget] = useState<OwnerBooking | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const selectedRestaurant =
    restaurants.find((r) => r.id === selectedRestaurantId) ?? restaurants[0] ?? null;

  const loadRestaurantDetails = useCallback(async (restaurantId: string) => {
    const [verifRes, bookRes, menuRes] = await Promise.all([
      fetchMyVerification(restaurantId),
      fetchOwnerBookings(restaurantId),
      fetchOwnerMenu(restaurantId),
    ]);
    setVerifications(verifRes);
    setBookings(bookRes);
    setMenuItems(menuRes);
  }, []);

  const loadAll = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const list = await fetchMyRestaurants();
        setRestaurants(list);
        if (list.length > 0) {
          const targetId =
            selectedRestaurantId && list.some((r) => r.id === selectedRestaurantId)
              ? selectedRestaurantId
              : list[0].id;
          setSelectedRestaurantId(targetId);
          await loadRestaurantDetails(targetId);
        } else {
          setVerifications([]);
          setBookings([]);
          setMenuItems([]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load partner dashboard.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadRestaurantDetails, selectedRestaurantId]
  );

  useEffect(() => {
    void loadAll(false);
  }, []); // initial mount load

  const handleSelectRestaurant = async (restId: string) => {
    setSelectedRestaurantId(restId);
    setError(null);
    try {
      await loadRestaurantDetails(restId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restaurant details.');
    }
  };

  const handleToggleOpen = async () => {
    if (!selectedRestaurant || togglingOpen) return;
    setTogglingOpen(true);
    try {
      const updated = await toggleRestaurantOpen(
        selectedRestaurant.id,
        !selectedRestaurant.is_open
      );
      setRestaurants((prev) =>
        prev.map((r) => (r.id === updated.id ? { ...r, is_open: updated.is_open } : r))
      );
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update open status.'
      );
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleBookingAction = async (
    booking: OwnerBooking,
    action: OwnerBookingAction,
    reason?: string
  ) => {
    setBusyBookingId(booking.id);
    try {
      const updated = await updateBookingStatus(booking.id, action, reason);
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      Alert.alert(
        'Action Failed',
        err instanceof Error ? err.message : 'Could not update booking status.'
      );
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleToggleMenuItem = async (item: OwnerMenuItem) => {
    setBusyMenuId(item.id);
    try {
      const updated = await toggleOwnerMenuItem(item.id, !item.is_available);
      setMenuItems((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      Alert.alert(
        'Menu Update Failed',
        err instanceof Error ? err.message : 'Could not update menu availability.'
      );
    } finally {
      setBusyMenuId(null);
    }
  };

  const handleSwitchToTraveller = () => {
    setSelectedRole('traveller');
    router.replace('/home');
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  const latestVerification =
    verifications[0] ?? selectedRestaurant?.latest_verification ?? null;
  const activeBookings = bookings.filter(
    (b) => b.status === 'pending' || b.status === 'confirmed'
  );
  const activePreOrders = activeBookings.filter((b) => b.items.length > 0);
  const totalActiveGuests = activeBookings.reduce((sum, b) => sum + b.guests, 0);
  const inStockCount = menuItems.filter((m) => m.is_available).length;
  const kycBanner = selectedRestaurant
    ? getKycBannerConfig(selectedRestaurant.status, latestVerification)
    : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.partnerBadge}>
            <Ionicons name="business" size={14} color={colors.partnerAccent} />
            <Text style={styles.partnerBadgeText}>PARTNER DASHBOARD</Text>
          </View>
          <Text style={styles.restaurantTitle} numberOfLines={1}>
            {selectedRestaurant ? selectedRestaurant.name : 'My Restaurant / Cafe'}
          </Text>
          <Text style={styles.restaurantSub} numberOfLines={1}>
            {selectedRestaurant
              ? [selectedRestaurant.city, selectedRestaurant.cuisine].filter(Boolean).join(' · ') ||
                selectedRestaurant.address
              : 'Live FastAPI Partner Portal'}
          </Text>
        </View>

        <Pressable
          style={styles.switchModeBtn}
          onPress={handleSwitchToTraveller}
          accessibilityRole="button"
          accessibilityLabel="Switch to traveller mode"
        >
          <Ionicons name="swap-horizontal" size={14} color={colors.brandPrimary} />
          <Text style={styles.switchModeText}>Traveller View</Text>
        </Pressable>
      </View>

      {loading && !selectedRestaurant ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Loading your partner dashboard…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadAll(true)}
              tintColor={colors.brandPrimary}
            />
          }
        >
          {error && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorBannerText}>{error}</Text>
              <Pressable onPress={() => void loadAll(false)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          )}

          {/* Multi-restaurant switcher */}
          {restaurants.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.switcherRow}
            >
              {restaurants.map((r) => {
                const active = r.id === selectedRestaurant?.id;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => void handleSelectRestaurant(r.id)}
                    style={[styles.switcherPill, active && styles.switcherPillActive]}
                  >
                    <Text
                      style={[
                        styles.switcherPillText,
                        active && styles.switcherPillTextActive,
                      ]}
                    >
                      {r.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {!selectedRestaurant ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>No Restaurant Linked</Text>
              <Text style={styles.sectionDescription}>
                No restaurant or cafe profile was found for this partner account yet.
              </Text>
            </View>
          ) : selectedRestaurant.status !== 'verified' ? (
            <View style={styles.gateWrap}>
              {kycBanner && (
                <View
                  style={[
                    styles.gateHeroCard,
                    { backgroundColor: kycBanner.bg, borderColor: kycBanner.border },
                  ]}
                >
                  <View style={styles.gateIconRow}>
                    <Ionicons name={kycBanner.icon} size={24} color={kycBanner.color} />
                    <View
                      style={[
                        styles.gateStatusPill,
                        { borderColor: kycBanner.border, backgroundColor: 'rgba(0,0,0,0.2)' },
                      ]}
                    >
                      <Text style={[styles.gateStatusPillText, { color: kycBanner.color }]}>
                        {selectedRestaurant.status.replace('_', ' ').toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.gateTitle, { color: kycBanner.color }]}>
                    {selectedRestaurant.status === 'pending_verification'
                      ? 'Application Under Admin Review'
                      : kycBanner.title}
                  </Text>
                  <Text style={styles.gateDesc}>{kycBanner.subtitle}</Text>

                  <Pressable
                    style={[styles.gateRefreshBtn, refreshing && { opacity: 0.7 }]}
                    disabled={refreshing}
                    onPress={() => void loadAll(true)}
                    accessibilityRole="button"
                  >
                    <Ionicons name="refresh" size={16} color={colors.onBrand} />
                    <Text style={styles.gateRefreshBtnText}>
                      {refreshing ? 'Checking Approval Status…' : 'Check Approval Status'}
                    </Text>
                  </Pressable>
                </View>
              )}

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Submitted Listing Details</Text>
                <View style={styles.gateDetailRow}>
                  <Text style={styles.gateDetailLabel}>Restaurant / Cafe</Text>
                  <Text style={styles.gateDetailValue}>{selectedRestaurant.name}</Text>
                </View>
                <View style={styles.gateDetailRow}>
                  <Text style={styles.gateDetailLabel}>Cuisine</Text>
                  <Text style={styles.gateDetailValue}>{selectedRestaurant.cuisine || '—'}</Text>
                </View>
                <View style={styles.gateDetailRow}>
                  <Text style={styles.gateDetailLabel}>Location</Text>
                  <Text style={styles.gateDetailValue}>
                    {selectedRestaurant.address}
                    {selectedRestaurant.city ? `, ${selectedRestaurant.city}` : ''}
                  </Text>
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>KYC / FSSAI Verification</Text>
                {latestVerification ? (
                  <>
                    <View style={styles.gateDetailRow}>
                      <Text style={styles.gateDetailLabel}>Document Type</Text>
                      <Text style={styles.gateDetailValue}>
                        {DOC_LABELS[latestVerification.document_type] ??
                          latestVerification.document_type}
                      </Text>
                    </View>
                    <View style={styles.gateDetailRow}>
                      <Text style={styles.gateDetailLabel}>License Number</Text>
                      <Text style={styles.gateDetailValue}>
                        {latestVerification.license_number || 'Not provided'}
                      </Text>
                    </View>
                    <View style={styles.gateDetailRow}>
                      <Text style={styles.gateDetailLabel}>Document URL</Text>
                      <Text style={styles.gateDetailValue} numberOfLines={1}>
                        {latestVerification.document_url}
                      </Text>
                    </View>
                    {!!latestVerification.rejection_reason && (
                      <View style={styles.gateRejectionBox}>
                        <Text style={styles.gateRejectionTitle}>Rejection Reason</Text>
                        <Text style={styles.gateRejectionText}>
                          {latestVerification.rejection_reason}
                        </Text>
                      </View>
                    )}
                  </>
                ) : (
                  <Text style={styles.sectionDescription}>
                    No KYC submission details found yet.
                  </Text>
                )}
              </View>
            </View>
          ) : (
            <>
              {/* KYC Verification Banner */}
              {kycBanner && (
                <View
                  style={[
                    styles.kycCard,
                    { backgroundColor: kycBanner.bg, borderColor: kycBanner.border },
                  ]}
                >
                  <Ionicons name={kycBanner.icon} size={18} color={kycBanner.color} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.kycTitle, { color: kycBanner.color }]}>
                      {kycBanner.title}
                    </Text>
                    <Text style={styles.kycSubtitle}>{kycBanner.subtitle}</Text>
                  </View>
                </View>
              )}

              {/* Open / Closed Toggle Card */}
              <View style={styles.statusBannerCard}>
                <View style={styles.statusBannerTextCol}>
                  <View style={styles.statusDotRow}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: selectedRestaurant.is_open
                            ? colors.success
                            : colors.error,
                        },
                      ]}
                    />
                    <Text style={styles.statusBannerTitle}>
                      {selectedRestaurant.is_open
                        ? 'Open for Route Bookings'
                        : 'Temporarily Closed'}
                    </Text>
                  </View>
                  <Text style={styles.statusBannerSubtitle}>
                    {selectedRestaurant.is_open
                      ? 'Customers can reserve tables and place pre-orders.'
                      : 'New bookings are paused while marked closed.'}
                  </Text>
                </View>

                <Switch
                  value={selectedRestaurant.is_open}
                  disabled={togglingOpen}
                  onValueChange={() => void handleToggleOpen()}
                  trackColor={{ false: colors.surfaceHigh, true: colors.brandPrimary }}
                  thumbColor={colors.foreground}
                />
              </View>

              {/* Live KPIs */}
              <View style={styles.kpiGrid}>
                <View style={styles.kpiCard}>
                  <View style={styles.kpiIconWrap}>
                    <Ionicons name="calendar-outline" size={18} color={colors.brandPrimary} />
                  </View>
                  <Text style={styles.kpiValue}>{activeBookings.length}</Text>
                  <Text style={styles.kpiLabel}>Active Bookings</Text>
                  <Text style={styles.kpiSub}>{bookings.length} total recorded</Text>
                </View>

                <View style={styles.kpiCard}>
                  <View style={styles.kpiIconWrap}>
                    <Ionicons name="people-outline" size={18} color={colors.partnerAccent} />
                  </View>
                  <Text style={styles.kpiValue}>{totalActiveGuests}</Text>
                  <Text style={styles.kpiLabel}>Expected Guests</Text>
                  <Text style={styles.kpiSub}>Pending & confirmed</Text>
                </View>

                <View style={styles.kpiCard}>
                  <View style={styles.kpiIconWrap}>
                    <Ionicons name="fast-food-outline" size={18} color="#FCD34D" />
                  </View>
                  <Text style={styles.kpiValue}>{activePreOrders.length}</Text>
                  <Text style={styles.kpiLabel}>Active Pre-Orders</Text>
                  <Text style={styles.kpiSub}>Kitchen prep queue</Text>
                </View>

                <View style={styles.kpiCard}>
                  <View style={styles.kpiIconWrap}>
                    <Ionicons name="restaurant-outline" size={18} color={colors.success} />
                  </View>
                  <Text style={styles.kpiValue}>
                    {inStockCount}/{menuItems.length}
                  </Text>
                  <Text style={styles.kpiLabel}>Dishes In Stock</Text>
                  <Text style={styles.kpiSub}>Instant toggle below</Text>
                </View>
              </View>

              {/* Incoming Bookings */}
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="time" size={16} color={colors.brandPrimary} />
                    <Text style={styles.sectionTitle}>Incoming Bookings</Text>
                  </View>
                  <Text style={styles.queueCount}>{bookings.length} Total</Text>
                </View>
                <Text style={styles.sectionDescription}>
                  Confirm or reject reservations in real time. Pull down to refresh.
                </Text>

                {bookings.length === 0 ? (
                  <View style={styles.emptyOrders}>
                    <Text style={styles.emptyOrdersText}>
                      No reservations received yet.
                    </Text>
                  </View>
                ) : (
                  bookings.map((b) => {
                    const badge = getBookingStatusStyle(b.status);
                    const isBusy = busyBookingId === b.id;
                    return (
                      <View key={b.id} style={styles.orderCard}>
                        <View style={styles.orderTopRow}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={styles.orderRef}>
                              {b.booking_ref} · {b.customer.name}
                            </Text>
                            <Text style={styles.orderMeta}>
                              {b.guests} Guests · {b.booking_time} ({b.booking_date})
                            </Text>
                            {!!b.customer.phone && (
                              <Text style={styles.orderMeta}>{b.customer.phone}</Text>
                            )}
                          </View>
                          <View
                            style={[
                              styles.orderStatusPill,
                              { backgroundColor: badge.bg },
                            ]}
                          >
                            <Text style={[styles.orderStatusText, { color: badge.color }]}>
                              {badge.label}
                            </Text>
                          </View>
                        </View>

                        {b.items.length > 0 && (
                          <View style={styles.orderFoodList}>
                            {b.items.map((ci) => (
                              <Text key={ci.id} style={styles.orderFoodItem}>
                                • {ci.quantity}x {ci.item_name} (₹{ci.unit_price})
                              </Text>
                            ))}
                            <Text style={styles.orderFoodTotal}>
                              Total Pre-order: ₹{b.total_amount}
                            </Text>
                          </View>
                        )}

                        {!!b.notes && (
                          <Text style={styles.orderNotes}>Note: {b.notes}</Text>
                        )}

                        {b.status === 'pending' && (
                          <View style={styles.orderActionsRow}>
                            <Pressable
                              disabled={isBusy}
                              style={[styles.actionRejectBtn, isBusy && { opacity: 0.6 }]}
                              onPress={() => {
                                setRejectTarget(b);
                                setRejectReason('');
                              }}
                            >
                              <Ionicons name="close" size={14} color={colors.error} />
                              <Text style={styles.actionRejectBtnText}>Reject</Text>
                            </Pressable>

                            <Pressable
                              disabled={isBusy}
                              style={[styles.actionReadyBtn, isBusy && { opacity: 0.6 }]}
                              onPress={() => void handleBookingAction(b, 'confirm')}
                            >
                              <Ionicons name="checkmark" size={14} color={colors.onBrand} />
                              <Text style={styles.actionReadyBtnText}>
                                {isBusy ? 'Saving…' : 'Confirm'}
                              </Text>
                            </Pressable>
                          </View>
                        )}

                        {b.status === 'confirmed' && (
                          <View style={styles.orderActionsRow}>
                            <Pressable
                              disabled={isBusy}
                              style={[styles.actionCompleteBtn, isBusy && { opacity: 0.6 }]}
                              onPress={() => void handleBookingAction(b, 'complete')}
                            >
                              <Ionicons name="checkmark-done" size={14} color={colors.success} />
                              <Text style={styles.actionCompleteBtnText}>
                                {isBusy ? 'Saving…' : 'Mark Completed'}
                              </Text>
                            </Pressable>
                          </View>
                        )}
                      </View>
                    );
                  })
                )}
              </View>

              {/* Live Menu Availability */}
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="restaurant" size={16} color={colors.brandPrimary} />
                    <Text style={styles.sectionTitle}>Menu Stock Availability</Text>
                  </View>
                  <Text style={styles.queueCount}>{menuItems.length} Items</Text>
                </View>
                <Text style={styles.sectionDescription}>
                  Instantly mark dishes In Stock or Sold Out for customer pre-orders.
                </Text>

                {menuItems.length === 0 ? (
                  <View style={styles.emptyOrders}>
                    <Text style={styles.emptyOrdersText}>
                      No menu items published yet. Use the Owner Web Dashboard to add dishes.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.menuItemsList}>
                    {menuItems.map((item) => (
                      <View key={item.id} style={styles.menuManageRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.menuManageName}>{item.name}</Text>
                          <Text style={styles.menuManageMeta}>
                            {item.category} · ₹{item.price}
                          </Text>
                        </View>

                        <View style={styles.menuManageToggleCol}>
                          <Text
                            style={[
                              styles.stockStatusText,
                              { color: item.is_available ? colors.success : colors.error },
                            ]}
                          >
                            {item.is_available ? 'In Stock' : 'Sold Out'}
                          </Text>
                          <Switch
                            value={item.is_available}
                            disabled={busyMenuId === item.id}
                            onValueChange={() => void handleToggleMenuItem(item)}
                            trackColor={{ false: colors.surfaceHigh, true: colors.success }}
                            thumbColor={colors.foreground}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}

          {/* Sign Out */}
          <View style={styles.footerRow}>
            <Pressable
              style={styles.signOutBtn}
              onPress={handleSignOut}
              accessibilityRole="button"
              accessibilityLabel="Sign out of partner account"
            >
              <Ionicons name="log-out-outline" size={16} color={colors.error} />
              <Text style={styles.signOutBtnText}>Sign Out Partner</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      {/* Reject Booking Reason Modal */}
      <Modal
        visible={!!rejectTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Reject {rejectTarget?.booking_ref}?
            </Text>
            <Text style={styles.modalSub}>
              Optional reason shown to {rejectTarget?.customer.name}:
            </Text>
            <TextInput
              style={styles.modalInput}
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="e.g. Fully booked at requested time"
              placeholderTextColor={colors.mutedForeground}
              multiline
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setRejectTarget(null)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalRejectBtn}
                disabled={!rejectTarget || busyBookingId === rejectTarget.id}
                onPress={() =>
                  rejectTarget &&
                  void handleBookingAction(rejectTarget, 'reject', rejectReason)
                }
              >
                <Text style={styles.modalRejectText}>Confirm Reject</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function DemoOwnerDashboard() {
  const { signOut, setSelectedRole } = useAuth();
  const { menuCatalog, toggleItemAvailability, bookings } = useBooking();

  const myRestaurant = MOCK_RESTAURANTS[0];
  const myMenu = menuCatalog[myRestaurant.id] || [];

  const [activeTables, setActiveTables] = useState(8);
  const totalTables = 12;
  const [isAcceptingOrders, setIsAcceptingOrders] = useState(true);

  const handleToggleAccepting = () => {
    setIsAcceptingOrders((prev) => !prev);
  };

  const handleSwitchToTraveller = () => {
    setSelectedRole('traveller');
    router.replace('/home');
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  const activeOrders = bookings.filter(
    (b) =>
      (b.status === 'confirmed' || b.status === 'pending') &&
      b.restaurantId === myRestaurant.id
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <DemoBanner />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.partnerBadge}>
            <Ionicons name="business" size={14} color={colors.partnerAccent} />
            <Text style={styles.partnerBadgeText}>PARTNER DASHBOARD</Text>
          </View>
          <Text style={styles.restaurantTitle}>{myRestaurant.name}</Text>
          <Text style={styles.restaurantSub}>
            {myRestaurant.city} · {myRestaurant.cuisine}
          </Text>
        </View>

        <Pressable
          style={styles.switchModeBtn}
          onPress={handleSwitchToTraveller}
          accessibilityRole="button"
          accessibilityLabel="Switch to traveller mode"
        >
          <Ionicons name="swap-horizontal" size={14} color={colors.brandPrimary} />
          <Text style={styles.switchModeText}>Traveller View</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.statusBannerCard}>
          <View style={styles.statusBannerTextCol}>
            <View style={styles.statusDotRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isAcceptingOrders ? colors.success : colors.error },
                ]}
              />
              <Text style={styles.statusBannerTitle}>
                {isAcceptingOrders ? 'Accepting Route Bookings' : 'Reservations Paused'}
              </Text>
            </View>
            <Text style={styles.statusBannerSubtitle}>
              {isAcceptingOrders
                ? 'Travellers along your route can view open slots and pre-order food.'
                : 'Your restaurant is marked fully booked on traveller discovery.'}
            </Text>
          </View>

          <Switch
            value={isAcceptingOrders}
            onValueChange={handleToggleAccepting}
            trackColor={{ false: colors.surfaceHigh, true: colors.brandPrimary }}
            thumbColor={colors.foreground}
          />
        </View>

        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Ionicons name="people-outline" size={18} color={colors.brandPrimary} />
            </View>
            <Text style={styles.kpiValue}>28</Text>
            <Text style={styles.kpiLabel}>Today's Covers</Text>
            <Text style={styles.kpiTrend}>+14% vs yesterday</Text>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Ionicons name="restaurant-outline" size={18} color={colors.partnerAccent} />
            </View>
            <Text style={styles.kpiValue}>
              {activeTables}/{totalTables}
            </Text>
            <Text style={styles.kpiLabel}>Tables Occupied</Text>
            <View style={styles.tableQuickControls}>
              <Pressable
                onPress={() => setActiveTables((t) => Math.max(0, t - 1))}
                style={styles.tableAdjustBtn}
              >
                <Text style={styles.tableAdjustBtnText}>-</Text>
              </Pressable>
              <Pressable
                onPress={() => setActiveTables((t) => Math.min(totalTables, t + 1))}
                style={styles.tableAdjustBtn}
              >
                <Text style={styles.tableAdjustBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Ionicons name="fast-food-outline" size={18} color="#FCD34D" />
            </View>
            <Text style={styles.kpiValue}>{activeOrders.length}</Text>
            <Text style={styles.kpiLabel}>Active Orders</Text>
            <Text style={styles.kpiSub}>Kitchen prep queue</Text>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Ionicons name="cash-outline" size={18} color={colors.success} />
            </View>
            <Text style={styles.kpiValue}>₹18,450</Text>
            <Text style={styles.kpiLabel}>Est. Daily Sales</Text>
            <Text style={styles.kpiSub}>Card, UPI & Cash</Text>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="time" size={16} color={colors.brandPrimary} />
              <Text style={styles.sectionTitle}>Incoming Traveller Reservations</Text>
            </View>
            <Text style={styles.queueCount}>{activeOrders.length} Pending</Text>
          </View>

          {activeOrders.length === 0 ? (
            <View style={styles.emptyOrders}>
              <Text style={styles.emptyOrdersText}>No pending arrivals currently.</Text>
            </View>
          ) : (
            activeOrders.map((order) => (
              <View key={order.id} style={styles.orderCard}>
                <View style={styles.orderTopRow}>
                  <View>
                    <Text style={styles.orderRef}>{order.bookingRef || order.id}</Text>
                    <Text style={styles.orderMeta}>
                      {order.guests} Guests · Arrival: {order.time} ({order.date})
                    </Text>
                  </View>
                  <View style={styles.orderStatusPill}>
                    <Text style={styles.orderStatusText}>ETA Verified</Text>
                  </View>
                </View>

                {order.items.length > 0 && (
                  <View style={styles.orderFoodList}>
                    {order.items.map((ci) => (
                      <Text key={ci.menuItem.id} style={styles.orderFoodItem}>
                        • {ci.quantity}x {ci.menuItem.name}
                      </Text>
                    ))}
                    <Text style={styles.orderFoodTotal}>Total Pre-order: ₹{order.totalAmount}</Text>
                  </View>
                )}

                <View style={styles.orderActionsRow}>
                  <Pressable
                    style={styles.actionReadyBtn}
                    onPress={() =>
                      Alert.alert('Table Ready', `Notification simulated for ${order.id}.`)
                    }
                  >
                    <Ionicons name="checkmark-done" size={14} color={colors.onBrand} />
                    <Text style={styles.actionReadyBtnText}>Table Ready</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="restaurant" size={16} color={colors.brandPrimary} />
              <Text style={styles.sectionTitle}>Quick Menu Item Availability</Text>
            </View>
            <Text style={styles.queueCount}>{myMenu.length} Items</Text>
          </View>

          <View style={styles.menuItemsList}>
            {myMenu.map((item) => (
              <View key={item.id} style={styles.menuManageRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuManageName}>{item.name}</Text>
                  <Text style={styles.menuManageMeta}>
                    {item.category} · ₹{item.price}
                  </Text>
                </View>

                <View style={styles.menuManageToggleCol}>
                  <Text
                    style={[
                      styles.stockStatusText,
                      { color: item.isAvailable ? colors.success : colors.error },
                    ]}
                  >
                    {item.isAvailable ? 'In Stock' : 'Sold Out'}
                  </Text>
                  <Switch
                    value={item.isAvailable}
                    onValueChange={() => toggleItemAvailability(myRestaurant.id, item.id)}
                    trackColor={{ false: colors.surfaceHigh, true: colors.success }}
                    thumbColor={colors.foreground}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.footerRow}>
          <Pressable style={styles.signOutBtn} onPress={handleSignOut}>
            <Ionicons name="log-out-outline" size={16} color={colors.error} />
            <Text style={styles.signOutBtnText}>Sign Out Partner</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function RestaurantOwnerDashboardScreen() {
  const { user } = useAuth();
  if (!DEMO_MODE && user?.role === 'owner') {
    return <LiveOwnerDashboard />;
  }
  return <DemoOwnerDashboard />;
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.surfaceLow,
  },
  headerLeft: {
    flex: 1,
    marginRight: spacing.sm,
  },
  partnerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  partnerBadgeText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.partnerAccent,
    letterSpacing: 0.5,
  },
  restaurantTitle: {
    fontSize: typography.fontSize.md,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  restaurantSub: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
  },
  switchModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  switchModeText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.brandPrimary,
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: typography.fontSize.sm,
    color: colors.mutedForeground,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 40,
    gap: spacing.lg,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    flex: 1,
    fontSize: typography.fontSize.xs,
    color: colors.error,
  },
  retryText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  switcherRow: {
    gap: 8,
  },
  switcherPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  switcherPillActive: {
    backgroundColor: 'rgba(255, 107, 53, 0.16)',
    borderColor: colors.brandPrimary,
  },
  switcherPillText: {
    fontSize: 12,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.secondaryForeground,
  },
  switcherPillTextActive: {
    color: colors.brandPrimary,
  },
  kycCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
  },
  kycTitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    marginBottom: 2,
  },
  kycSubtitle: {
    fontSize: 11,
    color: colors.secondaryForeground,
    lineHeight: 16,
  },
  statusBannerCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  statusBannerTextCol: {
    flex: 1,
    marginRight: spacing.md,
  },
  statusDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  statusBannerTitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  statusBannerSubtitle: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    lineHeight: 16,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kpiCard: {
    flex: 1,
    minWidth: '47%',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  kpiIconWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMid,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  kpiValue: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  kpiLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamily.medium,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  kpiTrend: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
    marginTop: 4,
  },
  kpiSub: {
    fontSize: 10,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
    marginTop: 4,
  },
  tableQuickControls: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  tableAdjustBtn: {
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  tableAdjustBtnText: {
    color: colors.foreground,
    fontSize: 12,
    fontFamily: typography.fontFamily.bold,
  },
  sectionCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  queueCount: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandPrimary,
    backgroundColor: 'rgba(255, 107, 53, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  sectionDescription: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginBottom: 6,
  },
  emptyOrders: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  emptyOrdersText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  orderCard: {
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  orderTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderRef: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  orderMeta: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  orderStatusPill: {
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.xs,
  },
  orderStatusText: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
  orderFoodList: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.xs,
    padding: spacing.sm,
    gap: 2,
  },
  orderFoodItem: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
  },
  orderFoodTotal: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandSecondary,
    marginTop: 2,
  },
  orderNotes: {
    fontSize: 10,
    fontFamily: typography.fontFamily.regular,
    color: colors.warningText,
    fontStyle: 'italic',
  },
  orderActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  actionReadyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  actionReadyBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.onBrand,
  },
  actionRejectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  actionRejectBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  actionCompleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  actionCompleteBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
  menuItemsList: {
    gap: spacing.sm,
  },
  menuManageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  menuManageName: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  menuManageMeta: {
    fontSize: 10,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 1,
  },
  menuManageToggleCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stockStatusText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
  },
  footerRow: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  signOutBtnText: {
    color: colors.error,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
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
    fontSize: typography.fontSize.md,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  modalSub: {
    fontSize: typography.fontSize.xs,
    color: colors.mutedForeground,
  },
  modalInput: {
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    color: colors.foreground,
    padding: spacing.md,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: typography.fontSize.sm,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: spacing.xs,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  modalCancelText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  modalRejectBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.error,
  },
  modalRejectText: {
    color: '#fff',
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  gateWrap: {
    gap: spacing.md,
  },
  gateHeroCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  gateIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gateStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  gateStatusPillText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    letterSpacing: 0.6,
  },
  gateTitle: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
  },
  gateDesc: {
    fontSize: typography.fontSize.xs,
    color: colors.secondaryForeground,
    lineHeight: 18,
  },
  gateRefreshBtn: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  gateRefreshBtnText: {
    color: colors.onBrand,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  gateDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  gateDetailLabel: {
    fontSize: 11,
    color: colors.mutedForeground,
  },
  gateDetailValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.foreground,
  },
  gateRejectionBox: {
    marginTop: 6,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    gap: 2,
  },
  gateRejectionTitle: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  gateRejectionText: {
    fontSize: 12,
    color: colors.foreground,
    lineHeight: 17,
  },
});
