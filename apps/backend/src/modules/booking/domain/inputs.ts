/**
 * O que os casos de uso recebem. Os DTOs da camada HTTP validam o pedido e implementam
 * estes tipos, para as regras não dependerem das classes de validação.
 */

export type PeriodInput = { startsAt: string; endsAt: string };

export type EquipmentItemInput = { equipmentId: string; quantity: number };

export type BookingExtrasInput = {
  couponCode?: string;
  equipmentItems?: EquipmentItemInput[];
};

export type OwnerReservationInput = PeriodInput &
  BookingExtrasInput & {
    guestName: string;
    guestPhone: string;
    instructorId?: string;
  };

export type PlayerReservationInput = PeriodInput & BookingExtrasInput;
