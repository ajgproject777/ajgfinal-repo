import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { DineGoLogo } from '../components/DineGoLogo';
import { PrimaryButton } from '../components/PrimaryButton';
import { TextField } from '../components/TextField';
import { DEMO_MODE } from '../config';
import { AuthUser } from '../services/authService';
import {
  RestaurantFilters,
  RestaurantResult,
  searchAlongRoute,
} from '../services/restaurantService';
import {
  fetchRecommendations,
  RecommendationItem,
  RecommendationPriority,
} from '../services/reviewService';
import { useBooking } from '../store/bookingContext';
import { colors, radius } from '../theme';

type FilterChip = 'all' | 'open' | '₹' | '₹₹' | '₹₹₹';

const AI_PRIORITIES: { id: RecommendationPriority; label: string; icon: string }[] = [
  { id: 'balanced', label: 'Balanced', icon: 'sparkles-outline' },
  { id: 'food', label: 'Best Food', icon: 'restaurant-outline' },
  { id: 'quick_stop', label: 'Quick Stop', icon: 'flash-outline' },
  { id: 'budget', label: 'Budget', icon: 'wallet-outline' },
];

const FILTER_CHIPS: { id: FilterChip; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open Now' },
  { id: '₹', label: '₹ Budget' },
  { id: '₹₹', label: '₹₹ Moderate' },
  { id: '₹₹₹', label: '₹₹₹ Fine' },
];

function buildFilters(chip: FilterChip): RestaurantFilters {
  if (chip === 'open') return { openOnly: true };
  if (chip === '₹' || chip === '₹₹' || chip === '₹₹₹') {
    return { priceRange: chip };
  }
  return {};
}

export function HomeScreen({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const { routeSearch, setRouteSearch, setDiscoveredRestaurants } = useBooking();
  const [from, setFrom] = useState(routeSearch.from || 'Kochi');
  const [destination, setDestination] = useState(routeSearch.destination || 'Kozhikode');
  const [activePriority, setActivePriority] = useState<RecommendationPriority>('balanced');
  const [activeFilter, setActiveFilter] = useState<FilterChip>('all');
  const [errors, setErrors] = useState({ from: '', destination: '' });
  const [searchError, setSearchError] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<RestaurantResult[] | null>(null);
  const [aiMetaById, setAiMetaById] = useState<Record<string, RecommendationItem>>({});

  const firstName = user.name.trim().split(' ')[0];

  const loadRestaurants = async (
    filterChip: FilterChip,
    priority: RecommendationPriority = activePriority,
    queryFrom = from,
    queryDest = destination
  ) => {
    setLoading(true);
    setSearchError('');
    try {
      const filters = buildFilters(filterChip);
      if (DEMO_MODE) {
        const data = await searchAlongRoute(
          { from: queryFrom, destination: queryDest },
          filters
        );
        setResults(data);
        setAiMetaById({});
        setDiscoveredRestaurants(data);
      } else {
        const recs = await fetchRecommendations({
          priority,
          priceRange: filters.priceRange,
          openOnly: filters.openOnly,
        });
        const restaurants = recs.map((item) => item.restaurant);
        const metaMap: Record<string, RecommendationItem> = {};
        for (const item of recs) {
          metaMap[item.restaurant.id] = item;
        }
        setResults(restaurants);
        setAiMetaById(metaMap);
        setDiscoveredRestaurants(restaurants);
      }
    } catch (e) {
      setResults(null);
      setSearchError(e instanceof Error ? e.message : 'Search failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants('all', 'balanced');
  }, []);

  const handleSearch = async () => {
    const next = {
      from: from.trim() ? '' : 'Enter your starting point',
      destination: destination.trim() ? '' : 'Enter your destination',
    };
    setErrors(next);
    setSearchError('');
    if (next.from || next.destination) return;

    if (DEMO_MODE) {
      setRouteSearch({
        from: from.trim(),
        destination: destination.trim(),
        distanceKm: 178,
        estimatedDuration: '4 hr 15 min',
      });
    } else {
      setRouteSearch({
        from: from.trim(),
        destination: destination.trim(),
      });
    }
    await loadRestaurants(activeFilter, activePriority, from.trim(), destination.trim());
  };

  const handleSelectFilter = async (chip: FilterChip) => {
    setActiveFilter(chip);
    await loadRestaurants(chip, activePriority);
  };

  const handleSelectPriority = async (priority: RecommendationPriority) => {
    setActivePriority(priority);
    await loadRestaurants(activeFilter, priority);
  };

  const handleOpenRestaurant = (restaurantId: string) => {
    router.push(`/restaurant/${restaurantId}`);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} style={styles.flex}>
      <View style={styles.header}>
        <DineGoLogo size="sm" />
        <Pressable onPress={onSignOut} hitSlop={10} accessibilityRole="button" accessibilityLabel="Sign out">
          <Ionicons name="log-out-outline" size={22} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <Text style={styles.title}>{firstName ? `Hi, ${firstName}` : 'Welcome'}</Text>
      <Text style={styles.subtitle}>Where are you headed? We'll find restaurants and cafes along your route.</Text>

      <View style={styles.routeCard}>
        <TextField
          label="From"
          value={from}
          onChangeText={(v) => {
            setFrom(v);
            setErrors((e) => ({ ...e, from: '' }));
          }}
          placeholder="Starting point"
          error={errors.from}
        />
        <TextField
          label="Destination"
          value={destination}
          onChangeText={(v) => {
            setDestination(v);
            setErrors((e) => ({ ...e, destination: '' }));
          }}
          placeholder="Where to?"
          error={errors.destination}
        />
        <PrimaryButton title="Find restaurants along route" loadingTitle="Searching route…" loading={loading} onPress={handleSearch} />
      </View>

      {/* AI Priority Bar */}
      <View style={styles.aiPrioritySection}>
        <View style={styles.aiPriorityHeader}>
          <Ionicons name="sparkles" size={14} color="#F4A574" />
          <Text style={styles.aiPriorityLabel}>AI Ranking Priority</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.aiPriorityRow}
        >
          {AI_PRIORITIES.map((item) => {
            const isActive = activePriority === item.id;
            return (
              <Pressable
                key={item.id}
                style={[styles.aiPriorityChip, isActive && styles.aiPriorityChipActive]}
                onPress={() => handleSelectPriority(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`Rank by ${item.label}`}
              >
                <Ionicons
                  name={item.icon as any}
                  size={13}
                  color={isActive ? colors.onBrand : '#F4A574'}
                />
                <Text style={[styles.aiPriorityText, isActive && styles.aiPriorityTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Lightweight Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChipsRow}
      >
        {FILTER_CHIPS.map((chip) => {
          const isActive = activeFilter === chip.id;
          return (
            <Pressable
              key={chip.id}
              style={[styles.filterChip, isActive && styles.filterChipActive]}
              onPress={() => handleSelectFilter(chip.id)}
              accessibilityRole="button"
              accessibilityLabel={`Filter by ${chip.label}`}
            >
              <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!!searchError && (
        <View style={styles.errorBox} accessibilityRole="alert">
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      )}

      {loading && <ActivityIndicator style={{ marginTop: 24 }} color={colors.brand} />}

      {results && !loading && (
        <View style={{ marginTop: 18 }}>
          <View style={styles.resultsHeaderRow}>
            <Text style={styles.sectionTitle}>
              {results.length} restaurant{results.length === 1 ? '' : 's'} along your route
            </Text>
            <Pressable
              onPress={() => router.push('/map')}
              hitSlop={8}
              style={styles.viewMapButton}
              accessibilityRole="button"
              accessibilityLabel="View route map"
            >
              <Ionicons name="map-outline" size={14} color={colors.brand} />
              <Text style={styles.viewMapText}>View Map</Text>
            </Pressable>
          </View>
          {DEMO_MODE && <Text style={styles.sampleNote}>Sample data — live GPS routing connects to Google Maps in Phase 6.</Text>}

          {results.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="restaurant-outline" size={28} color={colors.mutedForeground} />
              <Text style={styles.emptyText}>No restaurants or cafes match the selected filter.</Text>
            </View>
          ) : (
            results.map((r) => {
              const aiMeta = aiMetaById[r.id];
              return (
              <Pressable
                key={r.id}
                style={styles.card}
                onPress={() => handleOpenRestaurant(r.id)}
                accessibilityRole="button"
                accessibilityLabel={`View details for ${r.name}`}
              >
                <View>
                  <Image source={{ uri: r.imageUri }} style={styles.cardImage} />
                  {aiMeta?.isTopPick && (
                    <View style={styles.topPickBadge}>
                      <Ionicons name="sparkles" size={11} color="#fff" />
                      <Text style={styles.topPickText}>Top AI Pick</Text>
                    </View>
                  )}
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    {aiMeta && (
                      <View style={styles.aiMatchPill}>
                        <Text style={styles.aiMatchText}>
                          {Math.round(aiMeta.aiScore)}% AI Match
                        </Text>
                      </View>
                    )}
                    {r.isSample && (
                      <View style={styles.sampleBadge}>
                        <Text style={styles.sampleBadgeText}>SAMPLE</Text>
                      </View>
                    )}
                    {r.isOpen === false && (
                      <View style={styles.closedBadge}>
                        <Text style={styles.closedBadgeText}>CLOSED</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.ratingAndCuisineRow}>
                    <View style={styles.ratingPill}>
                      <Ionicons name="star" size={12} color="#FCD34D" />
                      <Text style={styles.ratingText}>{r.rating || 4.6}</Text>
                    </View>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {r.cuisine} · {r.priceRange || '₹₹'}
                    </Text>
                  </View>

                  <View style={styles.detourRow}>
                    <Ionicons name="git-branch-outline" size={14} color={colors.mutedForeground} />
                    <Text style={styles.detourText}>
                      {r.offRouteKm} km off route ({r.detourMinutes || Math.round(r.offRouteKm * 5)} mins detour)
                    </Text>
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={styles.slotPill}>
                      <Ionicons name="time-outline" size={13} color={colors.warningText} style={{ marginRight: 4 }} />
                      <Text style={styles.slotText}>Next: {r.nextSlot}</Text>
                    </View>
                    <Pressable
                      style={styles.reserveButton}
                      onPress={() => handleOpenRestaurant(r.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`View and reserve at ${r.name}`}
                    >
                      <Text style={styles.reserveText}>View & Reserve</Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.onBrand} />
                    </Pressable>
                  </View>
                </View>
              </Pressable>
              );
            })
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: 20, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  title: { color: colors.foreground, fontSize: 26, fontWeight: '800', marginBottom: 6 },
  subtitle: { color: colors.mutedForeground, fontSize: 14, marginBottom: 20, lineHeight: 20 },
  routeCard: { backgroundColor: colors.muted, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16 },
  aiPrioritySection: { marginTop: 16 },
  aiPriorityHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  aiPriorityLabel: { color: '#F4A574', fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  aiPriorityRow: { gap: 8, paddingBottom: 2 },
  aiPriorityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(244, 165, 116, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(244, 165, 116, 0.3)',
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  aiPriorityChipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  aiPriorityText: { color: '#F4A574', fontSize: 12, fontWeight: '700' },
  aiPriorityTextActive: { color: colors.onBrand },
  topPickBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(212, 98, 26, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  topPickText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  aiMatchPill: {
    backgroundColor: 'rgba(110, 231, 183, 0.14)',
    borderColor: 'rgba(110, 231, 183, 0.35)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  aiMatchText: { color: '#6EE7B7', fontSize: 10, fontWeight: '800' },
  filterChipsRow: { gap: 8, marginTop: 12, paddingBottom: 2 },
  filterChip: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  filterChipText: { color: colors.secondaryForeground, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: colors.onBrand, fontWeight: '700' },
  errorBox: {
    backgroundColor: 'rgba(248,113,113,0.10)',
    borderColor: 'rgba(248,113,113,0.35)',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 16,
  },
  errorText: { color: colors.error, fontSize: 13 },
  emptyBox: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 24,
    marginTop: 14,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { color: colors.mutedForeground, fontSize: 13, textAlign: 'center' },
  resultsHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: colors.foreground, fontSize: 16, fontWeight: '700' },
  viewMapButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(212,98,26,0.12)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  viewMapText: { color: colors.brand, fontSize: 12, fontWeight: '700' },
  sampleNote: { color: colors.warningText, fontSize: 12, marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, marginTop: 14, overflow: 'hidden' },
  cardImage: { width: '100%', height: 150, backgroundColor: colors.muted },
  cardBody: { padding: 14 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardName: { flex: 1, color: colors.foreground, fontSize: 17, fontWeight: '700' },
  sampleBadge: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  sampleBadgeText: { color: colors.warningText, fontSize: 9, fontWeight: '700', letterSpacing: 0.8 },
  closedBadge: { backgroundColor: 'rgba(248,113,113,0.12)', borderColor: 'rgba(248,113,113,0.3)', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  closedBadgeText: { color: colors.error, fontSize: 9, fontWeight: '700', letterSpacing: 0.8 },
  ratingAndCuisineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  ratingPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(252,211,77,0.12)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  ratingText: { color: '#FCD34D', fontSize: 12, fontWeight: '700' },
  cardMeta: { color: colors.mutedForeground, fontSize: 13 },
  detourRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  detourText: { color: colors.mutedForeground, fontSize: 12 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  slotPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.warningBg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  slotText: { color: colors.warningText, fontSize: 12, fontWeight: '700' },
  reserveButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  reserveText: { color: colors.onBrand, fontSize: 13, fontWeight: '700' },
});
