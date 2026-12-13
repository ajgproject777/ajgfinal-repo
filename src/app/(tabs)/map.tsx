import React, { useEffect, useState, useRef } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Platform,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT, Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useBooking } from '../../store/bookingContext';
import { searchAlongRoute } from '../../services/restaurantService';
import { MOCK_TRAVEL_ROUTE, MOCK_RESTAURANTS, RestaurantData } from '../../data/mockData';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE } from '../../config';

// ---------------------------------------------------------------------------
// Geographically accurate coordinates for Kochi → Kozhikode sample route
// These are SAMPLE / DEMO coordinates along an example travel route.
// ---------------------------------------------------------------------------
const ORIGIN_COORD = { latitude: 10.0307, longitude: 76.3031 }; // Edappally, Kochi
const DEST_COORD   = { latitude: 11.2588, longitude: 75.7804 }; // Kozhikode city

/** Sample coordinates for each restaurant/cafe stop along the route (DEMO DATA) */
const RESTAURANT_COORDS: Record<string, { latitude: number; longitude: number }> = {
  'sample-1': { latitude: 10.0372, longitude: 76.2903 }, // Near Edappally, Kochi – KM 18
  'sample-2': { latitude: 10.2325, longitude: 76.1987 }, // Kodungallur link – KM 52
  'sample-3': { latitude: 10.6667, longitude: 76.1000 }, // Kuttippuram bypass – KM 98
  'sample-4': { latitude: 10.8700, longitude: 75.9800 }, // Valanchery, Malappuram – KM 135
  'sample-5': { latitude: 11.1886, longitude: 75.8286 }, // Ramanattukara, Kozhikode – KM 168
};

// Straight-line waypoints approximating the travel route; NOT a Directions API polyline.
// Labelled PREVIEW — see notice banner in the UI.
const ROUTE_PREVIEW_COORDS = [
  ORIGIN_COORD,
  RESTAURANT_COORDS['sample-1'],
  RESTAURANT_COORDS['sample-2'],
  RESTAURANT_COORDS['sample-3'],
  RESTAURANT_COORDS['sample-4'],
  RESTAURANT_COORDS['sample-5'],
  DEST_COORD,
];

const INITIAL_REGION: Region = {
  latitude:      10.6447, // midpoint of corridor
  longitude:     76.0437,
  latitudeDelta:  1.55,
  longitudeDelta: 0.90,
};

export default function RouteMapTabRoute() {
  const { routeSearch, discoveredRestaurants, setDiscoveredRestaurants } = useBooking();
  const [loading, setLoading] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string>('sample-1');
  const mapRef = useRef<MapView>(null);

  useEffect(() => {
    if (DEMO_MODE || discoveredRestaurants.length > 0) return;
    let active = true;
    setLoading(true);
    searchAlongRoute({ from: routeSearch.from, destination: routeSearch.destination })
      .then((rows) => {
        if (!active) return;
        setDiscoveredRestaurants(rows);
        if (rows[0]) {
          setSelectedStopId(rows[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [discoveredRestaurants.length, routeSearch.from, routeSearch.destination, setDiscoveredRestaurants]);

  const restaurants: RestaurantData[] = DEMO_MODE
    ? MOCK_RESTAURANTS
    : discoveredRestaurants;

  const selectedRestaurant: RestaurantData | undefined =
    restaurants.find((r) => r.id === selectedStopId) || restaurants[0];

  const getCoordForRestaurant = (r: RestaurantData) => {
    if (DEMO_MODE) {
      return RESTAURANT_COORDS[r.id] || null;
    }
    if (
      typeof r.latitude === 'number' &&
      typeof r.longitude === 'number' &&
      (r.latitude !== 0 || r.longitude !== 0)
    ) {
      return { latitude: r.latitude, longitude: r.longitude };
    }
    return null;
  };

  const firstLiveCoord = !DEMO_MODE && restaurants[0] ? getCoordForRestaurant(restaurants[0]) : null;
  const computedInitialRegion: Region = firstLiveCoord
    ? {
        latitude: firstLiveCoord.latitude,
        longitude: firstLiveCoord.longitude,
        latitudeDelta: 1.55,
        longitudeDelta: 0.90,
      }
    : INITIAL_REGION;

  const handleOpenRestaurant = (restaurantId: string) => {
    router.push(`/restaurant/${restaurantId}`);
  };

  const handleMarkerPress = (restaurant: RestaurantData) => {
    setSelectedStopId(restaurant.id);
    const coord = getCoordForRestaurant(restaurant);
    if (coord && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: coord.latitude - 0.04,
          longitude: coord.longitude,
          latitudeDelta: 0.18,
          longitudeDelta: 0.12,
        },
        400
      );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}

      {/* Header Route Info */}
      <View style={styles.routeHeader}>
        <View style={styles.routeSummaryCol}>
          <View style={styles.originDestRow}>
            <View style={styles.originDot} />
            <Text style={styles.originText} numberOfLines={1}>
              {routeSearch.from || MOCK_TRAVEL_ROUTE.from}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={colors.brandPrimary} />
            <View style={styles.destDot} />
            <Text style={styles.destText} numberOfLines={1}>
              {routeSearch.destination || MOCK_TRAVEL_ROUTE.destination}
            </Text>
          </View>

          <View style={styles.corridorMetaRow}>
            <Text style={styles.corridorMeta}>
              {DEMO_MODE
                ? `${MOCK_TRAVEL_ROUTE.routeName} · ${routeSearch.distanceKm || 178} km · ${routeSearch.estimatedDuration || '4h 15m'}`
                : 'Verified Restaurants & Cafes'}
            </Text>
            <View style={styles.pitstopCountPill}>
              <Text style={styles.pitstopCountText}>{restaurants.length} Stops</Text>
            </View>
          </View>
        </View>
      </View>

      {/* ------------------------------------------------------------------ */}
      {/* Interactive Map                                                      */}
      {/* ------------------------------------------------------------------ */}
      <View style={styles.mapWrapper}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          initialRegion={computedInitialRegion}
          showsUserLocation={false}
          showsCompass={true}
          showsScale={Platform.OS === 'ios'}
          mapType="standard"
          accessibilityLabel="Travel route map with restaurant and cafe markers"
        >
          {DEMO_MODE && (
            <>
              {/* Origin marker */}
              <Marker
                coordinate={ORIGIN_COORD}
                title="Departure"
                description={routeSearch.from || MOCK_TRAVEL_ROUTE.from}
                pinColor={colors.brandPrimary}
                accessibilityLabel="Departure point"
              />

              {/* Destination marker */}
              <Marker
                coordinate={DEST_COORD}
                title="Destination"
                description={routeSearch.destination || MOCK_TRAVEL_ROUTE.destination}
                pinColor={colors.success}
                accessibilityLabel="Destination point"
              />
            </>
          )}

          {/* Restaurant and cafe stop markers */}
          {restaurants.map((restaurant) => {
            const coord = getCoordForRestaurant(restaurant);
            if (!coord) return null;
            const isSelected = selectedStopId === restaurant.id || (!restaurants.some((r) => r.id === selectedStopId) && restaurants[0]?.id === restaurant.id);
            return (
              <Marker
                key={restaurant.id}
                coordinate={coord}
                title={restaurant.name}
                description={`${restaurant.cuisine} · ⭐ ${restaurant.rating} · ${restaurant.offRouteKm} km off route`}
                onPress={() => handleMarkerPress(restaurant)}
                pinColor={isSelected ? '#FF6B35' : '#FFB59D'}
                accessibilityLabel={`Restaurant marker: ${restaurant.name}`}
              />
            );
          })}

          {/* Straight-line preview polyline in demo mode only */}
          {DEMO_MODE && (
            <Polyline
              coordinates={ROUTE_PREVIEW_COORDS}
              strokeColor={colors.brandPrimary}
              strokeWidth={2.5}
              lineDashPattern={[8, 5]}
            />
          )}
        </MapView>

        {loading && (
          <View style={styles.mapLoadingOverlay}>
            <ActivityIndicator size="small" color={colors.brandPrimary} />
          </View>
        )}

        {/* Map legend overlay */}
        <View style={styles.mapLegend}>
          {DEMO_MODE && (
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: colors.brandPrimary }]} />
              <Text style={styles.legendText}>Origin</Text>
            </View>
          )}
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: '#FFB59D' }]} />
            <Text style={styles.legendText}>Stop</Text>
          </View>
          {DEMO_MODE && (
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
              <Text style={styles.legendText}>Dest.</Text>
            </View>
          )}
        </View>

        {/* Route preview notice */}
        {DEMO_MODE && (
          <View style={styles.routePreviewBadge}>
            <Ionicons name="git-branch-outline" size={10} color={colors.warningText} />
            <Text style={styles.routePreviewBadgeText}>ROUTE PREVIEW · NOT A DRIVING ROUTE</Text>
          </View>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Stop selector strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.stopStrip}
        >
          {restaurants.map((rest) => {
            const isSelected = selectedRestaurant?.id === rest.id;
            return (
              <Pressable
                key={rest.id}
                style={[styles.stopChip, isSelected && styles.stopChipActive]}
                onPress={() => handleMarkerPress(rest)}
                accessibilityRole="button"
                accessibilityLabel={`Select stop ${rest.name}`}
              >
                <Ionicons
                  name="restaurant"
                  size={11}
                  color={isSelected ? colors.onBrand : colors.brandPrimary}
                />
                <Text style={[styles.stopChipText, isSelected && styles.stopChipTextActive]}>
                  {rest.name.split(' ').slice(0, 2).join(' ')}
                </Text>
                <View style={styles.kmBadge}>
                  <Text style={styles.kmBadgeText}>{rest.city || `${rest.offRouteKm} km`}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Selected Stop Details Drawer */}
        {selectedRestaurant && (
          <View style={styles.selectedStopCard}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerHeaderLeft}>
                <Ionicons name="pin" size={16} color={colors.brandPrimary} />
                <Text style={styles.drawerTitle}>Selected Stop</Text>
              </View>
              <View style={styles.drawerRatingPill}>
                <Ionicons name="star" size={12} color="#FCD34D" />
                <Text style={styles.drawerRatingText}>{selectedRestaurant.rating}</Text>
              </View>
            </View>

            <View style={styles.drawerBodyRow}>
              <Image
                source={{ uri: selectedRestaurant.imageUri }}
                style={styles.drawerImage}
              />
              <View style={styles.drawerInfo}>
                <Text style={styles.drawerName}>{selectedRestaurant.name}</Text>
                <Text style={styles.drawerCuisine}>
                  {selectedRestaurant.cuisine} · {selectedRestaurant.priceRange}
                </Text>
                <Text style={styles.drawerAddress} numberOfLines={2}>
                  {selectedRestaurant.address}
                </Text>

                <View style={styles.drawerDetourPill}>
                  <Ionicons name="git-branch-outline" size={12} color="#FCD34D" />
                  <Text style={styles.drawerDetourText}>
                    {selectedRestaurant.offRouteKm} km off route ({selectedRestaurant.detourMinutes} min)
                  </Text>
                </View>
              </View>
            </View>

            {/* Action Bar */}
            <View style={styles.drawerActionsRow}>
              <View style={styles.drawerSlotPill}>
                <Ionicons name="time-outline" size={13} color={colors.warningText} />
                <Text style={styles.drawerSlotText}>Next: {selectedRestaurant.nextSlot}</Text>
              </View>

              <Pressable
                style={styles.drawerBookBtn}
                onPress={() => handleOpenRestaurant(selectedRestaurant.id)}
                accessibilityRole="button"
                accessibilityLabel={`View and reserve at ${selectedRestaurant.name}`}
              >
                <Text style={styles.drawerBookBtnText}>View &amp; Reserve</Text>
                <Ionicons name="arrow-forward" size={15} color={colors.onBrand} />
              </Pressable>
            </View>
          </View>
        )}

        {/* Map integration info notice */}
        <View style={styles.mapInfoNotice}>
          <Ionicons name="information-circle-outline" size={18} color={colors.partnerAccent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.mapInfoTitle}>
              {DEMO_MODE
                ? Platform.OS === 'ios'
                  ? 'Apple Maps · Demo Data'
                  : 'Google Maps · Demo Data'
                : Platform.OS === 'ios'
                  ? 'Apple Maps · Live Restaurant Locations'
                  : 'Google Maps · Live Restaurant Locations'}
            </Text>
            <Text style={styles.mapInfoSubtitle}>
              {DEMO_MODE
                ? `Map tiles via ${Platform.OS === 'ios' ? 'Apple Maps' : 'Google Maps'}. Restaurant and cafe markers and route preview use sample coordinates — not live Google Places results.`
                : 'Markers reflect verified restaurant coordinates from your DineGo database. Live Google Directions route polylines connect in Phase 6.'}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  /* ── Header ── */
  routeHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.surfaceLow,
  },
  routeSummaryCol: {
    gap: 6,
  },
  originDestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  originDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
  },
  originText: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  destDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
  },
  destText: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  corridorMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  corridorMeta: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
  },
  pitstopCountPill: {
    backgroundColor: colors.surfaceMid,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  pitstopCountText: {
    fontSize: 10,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandSecondary,
  },

  /* ── Map ── */
  mapWrapper: {
    height: 260,
    position: 'relative',
    backgroundColor: colors.surfaceMid,
  },
  map: {
    ...StyleSheet.absoluteFill,
  },
  mapLoadingOverlay: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(14,13,12,0.8)',
    borderRadius: radius.pill,
    padding: 8,
  },
  mapLegend: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: 'rgba(14,13,12,0.82)',
    borderRadius: radius.md,
    padding: spacing.xs,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  routePreviewBadge: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  routePreviewBadgeText: {
    fontSize: 8,
    fontFamily: typography.fontFamily.bold,
    color: colors.warningText,
    letterSpacing: 0.3,
  },

  /* ── Scroll body ── */
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 40,
    gap: spacing.lg,
  },

  /* ── Stop strip ── */
  stopStrip: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  stopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceMid,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  stopChipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandSecondary,
  },
  stopChipText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandPrimary,
  },
  stopChipTextActive: {
    color: colors.onBrand,
  },
  kmBadge: {
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.xs,
  },
  kmBadgeText: {
    fontSize: 9,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandSecondary,
  },

  /* ── Selected stop drawer ── */
  selectedStopCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    gap: spacing.md,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  drawerHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  drawerTitle: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.brandPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  drawerRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(252, 211, 77, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  drawerRatingText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: '#FCD34D',
  },
  drawerBodyRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  drawerImage: {
    width: 80,
    height: 80,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMid,
  },
  drawerInfo: {
    flex: 1,
  },
  drawerName: {
    fontSize: typography.fontSize.base,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  drawerCuisine: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
    color: colors.brandSecondary,
    marginTop: 1,
  },
  drawerAddress: {
    fontSize: 10,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
    lineHeight: 14,
  },
  drawerDetourPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  drawerDetourText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.medium,
    color: '#FCD34D',
  },
  drawerActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  drawerSlotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  drawerSlotText: {
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    color: colors.warningText,
  },
  drawerBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  drawerBookBtnText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.onBrand,
  },

  /* ── Map info notice ── */
  mapInfoNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: 'rgba(123, 208, 255, 0.08)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(123, 208, 255, 0.25)',
    padding: spacing.md,
  },
  mapInfoTitle: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
    color: colors.partnerAccent,
  },
  mapInfoSubtitle: {
    fontSize: 11,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
    lineHeight: 16,
    marginTop: 2,
  },
});
