import { Injectable } from '@nestjs/common';
import { AgendaRepository } from '../data/agenda.repository';
import type { DayRule, MinuteRange } from '../domain/availability';

/** Uma quadra num dia: funcionamento e ocupações, em minutos desde a meia-noite. */
export type CourtDay = {
  name: string;
  sport: string;
  minDuration: number;
  rules: DayRule[];
  busy: MinuteRange[];
};

/** O que está aberto e o que está ocupado num dia, para quem informa horários livres. */
@Injectable()
export class AvailabilityService {
  constructor(private readonly agenda: AgendaRepository) {}

  /** `dayStart`: meia-noite do dia consultado, no fuso do servidor. */
  async courtsOfDay(slug: string, dayStart: Date): Promise<CourtDay[]> {
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const courts = await this.agenda.activeCourtsOfDay(slug, dayStart, dayEnd);

    const toMinute = (date: Date) =>
      Math.min(
        1440,
        Math.max(0, Math.round((date.getTime() - dayStart.getTime()) / 60000)),
      );
    const toRange = (period: { startsAt: Date; endsAt: Date }) => ({
      start: toMinute(period.startsAt),
      end: toMinute(period.endsAt),
    });

    return courts.map((court) => ({
      name: court.name,
      sport: court.sport,
      minDuration: court.minBookingMinutes,
      rules: court.priceRules.map((rule) => ({
        startMinute: rule.startMinute,
        endMinute: rule.endMinute,
        pricePerHour: Number(rule.pricePerHour),
      })),
      busy: [
        ...court.reservations.map(toRange),
        ...court.maintenanceBlocks.map(toRange),
        ...court.recurringMaintenanceBlocks.map((block) => ({
          start: block.startMinute,
          end: block.endMinute,
        })),
      ],
    }));
  }
}
