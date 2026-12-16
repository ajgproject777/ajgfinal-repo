// ─── Existing API types ────────────────────────────────────────────────────
export interface BackendHealth {
  status: string;
  app: string;
  version: string;
  environment: string;
  database?: string;
}

export interface ApiResponse<T = unknown> {
  data: T | null;
  error: string | null;
  status: number;
}

// ─── Navigation ────────────────────────────────────────────────────────────
export type NavPage =
  | 'overview'
  | 'reservations'
  | 'orders'
  | 'menu'
  | 'reviews'
  | 'profile'
  | 'settings';

// ─── Auth ──────────────────────────────────────────────────────────────────
export interface OwnerUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: 'owner' | 'admin';
  avatarInitials: string;
}

// ─── Verification ──────────────────────────────────────────────────────────
export interface VerificationRecord {
  id: string;
  restaurantId: string;
  documentType: string;
  documentUrl: string;
  licenseNumber: string | null;
  submittedNotes: string | null;
  status: 'pending' | 'approved' | 'rejected' | string;
  reviewedAt: string | null;
  adminNotes: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

// ─── Reservation ───────────────────────────────────────────────────────────
export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'rejected';

export interface Reservation {
  id: string;           // UUID
  bookingRef: string;   // e.g. DG-2026-8942
  restaurantId: string;
  restaurantName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  date: string;
  time: string;
  guests: number;
  notes: string;
  hasPreOrder: boolean;
  orderId: string | null;
  status: ReservationStatus;
  createdAt: string;    // ISO datetime
  rejectionReason?: string;
}

// ─── Food Order ────────────────────────────────────────────────────────────
export type OrderStatus =
  | 'received'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export interface OrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface FoodOrder {
  id: string;           // Booking UUID (for PATCH /order-status)
  orderRef: string;     // Display ref e.g. DG-2026-8942
  reservationId: string | null;
  customerName: string;
  items: OrderItem[];
  totalAmount: number;
  status: OrderStatus;
  placedAt: string;     // ISO datetime
}

// ─── Menu ──────────────────────────────────────────────────────────────────
export type MenuCategory =
  | 'Starters'
  | 'Main Course'
  | 'Breads'
  | 'Rice'
  | 'Beverages'
  | 'Desserts';

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: MenuCategory | string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  prepTimeMinutes: number;
  imageUri?: string | null;
}

// ─── Restaurant Profile ────────────────────────────────────────────────────
export type VerificationStatus =
  | 'verified'
  | 'pending_verification'
  | 'pending'
  | 'rejected'
  | 'suspended';

export interface RestaurantProfile {
  id: string;
  ownerId: string;
  name: string;
  ownerName: string;
  tagline: string;
  description: string;
  address: string;
  city: string;
  email: string;
  phone: string;
  cuisine: string;
  cuisineTypes: string[];
  priceRange: '₹' | '₹₹' | '₹₹₹';
  openingHours: string;
  facilities: string[];
  verificationStatus: VerificationStatus;
  isOpen: boolean;
  rating: number;
  reviewsCount: number;
  latestVerification: VerificationRecord | null;
}

// ─── Notification ──────────────────────────────────────────────────────────
export interface AppNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: 'reservation' | 'order' | 'system';
}

// ─── Dashboard state ───────────────────────────────────────────────────────
export interface DashboardState {
  restaurants: RestaurantProfile[];
  selectedRestaurantId: string | null;
  verifications: VerificationRecord[];
  reservations: Reservation[];
  orders: FoodOrder[];
  menuItems: MenuItem[];
  profile: RestaurantProfile | null;
  notifications: AppNotification[];
  recentActivity: ActivityEvent[];
}

export interface ActivityEvent {
  id: string;
  description: string;
  timestamp: string;
  type: 'reservation' | 'order' | 'menu' | 'profile' | 'system';
}
