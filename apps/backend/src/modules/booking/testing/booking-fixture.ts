import { NotFoundException } from '@nestjs/common';
import { MaintenanceService } from '../../courts/maintenance.service';
import { PublicCourtService } from '../../courts/public-court.service';
import { ReportsService } from '../../reports/reports.service';
import { AgendaRepository } from '../data/agenda.repository';
import { BookingRepository } from '../data/booking.repository';
import { AgendaService } from '../usecases/agenda.service';
import { OwnerBookingService } from '../usecases/owner-booking.service';
import { PlayerBookingService } from '../usecases/player-booking.service';
import { RescheduleService } from '../usecases/reschedule.service';

import type { Tenant } from '../../tenancy/tenant';
import { tenantFixture } from '../../tenancy/testing/tenant-fixture';

/** Monta os serviços da reserva e expõe os métodos num objeto só, para os cenários abaixo. */

export const TENANT = tenantFixture();

function buildBooking(
  prisma: any,
  courts: any,
  reviews: any,
  notifications: any,
  waitlist: any,
  instructors: any,
  coupons: any,
  equipment: any,
) {
  const bookings = new BookingRepository(prisma);
  const agenda = new AgendaRepository(prisma);
  const publicCourts = new PublicCourtService(prisma, reviews);
  const rescheduling = new RescheduleService(bookings, coupons);
  const parts = [
    new OwnerBookingService(
      courts,
      bookings,
      rescheduling,
      notifications,
      waitlist,
      instructors,
      coupons,
      equipment,
    ),
    new PlayerBookingService(
      publicCourts,
      bookings,
      agenda,
      rescheduling,
      notifications,
      waitlist,
      coupons,
      equipment,
    ),
    new AgendaService(agenda, courts, publicCourts),
    new MaintenanceService(prisma, courts),
    new ReportsService(prisma),
    publicCourts,
  ];
  const methods = Object.fromEntries(
    parts.flatMap((part: object) =>
      Object.getOwnPropertyNames(Object.getPrototypeOf(part))
        .filter((name) => name !== 'constructor')
        .map((name) => [name, (part as any)[name].bind(part)]),
    ),
  );
  return {
    ...methods,
    couponsService: coupons,
    equipmentService: equipment,
  } as any;
}

export function buildPrismaMock() {
  const mock: any = {
    priceRule: { findMany: jest.fn() },
    reservation: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ coupon: null, equipmentItems: [] }),
    },
    maintenanceBlock: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
    },
    recurringMaintenanceBlock: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    coupon: {
      update: jest.fn(),
    },
    equipment: {
      findMany: jest.fn(),
    },
    court: {
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        organizationId: 'org-1',
        establishment: { organization: { status: 'ACTIVE' } },
      }),
    },
    player: { findUnique: jest.fn() },
  };
  // Trava da quadra e baixa do cupom são SQL direto; 1 = uma linha alterada.
  mock.$executeRaw = jest.fn().mockResolvedValue(1);
  // Ficha do cliente (INSERT ... ON CONFLICT).
  mock.$queryRaw = jest.fn().mockResolvedValue([{ id: 'customer-1' }]);
  mock.$transaction = jest.fn((callback: (tx: unknown) => unknown) =>
    callback(mock),
  );
  return mock;
}

export function buildCourtsServiceMock(
  court: {
    id: string;
    ownerId: string;
    minBookingMinutes?: number;
    maxBookingMinutes?: number | null;
  } | null = {
    id: 'court-1',
    ownerId: 'owner-1',
    minBookingMinutes: 60,
  },
) {
  return {
    findOneOrThrow: jest
      .fn()
      .mockImplementation((courtId: string, tenant: Tenant) => {
        if (
          !court ||
          court.id !== courtId ||
          court.ownerId !== `owner-${tenant.establishmentId.slice(4)}`
        ) {
          throw new NotFoundException('Quadra não encontrada');
        }
        return Promise.resolve(court);
      }),
  };
}

// Sempre o próximo sábado a partir de "agora", nunca uma data fixa — testes que
// dependem de "isso é no futuro" (ex: `startsAt.getTime() < Date.now()` no
// service) não podem travar em uma data de calendário específica que
// inevitavelmente vira passado.
export function nextSaturdayAt(hour: number, minute = 0): Date {
  const date = new Date();
  // Sempre um sábado FUTURO, nunca hoje — mesmo que hoje já seja sábado. Isso
  // evita uma corrida entre chamadas com horas diferentes (ex: nextSaturdayAt(14)
  // e nextSaturdayAt(16) chamadas quando "agora" está entre as duas: uma decide
  // "já passou, pula pra semana que vem" e a outra não, gerando startsAt > endsAt).
  const daysUntilSaturday = (6 - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntilSaturday);
  date.setHours(hour, minute, 0, 0);
  return date;
}

// Faixas de preço do sábado, 14:00-16:00, em dois blocos contíguos de 1h.
export const SATURDAY_RULES = [
  {
    id: 'r1',
    courtId: 'court-1',
    dayOfWeek: 6,
    startMinute: 840,
    endMinute: 900,
    pricePerHour: 80,
  },
  {
    id: 'r2',
    courtId: 'court-1',
    dayOfWeek: 6,
    startMinute: 900,
    endMinute: 960,
    pricePerHour: 100,
  },
];

/** Ids dos cupons baixados (o SQL de baixa é o único $executeRaw que fala em "Coupon"). */
export function couponRedemptions(prisma: ReturnType<typeof buildPrismaMock>) {
  return prisma.$executeRaw.mock.calls
    .filter(([sql]: [string[]]) => sql.join('').includes('"Coupon"'))
    .map((call: unknown[]) => call[1]);
}

/** Um cenário novo, com o banco e os vizinhos de mentira. Cada teste monta o seu. */
export function createScenario() {
  const prisma = buildPrismaMock();
  const courtsService = buildCourtsServiceMock();
  const reviewsService = {
    getSummary: jest
      .fn()
      .mockResolvedValue({ averageRating: null, reviewCount: 0 }),
    getSummaryForCourts: jest.fn(),
  };
  const notificationsService = {
    notifyReservationConfirmed: jest.fn().mockResolvedValue(undefined),
    notifyReservationCancelled: jest.fn().mockResolvedValue(undefined),
    notifyReservationRescheduled: jest.fn().mockResolvedValue(undefined),
  };
  const waitlistService = {
    notifyForFreedSlot: jest.fn().mockResolvedValue(null),
  };
  const instructorsService = {
    findOneOrThrow: jest.fn(),
  };
  const couponsService = {
    validateForOrganization: jest.fn(),
    validateForCourt: jest.fn(),
    computeDiscount: jest.fn(),
  };
  const equipmentService = {
    resolveForEstablishment: jest
      .fn()
      .mockResolvedValue({ total: 0, records: [] }),
    resolveForCourt: jest.fn().mockResolvedValue({ total: 0, records: [] }),
  };
  const service = buildBooking(
    prisma,
    courtsService as any,
    reviewsService as any,
    notificationsService as any,
    waitlistService as any,
    instructorsService as any,
    couponsService as any,
    equipmentService as any,
  );
  return { prisma, courtsService, service };
}
