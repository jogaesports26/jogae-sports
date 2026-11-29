import { BadRequestException } from '@nestjs/common';

export function assertMinDuration(
  minBookingMinutes: number,
  startsAt: Date,
  endsAt: Date,
) {
  const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
  if (durationMinutes < minBookingMinutes) {
    throw new BadRequestException(
      `Essa quadra exige uma reserva de pelo menos ${minBookingMinutes} minutos`,
    );
  }
}

export function assertMaxDuration(
  maxBookingMinutes: number | null | undefined,
  startsAt: Date,
  endsAt: Date,
) {
  if (maxBookingMinutes == null) return;
  const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
  if (durationMinutes > maxBookingMinutes) {
    throw new BadRequestException(
      `Essa quadra aceita reservas de no máximo ${maxBookingMinutes} minutos`,
    );
  }
}
