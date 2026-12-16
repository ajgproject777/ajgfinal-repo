import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import {
  Booking,
  BookingStatus,
  CartItem,
  MenuItem,
  RestaurantData,
  INITIAL_SAMPLE_BOOKINGS,
  MOCK_MENU_ITEMS,
} from '../data/mockData';
import { DEMO_MODE, HERO_IMAGE_URI } from '../config';
import { apiClient, unwrapApiResponse } from '../services/apiClient';
import { useAuth } from './auth';

export interface NewBookingInput {
  restaurantId: string;
  restaurantName: string;
  restaurantImage: string;
  cuisine: string;
  address: string;
  date: string;
  time: string;
  guests: number;
  notes?: string;
  items: CartItem[];
  totalAmount: number;
}

export interface RouteSearchState {
  from: string;
  destination: string;
  distanceKm?: number;
  estimatedDuration?: string;
}

interface BackendBookingItemOut {
  id: string;
  menu_item_id?: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
}

interface BackendBookingOut {
  id: string;
  booking_ref: string;
  user_id: string;
  restaurant_id: string;
  restaurant?: {
    id: string;
    name: string;
    cuisine?: string | null;
    address: string;
    image_uri?: string | null;
  } | null;
  booking_date: string;
  booking_time: string;
  guests: number;
  notes?: string | null;
  status: string;
  rejection_reason?: string | null;
  order_status?: string | null;
  total_amount: number;
  has_review?: boolean;
  parking_slot_code?: string | null;
  items: BackendBookingItemOut[];
  created_at: string;
  updated_at: string;
}

function normalizeBookingStatus(status: string): BookingStatus {
  if (
    status === 'pending' ||
    status === 'confirmed' ||
    status === 'rejected' ||
    status === 'completed' ||
    status === 'cancelled'
  ) {
    return status;
  }
  return 'pending';
}

function mapBackendBooking(b: BackendBookingOut): Booking {
  const restId = b.restaurant_id;
  return {
    id: b.id,
    bookingRef: b.booking_ref,
    restaurantId: restId,
    restaurantName: b.restaurant?.name || 'Restaurant',
    restaurantImage: b.restaurant?.image_uri || HERO_IMAGE_URI,
    cuisine: b.restaurant?.cuisine || 'Dining',
    address: b.restaurant?.address || '',
    date: b.booking_date,
    time: b.booking_time,
    guests: b.guests,
    notes: b.notes || undefined,
    rejectionReason: b.rejection_reason ?? null,
    orderStatus: b.order_status ?? null,
    items: (b.items || []).map((item) => ({
      menuItem: {
        id: item.menu_item_id || item.id,
        restaurantId: restId,
        name: item.item_name,
        description: '',
        price: item.unit_price,
        category: 'Main Course',
        isVeg: true,
        isAvailable: true,
        imageUri: HERO_IMAGE_URI,
        prepTimeMinutes: 15,
      },
      quantity: item.quantity,
    })),
    totalAmount: b.total_amount,
    hasReview: Boolean(b.has_review),
    parkingSlotCode: b.parking_slot_code ?? null,
    status: normalizeBookingStatus(b.status),
    createdAt: b.created_at,
    isSimulated: false,
  };
}

interface BookingContextType {
  // Cart
  cart: Record<string, CartItem[]>;
  addToCart: (restaurantId: string, item: MenuItem) => void;
  removeFromCart: (restaurantId: string, itemId: string) => void;
  updateQuantity: (restaurantId: string, itemId: string, quantity: number) => void;
  clearCart: (restaurantId: string) => void;
  getCart: (restaurantId: string) => CartItem[];
  getCartSummary: (restaurantId: string) => { count: number; subtotal: number; items: CartItem[] };

  // Bookings
  bookings: Booking[];
  bookingsLoading: boolean;
  bookingsError: string | null;
  refreshBookings: () => Promise<void>;
  createBooking: (input: NewBookingInput) => Promise<Booking>;
  cancelBooking: (id: string) => Promise<boolean>;
  markBookingReviewed: (id: string) => void;
  assignBookingParkingSlot: (id: string, slotCode: string) => void;
  getBookingById: (id: string) => Booking | undefined;

  // Discovered restaurants & Active Route
  discoveredRestaurants: RestaurantData[];
  setDiscoveredRestaurants: (restaurants: RestaurantData[]) => void;
  routeSearch: RouteSearchState;
  setRouteSearch: (state: RouteSearchState) => void;

  // Owner demo state
  menuCatalog: Record<string, MenuItem[]>;
  toggleItemAvailability: (restaurantId: string, itemId: string) => void;
}

const BookingContext = createContext<BookingContextType | undefined>(undefined);

export function BookingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<Record<string, CartItem[]>>({});
  const [bookings, setBookings] = useState<Booking[]>(
    DEMO_MODE ? INITIAL_SAMPLE_BOOKINGS : []
  );
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [discoveredRestaurants, setDiscoveredRestaurants] = useState<RestaurantData[]>([]);
  const [menuCatalog, setMenuCatalog] = useState<Record<string, MenuItem[]>>(MOCK_MENU_ITEMS);
  const [routeSearch, setRouteSearch] = useState<RouteSearchState>(
    DEMO_MODE
      ? {
          from: 'Kochi (Edappally)',
          destination: 'Kozhikode (Calicut)',
          distanceKm: 178,
          estimatedDuration: '4 hr 15 min',
        }
      : {
          from: 'Kochi',
          destination: 'Kozhikode',
        }
  );

  const refreshBookings = useCallback(async () => {
    if (DEMO_MODE) return;
    if (!user) {
      setBookings([]);
      setBookingsError(null);
      return;
    }

    setBookingsLoading(true);
    setBookingsError(null);
    try {
      const res = await apiClient.get<BackendBookingOut[]>('/api/v1/bookings/me');
      const rows = unwrapApiResponse(res, 'Could not load your bookings.');
      setBookings(rows.map(mapBackendBooking));
    } catch (err) {
      setBookingsError(err instanceof Error ? err.message : 'Could not load your bookings.');
    } finally {
      setBookingsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (DEMO_MODE) return;
    if (user) {
      refreshBookings();
    } else {
      setBookings([]);
      setCart({});
      setBookingsError(null);
    }
  }, [user, refreshBookings]);

  // Cart operations
  const addToCart = (restaurantId: string, item: MenuItem) => {
    if (!item.isAvailable) return;
    setCart((prev) => {
      const currentList = prev[restaurantId] || [];
      const existingIndex = currentList.findIndex((ci) => ci.menuItem.id === item.id);
      if (existingIndex > -1) {
        const updated = [...currentList];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + 1,
        };
        return { ...prev, [restaurantId]: updated };
      }
      return {
        ...prev,
        [restaurantId]: [...currentList, { menuItem: item, quantity: 1 }],
      };
    });
  };

  const removeFromCart = (restaurantId: string, itemId: string) => {
    setCart((prev) => {
      const currentList = prev[restaurantId] || [];
      const existing = currentList.find((ci) => ci.menuItem.id === itemId);
      if (!existing) return prev;
      if (existing.quantity > 1) {
        return {
          ...prev,
          [restaurantId]: currentList.map((ci) =>
            ci.menuItem.id === itemId ? { ...ci, quantity: ci.quantity - 1 } : ci
          ),
        };
      }
      return {
        ...prev,
        [restaurantId]: currentList.filter((ci) => ci.menuItem.id !== itemId),
      };
    });
  };

  const updateQuantity = (restaurantId: string, itemId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => ({
        ...prev,
        [restaurantId]: (prev[restaurantId] || []).filter((ci) => ci.menuItem.id !== itemId),
      }));
      return;
    }
    setCart((prev) => ({
      ...prev,
      [restaurantId]: (prev[restaurantId] || []).map((ci) =>
        ci.menuItem.id === itemId ? { ...ci, quantity } : ci
      ),
    }));
  };

  const clearCart = (restaurantId: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[restaurantId];
      return copy;
    });
  };

  const getCart = (restaurantId: string): CartItem[] => {
    return cart[restaurantId] || [];
  };

  const getCartSummary = (restaurantId: string) => {
    const items = cart[restaurantId] || [];
    const count = items.reduce((acc, ci) => acc + ci.quantity, 0);
    const subtotal = items.reduce((acc, ci) => acc + ci.menuItem.price * ci.quantity, 0);
    return { count, subtotal, items };
  };

  // Booking operations
  const createBooking = async (input: NewBookingInput): Promise<Booking> => {
    if (DEMO_MODE) {
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const ref = `DG-2026-${randomSuffix}`;
      const newBooking: Booking = {
        id: ref,
        bookingRef: ref,
        restaurantId: input.restaurantId,
        restaurantName: input.restaurantName,
        restaurantImage: input.restaurantImage,
        cuisine: input.cuisine,
        address: input.address,
        date: input.date,
        time: input.time,
        guests: Math.max(1, input.guests),
        notes: input.notes,
        items: input.items,
        totalAmount: input.totalAmount,
        status: 'confirmed',
        createdAt: new Date().toISOString(),
        isSimulated: true,
      };

      setBookings((prev) => [newBooking, ...prev]);
      clearCart(input.restaurantId);
      return newBooking;
    }

    const res = await apiClient.post<BackendBookingOut>('/api/v1/bookings', {
      restaurant_id: input.restaurantId,
      booking_date: input.date,
      booking_time: input.time,
      guests: Math.max(1, input.guests),
      notes: input.notes?.trim() || null,
      items: input.items.map((ci) => ({
        menu_item_id: ci.menuItem.id,
        quantity: ci.quantity,
      })),
    });

    const created = mapBackendBooking(
      unwrapApiResponse(res, 'Could not create reservation.')
    );
    setBookings((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
    clearCart(input.restaurantId);
    return created;
  };

  const cancelBooking = async (id: string): Promise<boolean> => {
    if (DEMO_MODE) {
      let updated = false;
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id === id && b.status !== 'cancelled') {
            updated = true;
            return { ...b, status: 'cancelled' as const };
          }
          return b;
        })
      );
      return updated;
    }

    const res = await apiClient.patch<BackendBookingOut>(
      `/api/v1/bookings/${id}/cancel`
    );
    const updatedBooking = mapBackendBooking(
      unwrapApiResponse(res, 'Could not cancel reservation.')
    );
    setBookings((prev) =>
      prev.map((b) => (b.id === updatedBooking.id ? updatedBooking : b))
    );
    return true;
  };

  const markBookingReviewed = (id: string) => {
    setBookings((prev) =>
      prev.map((b) =>
        b.id === id || b.bookingRef === id ? { ...b, hasReview: true } : b
      )
    );
  };

  const assignBookingParkingSlot = (id: string, slotCode: string) => {
    setBookings((prev) =>
      prev.map((b) =>
        b.id === id || b.bookingRef === id ? { ...b, parkingSlotCode: slotCode } : b
      )
    );
  };

  const getBookingById = (id: string): Booking | undefined => {
    return bookings.find((b) => b.id === id || b.bookingRef === id);
  };

  // Owner demo state updates
  const toggleItemAvailability = (restaurantId: string, itemId: string) => {
    setMenuCatalog((prev) => {
      const items = prev[restaurantId] || [];
      const updated = items.map((item) =>
        item.id === itemId ? { ...item, isAvailable: !item.isAvailable } : item
      );
      return { ...prev, [restaurantId]: updated };
    });
  };

  return (
    <BookingContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        getCart,
        getCartSummary,
        bookings,
        bookingsLoading,
        bookingsError,
        refreshBookings,
        createBooking,
        cancelBooking,
        markBookingReviewed,
        assignBookingParkingSlot,
        getBookingById,
        discoveredRestaurants,
        setDiscoveredRestaurants,
        routeSearch,
        setRouteSearch,
        menuCatalog,
        toggleItemAvailability,
      }}
    >
      {children}
    </BookingContext.Provider>
  );
}

export function useBooking(): BookingContextType {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error('useBooking must be used within a BookingProvider');
  }
  return context;
}
