import { DEMO_MODE } from '../config';
import { apiClient, unwrapApiResponse } from './apiClient';

export type ParkingSlotStatus = 'vacant' | 'reserved' | 'occupied';

export interface ParkingSlotItem {
  id: string;
  slotCode: string;
  status: ParkingSlotStatus | string;
  bookingId?: string | null;
  bookingRef?: string | null;
  reservedAt?: string | null;
  releaseAfter?: string | null;
  updatedAt: string;
}

export interface RestaurantParkingSummary {
  restaurantId: string;
  restaurantName?: string | null;
  totalSlots: number;
  vacantSlots: number;
  reservedSlots: number;
  occupiedSlots: number;
  slots: ParkingSlotItem[];
}

interface BackendParkingSlotOut {
  id: string;
  slot_code: string;
  status: string;
  booking_id?: string | null;
  booking_ref?: string | null;
  reserved_at?: string | null;
  release_after?: string | null;
  updated_at: string;
}

interface BackendParkingSummaryOut {
  restaurant_id: string;
  restaurant_name?: string | null;
  total_slots: number;
  vacant_slots: number;
  reserved_slots: number;
  occupied_slots: number;
  slots: BackendParkingSlotOut[];
}

function mapSlot(s: BackendParkingSlotOut): ParkingSlotItem {
  return {
    id: s.id,
    slotCode: s.slot_code,
    status: s.status,
    bookingId: s.booking_id ?? null,
    bookingRef: s.booking_ref ?? null,
    reservedAt: s.reserved_at ?? null,
    releaseAfter: s.release_after ?? null,
    updatedAt: s.updated_at,
  };
}

function mapSummary(res: BackendParkingSummaryOut): RestaurantParkingSummary {
  return {
    restaurantId: res.restaurant_id,
    restaurantName: res.restaurant_name ?? null,
    totalSlots: res.total_slots,
    vacantSlots: res.vacant_slots,
    reservedSlots: res.reserved_slots,
    occupiedSlots: res.occupied_slots,
    slots: (res.slots || []).map(mapSlot),
  };
}

export async function fetchRestaurantParking(
  restaurantId: string
): Promise<RestaurantParkingSummary> {
  if (DEMO_MODE) {
    const now = new Date().toISOString();
    const demoSlots: ParkingSlotItem[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `demo-slot-${idx + 1}`,
      slotCode: `P${idx + 1}`,
      status: idx < 2 ? 'occupied' : 'vacant',
      updatedAt: now,
    }));
    return {
      restaurantId,
      restaurantName: 'Demo Restaurant',
      totalSlots: 8,
      vacantSlots: 6,
      reservedSlots: 0,
      occupiedSlots: 2,
      slots: demoSlots,
    };
  }

  const res = await apiClient.get<BackendParkingSummaryOut>(
    `/api/v1/restaurants/${restaurantId}/parking`,
    { auth: false }
  );
  return mapSummary(unwrapApiResponse(res, 'Could not fetch parking availability.'));
}

export async function reserveBookingParking(
  bookingId: string,
  etaMinutes?: number
): Promise<ParkingSlotItem> {
  if (DEMO_MODE) {
    return {
      id: `demo-res-${Date.now()}`,
      slotCode: 'P1',
      status: 'reserved',
      bookingId,
      reservedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  const body = etaMinutes !== undefined ? { eta_minutes: etaMinutes } : {};
  const res = await apiClient.post<BackendParkingSlotOut>(
    `/api/v1/bookings/${bookingId}/parking/reserve`,
    body
  );
  return mapSlot(unwrapApiResponse(res, 'Could not reserve parking slot.'));
}

export async function fetchSecurityParking(): Promise<RestaurantParkingSummary> {
  const res = await apiClient.get<BackendParkingSummaryOut>('/api/v1/security/parking');
  return mapSummary(unwrapApiResponse(res, 'Could not load gate parking slots.'));
}

export async function updateSecuritySlotStatus(
  slotId: string,
  status: 'vacant' | 'occupied'
): Promise<ParkingSlotItem> {
  const res = await apiClient.patch<BackendParkingSlotOut>(
    `/api/v1/security/parking/${slotId}`,
    { status }
  );
  return mapSlot(unwrapApiResponse(res, 'Could not update parking slot status.'));
}
