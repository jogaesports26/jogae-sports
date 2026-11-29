import { BadRequestException } from '@nestjs/common';
import type { PriceRule } from '@prisma/client';
import { quoteRange } from './availability';

export function toMinutesSinceMidnight(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

export function assertSameDay(startsAt: Date, endsAt: Date) {
  if (startsAt.toDateString() !== endsAt.toDateString()) {
    throw new BadRequestException(
      'A reserva não pode ultrapassar a meia-noite',
    );
  }
}

/** Preço cobrado pelo período. `rules`: as do dia, em ordem de início. */
export function priceForPeriod(
  rules: PriceRule[],
  startMinute: number,
  endMinute: number,
): number {
  const quote = quoteRange(
    rules.map((rule) => ({
      startMinute: rule.startMinute,
      endMinute: rule.endMinute,
      pricePerHour: Number(rule.pricePerHour),
    })),
    { start: startMinute, end: endMinute },
  );
  if (!quote) {
    throw new BadRequestException(
      'Esse horário não está disponível para reserva nessa quadra',
    );
  }
  return quote.total;
}
