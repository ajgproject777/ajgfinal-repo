import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  ActivityEvent,
  AppNotification,
  DashboardState,
  FoodOrder,
  MenuCategory,
  MenuItem,
  OrderStatus,
  OwnerUser,
  Reservation,
  ReservationStatus,
  RestaurantProfile,
  VerificationRecord,
  VerificationStatus,
} from '../types';
import { apiClient, unwrapApiResponse } from '../services/apiClient';

// ─── Backend response shapes ───────────────────────────────────────────────

interface BackendVerificationOut {
  id: string;
  restaurant_id: string;
  document_type: string;
  document_url: string;
  license_number?: string | null;
  submitted_notes?: string | null;
  status: string;
  reviewed_at?: string | null;
  admin_notes?: string | null;
  rejection_reason?: string | null;
  created_at: string;
}

interface BackendRestaurantOut {
  id: string;
  owner_id: string;
  name: string;
  tagline?: string | null;
  description?: string | null;
  cuisine?: string | null;
  price_range: string;
  rating: number;
  reviews_count: number;
  address: string;
  city?: string | null;
  phone?: string | null;
  contact_email?: string | null;
  opening_hours?: string | null;
  amenities?: string[] | null;
  is_open: boolean;
  status: string;
  latest_verification?: BackendVerificationOut | null;
}

interface BackendMenuItemOut {
  id: string;
  restaurant_id: string;
  name: string;
  description?: string | null;
  price: number;
  category: string;
  is_veg: boolean;
  is_available: boolean;
  image_uri?: string | null;
  prep_time_minutes: number;
}

interface BackendOwnerBookingOut {
  id: string;
  booking_ref: string;
  restaurant_id: string;
  restaurant_name: string;
  customer: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
  };
  booking_date: string;
  booking_time: string;
  guests: number;
  notes?: string | null;
  status: string;
  rejection_reason?: string | null;
  order_status?: string | null;
  total_amount: number;
  items: Array<{
    id: string;
    menu_item_id?: string | null;
    item_name: string;
    unit_price: number;
    quantity: number;
  }>;
  created_at: string;
  updated_at: string;
}

// ─── Mappers ───────────────────────────────────────────────────────────────

function mapVerification(v: BackendVerificationOut): VerificationRecord {
  return {
    id: v.id,
    restaurantId: v.restaurant_id,
    documentType: v.document_type,
    documentUrl: v.document_url,
    licenseNumber: v.license_number ?? null,
    submittedNotes: v.submitted_notes ?? null,
    status: v.status,
    reviewedAt: v.reviewed_at ?? null,
    adminNotes: v.admin_notes ?? null,
    rejectionReason: v.rejection_reason ?? null,
    createdAt: v.created_at,
  };
}

function normalizeVerificationStatus(status: string): VerificationStatus {
  if (
    status === 'verified' ||
    status === 'pending_verification' ||
    status === 'rejected' ||
    status === 'suspended' ||
    status === 'pending'
  ) {
    return status;
  }
  return 'pending_verification';
}

function mapRestaurant(
  r: BackendRestaurantOut,
  ownerName: string,
  prevVerification?: VerificationRecord | null
): RestaurantProfile {
  const cuisineStr = r.cuisine || 'Multi-Cuisine';
  const validPrice =
    r.price_range === '₹' || r.price_range === '₹₹' || r.price_range === '₹₹₹'
      ? r.price_range
      : '₹₹';

  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    ownerName,
    tagline: r.tagline || '',
    description: r.description || '',
    address: r.address,
    city: r.city || '',
    email: r.contact_email || '',
    phone: r.phone || '',
    cuisine: cuisineStr,
    cuisineTypes: cuisineStr
      .split(/[,&]/)
      .map((s) => s.trim())
      .filter(Boolean),
    priceRange: validPrice,
    openingHours: r.opening_hours || '10:00 AM – 10:00 PM',
    facilities: Array.isArray(r.amenities) ? r.amenities : [],
    verificationStatus: normalizeVerificationStatus(r.status),
    isOpen: r.is_open,
    rating: r.rating ?? 4.5,
    reviewsCount: r.reviews_count ?? 0,
    latestVerification: r.latest_verification
      ? mapVerification(r.latest_verification)
      : prevVerification ?? null,
  };
}

function mapMenuItem(m: BackendMenuItemOut): MenuItem {
  return {
    id: m.id,
    restaurantId: m.restaurant_id,
    name: m.name,
    description: m.description || '',
    category: m.category,
    price: m.price,
    isVeg: m.is_veg,
    isAvailable: m.is_available,
    prepTimeMinutes: m.prep_time_minutes ?? 15,
    imageUri: m.image_uri ?? null,
  };
}

function normalizeResStatus(s: string): ReservationStatus {
  if (
    s === 'pending' ||
    s === 'confirmed' ||
    s === 'completed' ||
    s === 'cancelled' ||
    s === 'rejected'
  ) {
    return s;
  }
  return 'pending';
}

function normalizeOrderStatus(s: string | null | undefined): OrderStatus {
  if (
    s === 'received' ||
    s === 'preparing' ||
    s === 'ready' ||
    s === 'completed' ||
    s === 'cancelled'
  ) {
    return s;
  }
  return 'received';
}

function mapBookingToReservation(b: BackendOwnerBookingOut): Reservation {
  const hasPreOrder = (b.items && b.items.length > 0) || Boolean(b.order_status);
  return {
    id: b.id,
    bookingRef: b.booking_ref,
    restaurantId: b.restaurant_id,
    restaurantName: b.restaurant_name,
    customerName: b.customer?.name || 'Guest',
    customerEmail: b.customer?.email || '',
    customerPhone: b.customer?.phone || '—',
    date: b.booking_date,
    time: b.booking_time,
    guests: b.guests,
    notes: b.notes || '',
    hasPreOrder,
    orderId: hasPreOrder ? b.booking_ref : null,
    status: normalizeResStatus(b.status),
    createdAt: b.created_at,
    rejectionReason: b.rejection_reason ?? undefined,
  };
}

function mapBookingToOrder(b: BackendOwnerBookingOut): FoodOrder | null {
  if ((!b.items || b.items.length === 0) && !b.order_status) {
    return null;
  }
  return {
    id: b.id,
    orderRef: b.booking_ref,
    reservationId: b.booking_ref,
    customerName: b.customer?.name || 'Guest',
    items: (b.items || []).map((item) => ({
      name: item.item_name,
      quantity: item.quantity,
      unitPrice: item.unit_price,
    })),
    totalAmount: b.total_amount,
    status: normalizeOrderStatus(b.order_status),
    placedAt: b.created_at,
  };
}

// ─── Context type ──────────────────────────────────────────────────────────

interface DashboardContextValue {
  state: DashboardState;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  clearError: () => void;
  refreshData: () => Promise<void>;
  selectRestaurant: (id: string) => void;
  // Reservations
  confirmReservation: (id: string) => Promise<void>;
  rejectReservation: (id: string, reason: string) => Promise<void>;
  completeReservation: (id: string) => Promise<void>;
  cancelReservation: (id: string) => Promise<void>;
  // Orders
  advanceOrderStatus: (id: string) => Promise<void>;
  cancelOrder: (id: string) => Promise<void>;
  // Menu
  addMenuItem: (item: Omit<MenuItem, 'id' | 'restaurantId'>) => Promise<void>;
  updateMenuItem: (
    id: string,
    patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
  ) => Promise<void>;
  deleteMenuItem: (id: string) => Promise<void>;
  toggleMenuItemAvailability: (id: string) => Promise<void>;
  // Profile
  updateProfile: (patch: Partial<RestaurantProfile>) => Promise<void>;
  setRestaurantOpen: (open: boolean) => Promise<void>;
  // Notifications
  markAllNotificationsRead: () => void;
  unreadCount: number;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

const SELECTED_REST_KEY = 'dinego_selected_restaurant_id';
const ORDER_FLOW: OrderStatus[] = ['received', 'preparing', 'ready', 'completed'];

let activityIdCounter = 100;
const newActivity = (
  description: string,
  type: ActivityEvent['type']
): ActivityEvent => ({
  id: `a-${++activityIdCounter}`,
  description,
  timestamp: new Date().toISOString(),
  type,
});

// ─── Provider ──────────────────────────────────────────────────────────────

export const DashboardProvider: React.FC<{
  ownerUser: OwnerUser;
  children: React.ReactNode;
}> = ({ ownerUser, children }) => {
  const [restaurants, setRestaurants] = useState<RestaurantProfile[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SELECTED_REST_KEY);
    } catch {
      return null;
    }
  });
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [orders, setOrders] = useState<FoodOrder[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityEvent[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(
    () => new Set()
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pushActivity = useCallback(
    (description: string, type: ActivityEvent['type']) => {
      const event = newActivity(description, type);
      setRecentActivity((prev) => [event, ...prev].slice(0, 20));
    },
    []
  );

  const loadRestaurantDetails = useCallback(async (restaurantId: string) => {
    const [bookingsRes, menuRes, verifRes] = await Promise.all([
      apiClient.get<BackendOwnerBookingOut[]>(
        `/api/v1/owner/bookings?restaurant_id=${restaurantId}`
      ),
      apiClient.get<BackendMenuItemOut[]>(
        `/api/v1/owner/restaurants/${restaurantId}/menu`
      ),
      apiClient.get<BackendVerificationOut[]>(
        `/api/v1/owner/restaurants/${restaurantId}/verification`
      ),
    ]);

    const bookingRows = unwrapApiResponse(bookingsRes, 'Could not load reservations.');
    const menuRows = unwrapApiResponse(menuRes, 'Could not load menu items.');
    const verifRows = unwrapApiResponse(
      verifRes,
      'Could not load verification records.'
    );

    const mappedReservations = bookingRows.map(mapBookingToReservation);
    const mappedOrders = bookingRows
      .map(mapBookingToOrder)
      .filter((o): o is FoodOrder => o !== null);
    const mappedMenu = menuRows.map(mapMenuItem);
    const mappedVerifs = verifRows.map(mapVerification);

    setReservations(mappedReservations);
    setOrders(mappedOrders);
    setMenuItems(mappedMenu);
    setVerifications(mappedVerifs);

    setRecentActivity((prev) => {
      if (prev.length > 0) return prev;
      return bookingRows.slice(0, 6).map((b) => ({
        id: `b-${b.id}`,
        description: `Reservation ${b.booking_ref} (${b.status}) from ${b.customer?.name || 'Guest'}`,
        timestamp: b.updated_at || b.created_at,
        type: 'reservation' as const,
      }));
    });
  }, []);

  const refreshData = useCallback(
    async (isBackground = false) => {
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const restRes = await apiClient.get<BackendRestaurantOut[]>(
          '/api/v1/owner/restaurants'
        );
        const restRows = unwrapApiResponse(
          restRes,
          'Could not load your restaurants.'
        );
        const mappedRestaurants = restRows.map((r) =>
          mapRestaurant(r, ownerUser.name)
        );
        setRestaurants(mappedRestaurants);

        let targetId = selectedRestaurantId;
        if (
          !targetId ||
          !mappedRestaurants.some((r) => r.id === targetId)
        ) {
          targetId = mappedRestaurants[0]?.id ?? null;
          setSelectedRestaurantId(targetId);
          if (targetId) {
            try {
              sessionStorage.setItem(SELECTED_REST_KEY, targetId);
            } catch {}
          }
        }

        if (targetId) {
          await loadRestaurantDetails(targetId);
        } else {
          setReservations([]);
          setOrders([]);
          setMenuItems([]);
          setVerifications([]);
        }
        setError(null);
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'Failed to load dashboard data.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [ownerUser.name, selectedRestaurantId, loadRestaurantDetails]
  );

  // Initial load & when selectedRestaurantId changes
  useEffect(() => {
    refreshData(false);
  }, [refreshData]);

  // Lightweight 20s auto-refresh so mobile bookings appear automatically
  useEffect(() => {
    if (!selectedRestaurantId) return;
    const timer = setInterval(() => {
      refreshData(true);
    }, 20000);
    return () => clearInterval(timer);
  }, [selectedRestaurantId, refreshData]);

  const selectRestaurant = useCallback((id: string) => {
    setSelectedRestaurantId(id);
    setRecentActivity([]);
    try {
      sessionStorage.setItem(SELECTED_REST_KEY, id);
    } catch {}
  }, []);

  const applyBookingUpdate = useCallback((updated: BackendOwnerBookingOut) => {
    const mappedRes = mapBookingToReservation(updated);
    setReservations((prev) =>
      prev.map((r) => (r.id === mappedRes.id ? mappedRes : r))
    );
    const mappedOrd = mapBookingToOrder(updated);
    if (mappedOrd) {
      setOrders((prev) =>
        prev.map((o) => (o.id === mappedOrd.id ? mappedOrd : o))
      );
    }
  }, []);

  // ── Reservations ─────────────────────────────────────────────────────────

  const transitionBookingStatus = useCallback(
    async (
      id: string,
      action: 'confirm' | 'reject' | 'complete' | 'cancel',
      rejectionReason?: string
    ) => {
      setError(null);
      const res = await apiClient.patch<BackendOwnerBookingOut>(
        `/api/v1/owner/bookings/${id}/status`,
        {
          action,
          ...(rejectionReason ? { rejection_reason: rejectionReason } : {}),
        }
      );
      const updated = unwrapApiResponse(
        res,
        `Could not ${action} reservation.`
      );
      applyBookingUpdate(updated);
      pushActivity(
        `Reservation ${updated.booking_ref} ${updated.status}`,
        'reservation'
      );
    },
    [applyBookingUpdate, pushActivity]
  );

  const confirmReservation = useCallback(
    (id: string) => transitionBookingStatus(id, 'confirm'),
    [transitionBookingStatus]
  );

  const rejectReservation = useCallback(
    (id: string, reason: string) =>
      transitionBookingStatus(id, 'reject', reason),
    [transitionBookingStatus]
  );

  const completeReservation = useCallback(
    (id: string) => transitionBookingStatus(id, 'complete'),
    [transitionBookingStatus]
  );

  const cancelReservation = useCallback(
    (id: string) => transitionBookingStatus(id, 'cancel'),
    [transitionBookingStatus]
  );

  // ── Orders ───────────────────────────────────────────────────────────────

  const advanceOrderStatus = useCallback(
    async (id: string) => {
      const current = orders.find((o) => o.id === id);
      if (!current) return;
      const idx = ORDER_FLOW.indexOf(current.status);
      if (idx === -1 || idx >= ORDER_FLOW.length - 1) return;
      const nextStatus = ORDER_FLOW[idx + 1];

      setError(null);
      const res = await apiClient.patch<BackendOwnerBookingOut>(
        `/api/v1/owner/bookings/${id}/order-status`,
        { order_status: nextStatus }
      );
      const updated = unwrapApiResponse(res, 'Could not advance order status.');
      applyBookingUpdate(updated);
      pushActivity(
        `Order ${updated.booking_ref} marked ${nextStatus}`,
        'order'
      );
    },
    [orders, applyBookingUpdate, pushActivity]
  );

  const cancelOrder = useCallback(
    async (id: string) => {
      setError(null);
      const res = await apiClient.patch<BackendOwnerBookingOut>(
        `/api/v1/owner/bookings/${id}/order-status`,
        { order_status: 'cancelled' }
      );
      const updated = unwrapApiResponse(res, 'Could not cancel order.');
      applyBookingUpdate(updated);
      pushActivity(`Order ${updated.booking_ref} cancelled`, 'order');
    },
    [applyBookingUpdate, pushActivity]
  );

  // ── Menu ─────────────────────────────────────────────────────────────────

  const addMenuItem = useCallback(
    async (item: Omit<MenuItem, 'id' | 'restaurantId'>) => {
      if (!selectedRestaurantId) return;
      setError(null);
      const res = await apiClient.post<BackendMenuItemOut>(
        `/api/v1/owner/restaurants/${selectedRestaurantId}/menu`,
        {
          name: item.name,
          description: item.description || null,
          price: item.price,
          category: item.category,
          is_veg: item.isVeg,
          is_available: item.isAvailable,
          prep_time_minutes: item.prepTimeMinutes || 15,
        }
      );
      const created = mapMenuItem(
        unwrapApiResponse(res, 'Could not add menu item.')
      );
      setMenuItems((prev) => [...prev, created]);
      pushActivity(`Menu item "${created.name}" added`, 'menu');
    },
    [selectedRestaurantId, pushActivity]
  );

  const updateMenuItem = useCallback(
    async (
      id: string,
      patch: Partial<Omit<MenuItem, 'id' | 'restaurantId'>>
    ) => {
      setError(null);
      const payload: Record<string, unknown> = {};
      if (patch.name !== undefined) payload.name = patch.name;
      if (patch.description !== undefined) payload.description = patch.description;
      if (patch.price !== undefined) payload.price = patch.price;
      if (patch.category !== undefined) payload.category = patch.category;
      if (patch.isVeg !== undefined) payload.is_veg = patch.isVeg;
      if (patch.isAvailable !== undefined) payload.is_available = patch.isAvailable;
      if (patch.prepTimeMinutes !== undefined) {
        payload.prep_time_minutes = patch.prepTimeMinutes;
      }

      const res = await apiClient.patch<BackendMenuItemOut>(
        `/api/v1/owner/menu/${id}`,
        payload
      );
      const updated = mapMenuItem(
        unwrapApiResponse(res, 'Could not update menu item.')
      );
      setMenuItems((prev) => prev.map((m) => (m.id === id ? updated : m)));
      pushActivity(`Menu item "${updated.name}" updated`, 'menu');
    },
    [pushActivity]
  );

  const deleteMenuItem = useCallback(
    async (id: string) => {
      setError(null);
      const existing = menuItems.find((m) => m.id === id);
      const res = await apiClient.delete(`/api/v1/owner/menu/${id}`);
      unwrapApiResponse(res, 'Could not delete menu item.');
      setMenuItems((prev) => prev.filter((m) => m.id !== id));
      pushActivity(
        existing ? `Menu item "${existing.name}" deleted` : 'Menu item deleted',
        'menu'
      );
    },
    [menuItems, pushActivity]
  );

  const toggleMenuItemAvailability = useCallback(
    async (id: string) => {
      const existing = menuItems.find((m) => m.id === id);
      if (!existing) return;
      setError(null);
      const res = await apiClient.patch<BackendMenuItemOut>(
        `/api/v1/owner/menu/${id}`,
        { is_available: !existing.isAvailable }
      );
      const updated = mapMenuItem(
        unwrapApiResponse(res, 'Could not update availability.')
      );
      setMenuItems((prev) => prev.map((m) => (m.id === id ? updated : m)));
    },
    [menuItems]
  );

  // ── Profile ──────────────────────────────────────────────────────────────

  const updateProfile = useCallback(
    async (patch: Partial<RestaurantProfile>) => {
      if (!selectedRestaurantId) return;
      setError(null);
      const payload: Record<string, unknown> = {};
      if (patch.name !== undefined) payload.name = patch.name;
      if (patch.tagline !== undefined) payload.tagline = patch.tagline;
      if (patch.description !== undefined) payload.description = patch.description;
      if (patch.address !== undefined) payload.address = patch.address;
      if (patch.city !== undefined) payload.city = patch.city;
      if (patch.phone !== undefined) payload.phone = patch.phone;
      if (patch.email !== undefined) payload.contact_email = patch.email;
      if (patch.cuisine !== undefined) payload.cuisine = patch.cuisine;
      if (patch.openingHours !== undefined) payload.opening_hours = patch.openingHours;
      if (patch.priceRange !== undefined) payload.price_range = patch.priceRange;
      if (patch.facilities !== undefined) payload.amenities = patch.facilities;
      if (patch.isOpen !== undefined) payload.is_open = patch.isOpen;

      const res = await apiClient.patch<BackendRestaurantOut>(
        `/api/v1/owner/restaurants/${selectedRestaurantId}`,
        payload
      );
      const updatedRow = unwrapApiResponse(
        res,
        'Could not update restaurant profile.'
      );
      setRestaurants((prev) =>
        prev.map((r) =>
          r.id === selectedRestaurantId
            ? mapRestaurant(updatedRow, ownerUser.name, r.latestVerification)
            : r
        )
      );
      pushActivity('Restaurant profile updated', 'profile');
    },
    [selectedRestaurantId, ownerUser.name, pushActivity]
  );

  const setRestaurantOpen = useCallback(
    async (open: boolean) => {
      await updateProfile({ isOpen: open });
    },
    [updateProfile]
  );

  // ── Notifications ────────────────────────────────────────────────────────

  const notifications: AppNotification[] = useMemo(() => {
    const items: AppNotification[] = [];
    for (const r of reservations.filter((b) => b.status === 'pending').slice(0, 5)) {
      const id = `notif-res-${r.id}`;
      items.push({
        id,
        title: 'Pending Reservation',
        message: `${r.bookingRef} — ${r.customerName} (${r.guests} guests) · ${r.date} ${r.time}`,
        time: r.createdAt,
        read: readNotificationIds.has(id),
        type: 'reservation',
      });
    }
    for (const o of orders
      .filter((ord) => ord.status === 'received' || ord.status === 'preparing')
      .slice(0, 5)) {
      const id = `notif-ord-${o.id}-${o.status}`;
      items.push({
        id,
        title: o.status === 'received' ? 'New Pre-Order' : 'Order Preparing',
        message: `${o.orderRef} from ${o.customerName} · ₹${o.totalAmount}`,
        time: o.placedAt,
        read: readNotificationIds.has(id),
        type: 'order',
      });
    }
    return items;
  }, [reservations, orders, readNotificationIds]);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotificationIds((prev) => {
      const next = new Set(prev);
      notifications.forEach((n) => next.add(n.id));
      return next;
    });
  }, [notifications]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const activeProfile = useMemo(
    () => restaurants.find((r) => r.id === selectedRestaurantId) ?? restaurants[0] ?? null,
    [restaurants, selectedRestaurantId]
  );

  const state: DashboardState = useMemo(
    () => ({
      restaurants,
      selectedRestaurantId,
      verifications,
      reservations,
      orders,
      menuItems,
      profile: activeProfile,
      notifications,
      recentActivity,
    }),
    [
      restaurants,
      selectedRestaurantId,
      verifications,
      reservations,
      orders,
      menuItems,
      activeProfile,
      notifications,
      recentActivity,
    ]
  );

  const value: DashboardContextValue = {
    state,
    loading,
    refreshing,
    error,
    clearError: () => setError(null),
    refreshData: () => refreshData(true),
    selectRestaurant,
    confirmReservation,
    rejectReservation,
    completeReservation,
    cancelReservation,
    advanceOrderStatus,
    cancelOrder,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    toggleMenuItemAvailability,
    updateProfile,
    setRestaurantOpen,
    markAllNotificationsRead,
    unreadCount,
  };

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
};

export const useDashboard = (): DashboardContextValue => {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard must be used within DashboardProvider');
  return ctx;
};

export type { MenuCategory };
