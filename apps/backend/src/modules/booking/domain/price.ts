import { BadRequestException } from '@nestjs/common';
import type { PriceRule } from '@prisma/client';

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

/** Soma o preço de cada trecho do período. `rules`: as do dia, em ordem de início. */
export function priceForPeriod(
  rules: PriceRule[],
  startMinute: number,
  endMinute: number,
): number {
  let cursor = startMinute;
  let total = 0;

  while (cursor < endMinute) {
    const rule = rules.find(
      (r) => r.startMinute <= cursor && r.endMinute > cursor,
    );
    if (!rule) {
      throw new BadRequestException(
        'Esse horário não está disponível para reserva nessa quadra',
      );
    }

    const segmentEnd = Math.min(rule.endMinute, endMinute);
    const hours = (segmentEnd - cursor) / 60;
    total += Number(rule.pricePerHour) * hours;
    cursor = segmentEnd;
  }

  return Math.round(total * 100) / 100;
}
