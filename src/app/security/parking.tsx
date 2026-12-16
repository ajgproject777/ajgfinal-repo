import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAuth } from '../../store/auth';
import {
  fetchSecurityParking,
  updateSecuritySlotStatus,
  type ParkingSlotItem,
  type RestaurantParkingSummary,
} from '../../services/parkingService';
import { colors, radius, spacing, typography } from '../../theme/tokens';

function getSlotColors(status: string) {
  switch (status) {
    case 'vacant':
      return {
        bg: 'rgba(110, 231, 183, 0.1)',
        border: 'rgba(110, 231, 183, 0.35)',
        text: colors.success,
        label: 'VACANT',
      };
    case 'reserved':
      return {
        bg: 'rgba(251, 191, 36, 0.12)',
        border: 'rgba(251, 191, 36, 0.4)',
        text: '#FCD34D',
        label: 'RESERVED',
      };
    default:
      return {
        bg: 'rgba(248, 113, 113, 0.12)',
        border: 'rgba(248, 113, 113, 0.4)',
        text: colors.error,
        label: 'OCCUPIED',
      };
  }
}

export default function SecurityParkingScreen() {
  const { user, signOut } = useAuth();
  const [summary, setSummary] = useState<RestaurantParkingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  const loadSlots = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await fetchSecurityParking();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load parking slots.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSlots(false);
  }, [loadSlots]);

  const handleUpdateSlot = async (
    slot: ParkingSlotItem,
    nextStatus: 'vacant' | 'occupied'
  ) => {
    if (busySlotId) return;
    setBusySlotId(slot.id);
    try {
      await updateSecuritySlotStatus(slot.id, nextStatus);
      await loadSlots(true);
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update parking slot.'
      );
    } finally {
      setBusySlotId(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.securityBadge}>
            <Ionicons name="shield-checkmark" size={13} color="#FCD34D" />
            <Text style={styles.securityBadgeText}>GATE SECURITY</Text>
          </View>
          <Text style={styles.restaurantName} numberOfLines={1}>
            {summary?.restaurantName || 'Assigned Restaurant'}
          </Text>
          <Text style={styles.officerMeta} numberOfLines={1}>
            {user?.name || 'Security Officer'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={styles.iconActionBtn}
            onPress={() => void loadSlots(true)}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh parking slots"
          >
            <Ionicons name="refresh" size={18} color={colors.foreground} />
          </Pressable>

          <Pressable
            style={styles.signOutIconBtn}
            onPress={handleSignOut}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
          >
            <Ionicons name="log-out-outline" size={18} color={colors.error} />
          </Pressable>
        </View>
      </View>

      {loading && !summary ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Loading parking bay status…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadSlots(true)}
              tintColor={colors.brandPrimary}
            />
          }
        >
          {error && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void loadSlots(false)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          )}

          {/* 3 Live Summary KPI Cards */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { borderColor: 'rgba(110, 231, 183, 0.35)' }]}>
              <Text style={[styles.kpiValue, { color: colors.success }]}>
                {summary?.vacantSlots ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Vacant</Text>
            </View>

            <View style={[styles.kpiCard, { borderColor: 'rgba(251, 191, 36, 0.35)' }]}>
              <Text style={[styles.kpiValue, { color: '#FCD34D' }]}>
                {summary?.reservedSlots ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Reserved</Text>
            </View>

            <View style={[styles.kpiCard, { borderColor: 'rgba(248, 113, 113, 0.35)' }]}>
              <Text style={[styles.kpiValue, { color: colors.error }]}>
                {summary?.occupiedSlots ?? 0}
              </Text>
              <Text style={styles.kpiLabel}>Occupied</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>
            Parking Slots ({summary?.totalSlots ?? 0} Bays)
          </Text>
          <Text style={styles.sectionSub}>
            Tap any slot below to mark cars arriving or departing in real time.
          </Text>

          {/* Interactive 2-Column Slot Grid */}
          <View style={styles.grid}>
            {(summary?.slots ?? []).map((slot) => {
              const palette = getSlotColors(slot.status);
              const isBusy = busySlotId === slot.id;
              const isOccupied = slot.status === 'occupied';
              const isReserved = slot.status === 'reserved';

              return (
                <View
                  key={slot.id}
                  style={[
                    styles.slotCard,
                    {
                      backgroundColor: palette.bg,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={styles.slotCardTop}>
                    <Text style={styles.slotCode}>{slot.slotCode}</Text>
                    <View
                      style={[
                        styles.statusPill,
                        { borderColor: palette.border, backgroundColor: 'rgba(0,0,0,0.28)' },
                      ]}
                    >
                      <Text style={[styles.statusPillText, { color: palette.text }]}>
                        {palette.label}
                      </Text>
                    </View>
                  </View>

                  {slot.bookingRef ? (
                    <Text style={styles.bookingRefText} numberOfLines={1}>
                      Booking: {slot.bookingRef}
                    </Text>
                  ) : (
                    <Text style={styles.noBookingText}>
                      {isOccupied ? 'Walk-in / Parked' : 'Open bay'}
                    </Text>
                  )}

                  <View style={styles.slotActions}>
                    <Pressable
                      disabled={isBusy}
                      style={[
                        styles.toggleBtn,
                        isOccupied ? styles.btnMarkVacant : styles.btnMarkOccupied,
                        isBusy && { opacity: 0.6 },
                      ]}
                      onPress={() =>
                        void handleUpdateSlot(slot, isOccupied ? 'vacant' : 'occupied')
                      }
                    >
                      <Ionicons
                        name={isOccupied ? 'checkmark-circle' : 'car'}
                        size={14}
                        color="#fff"
                      />
                      <Text style={styles.toggleBtnText}>
                        {isBusy
                          ? 'Saving…'
                          : isOccupied
                            ? 'Mark Vacant'
                            : 'Mark Occupied'}
                      </Text>
                    </Pressable>

                    {isReserved && (
                      <Pressable
                        disabled={isBusy}
                        style={[styles.releaseBtn, isBusy && { opacity: 0.6 }]}
                        onPress={() => void handleUpdateSlot(slot, 'vacant')}
                      >
                        <Text style={styles.releaseBtnText}>Release</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.surfaceLow,
  },
  headerLeft: {
    flex: 1,
    marginRight: spacing.md,
  },
  securityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  securityBadgeText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: '#FCD34D',
    letterSpacing: 0.7,
  },
  restaurantName: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  officerMeta: {
    fontSize: 11,
    color: colors.mutedForeground,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMid,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signOutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  center: {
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
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: typography.fontSize.xs,
    color: colors.error,
  },
  retryText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.error,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: typography.fontSize.xxl,
    fontFamily: typography.fontFamily.bold,
  },
  kpiLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.secondaryForeground,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: typography.fontSize.md,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  sectionSub: {
    fontSize: typography.fontSize.xs,
    color: colors.mutedForeground,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  slotCard: {
    width: '48.5%',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: 8,
  },
  slotCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  slotCode: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
    letterSpacing: 0.4,
  },
  bookingRefText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.semiBold,
    color: '#FCD34D',
  },
  noBookingText: {
    fontSize: 11,
    color: colors.mutedForeground,
  },
  slotActions: {
    gap: 6,
    marginTop: 2,
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  btnMarkOccupied: {
    backgroundColor: '#D97706',
  },
  btnMarkVacant: {
    backgroundColor: '#059669',
  },
  toggleBtnText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: '#FFFFFF',
  },
  releaseBtn: {
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.35)',
    alignItems: 'center',
  },
  releaseBtnText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.success,
  },
});
