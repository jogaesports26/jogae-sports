import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { MaintenanceService } from '../courts/maintenance.service';
import { PublicCourtService } from '../courts/public-court.service';
import { ReportsService } from '../reports/reports.service';
import { AgendaRepository } from './data/agenda.repository';
import { BookingRepository } from './data/booking.repository';
import { AgendaService } from './usecases/agenda.service';
import { OwnerBookingService } from './usecases/owner-booking.service';
import { PlayerBookingService } from './usecases/player-booking.service';
import { RescheduleService } from './usecases/reschedule.service';

/** Monta os serviços da reserva e expõe os métodos num objeto só, para os cenários abaixo. */ import type { Tenant } from '../tenancy/tenant';
import { tenantFixture } from '../tenancy/testing/tenant-fixture';

const TENANT = tenantFixture();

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

function buildPrismaMock() {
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

function buildCourtsServiceMock(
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
function nextSaturdayAt(hour: number, minute = 0): Date {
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
const SATURDAY_RULES = [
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
function couponRedemptions(prisma: ReturnType<typeof buildPrismaMock>) {
  return prisma.$executeRaw.mock.calls
    .filter(([sql]: [string[]]) => sql.join('').includes('"Coupon"'))
    .map((call: unknown[]) => call[1]);
}

describe('Reservas', () => {
  let prisma: ReturnType<typeof buildPrismaMock>;
  let courtsService: ReturnType<typeof buildCourtsServiceMock>;
  let service: ReturnType<typeof buildBooking>;

  beforeEach(() => {
    prisma = buildPrismaMock();
    courtsService = buildCourtsServiceMock();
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
    service = buildBooking(
      prisma,
      courtsService as any,
      reviewsService as any,
      notificationsService as any,
      waitlistService as any,
      instructorsService as any,
      couponsService as any,
      equipmentService as any,
    );
  });

  describe('calculatePrice (private, exercised via create)', () => {
    it('somma o preço de múltiplas faixas contíguas de preço', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      const startsAt = nextSaturdayAt(14);
      const endsAt = nextSaturdayAt(16);

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      });

      expect(result.priceSnapshot).toBe(180);
    });

    it('aceita e cobra pro-rata uma reserva que termina no meio de uma faixa de preço', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      // 14:00-15:30: consome a faixa de 14-15h (R$80) inteira e meia hora da
      // faixa de 15-16h (R$100) — nenhum dos dois fins bate com fronteira de
      // regra somada; antes desse fix isso era rejeitado mesmo com 2h livres.
      const startsAt = nextSaturdayAt(14);
      const endsAt = nextSaturdayAt(15, 30);

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      });

      expect(result.priceSnapshot).toBe(130);
    });

    it('rejeita quando existe um buraco entre as faixas de preço', async () => {
      prisma.priceRule.findMany.mockResolvedValue([SATURDAY_RULES[0]]);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);

      const startsAt = nextSaturdayAt(14);
      const endsAt = nextSaturdayAt(16);

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('duração mínima', () => {
    it('rejeita reserva do dono mais curta que a duração mínima da quadra', async () => {
      courtsService.findOneOrThrow.mockResolvedValue({
        id: 'court-1',
        ownerId: 'owner-1',
        minBookingMinutes: 90,
      });

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(15).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });
  });

  describe('duração máxima', () => {
    it('rejeita reserva do dono mais longa que a duração máxima da quadra', async () => {
      courtsService.findOneOrThrow.mockResolvedValue({
        id: 'court-1',
        ownerId: 'owner-1',
        minBookingMinutes: 60,
        maxBookingMinutes: 60,
      });

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('permite reserva dentro da duração máxima quando configurada', async () => {
      courtsService.findOneOrThrow.mockResolvedValue({
        id: 'court-1',
        ownerId: 'owner-1',
        minBookingMinutes: 60,
        maxBookingMinutes: 120,
      });
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
      });

      expect(result.priceSnapshot).toBe(180);
    });
  });

  describe('conflitos de horário', () => {
    it('rejeita reserva sobreposta a outra reserva confirmada', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue({ id: 'existing' });

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(15).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejeita reserva sobreposta a um bloqueio de manutenção', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue({ id: 'block-1' });

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(15).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('ignora bloqueio de manutenção já concluído ao checar conflito', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(15).toISOString(),
      });

      expect(prisma.maintenanceBlock.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ completedAt: null }),
        }),
      );
    });

    it('rejeita reserva sobreposta a um bloqueio recorrente', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.recurringMaintenanceBlock.findFirst.mockResolvedValue({
        id: 'recurring-1',
      });

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(15).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('cupom de desconto', () => {
    let couponsService: {
      validateForOrganization: jest.Mock;
      validateForCourt: jest.Mock;
      computeDiscount: jest.Mock;
    };

    beforeEach(() => {
      couponsService = service.couponsService;
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );
    });

    it('aplica um cupom válido e registra o desconto na reserva', async () => {
      const coupon = {
        id: 'coupon-1',
        discountType: 'FIXED',
        discountValue: 20,
      };
      couponsService.validateForOrganization.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(20);

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        couponCode: 'PROMO20',
      });

      expect(couponsService.validateForOrganization).toHaveBeenCalledWith(
        'org-1',
        'PROMO20',
      );
      expect(couponsService.computeDiscount).toHaveBeenCalledWith(coupon, 180);
      expect(result.priceSnapshot).toBe(160);
      expect(result.couponId).toBe('coupon-1');
      expect(result.discountAmount).toBe(20);
      expect(couponRedemptions(prisma)).toEqual(['coupon-1']);
    });

    it('cria a reserva sem cupom quando nenhum código é informado', async () => {
      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
      });

      expect(couponsService.validateForOrganization).not.toHaveBeenCalled();
      expect(couponRedemptions(prisma)).toEqual([]);
      expect(result.priceSnapshot).toBe(180);
      expect(result.couponId).toBeUndefined();
    });

    it('rejeita quando o cupom informado é inválido/expirado/esgotado', async () => {
      couponsService.validateForOrganization.mockRejectedValue(
        new BadRequestException('Esse cupom expirou'),
      );

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
          couponCode: 'VENCIDO',
        } as any),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
      expect(couponRedemptions(prisma)).toEqual([]);
    });

    it('aplica um cupom válido em createForPlayer e incrementa o uso', async () => {
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        sport: 'FUTSAL',
        surfaceType: 'QUADRA_POLIESPORTIVA',
        hasLighting: true,
        photoUrls: [],
        owner: {},
      });
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
      const coupon = {
        id: 'coupon-2',
        discountType: 'PERCENT',
        discountValue: 10,
      };
      couponsService.validateForCourt.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(18);

      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(16).toISOString(),
        'PROMO10',
      );

      expect(couponsService.validateForCourt).toHaveBeenCalledWith(
        'court-1',
        'PROMO10',
      );
      expect(result.priceSnapshot).toBe(162);
      expect(result.couponId).toBe('coupon-2');
      expect(couponRedemptions(prisma)).toEqual(['coupon-2']);
    });
  });

  describe('aluguel de equipamento', () => {
    let equipmentService: {
      resolveForEstablishment: jest.Mock;
      resolveForCourt: jest.Mock;
    };

    beforeEach(() => {
      equipmentService = service.equipmentService;
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );
    });

    it('soma o valor dos itens de equipamento ao preço da reserva', async () => {
      const records = [
        { equipmentId: 'eq-1', name: 'Colete', unitPrice: 10, quantity: 2 },
      ];
      equipmentService.resolveForEstablishment.mockResolvedValue({
        total: 20,
        records,
      });

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        equipmentItems: [{ equipmentId: 'eq-1', quantity: 2 }],
      });

      expect(equipmentService.resolveForEstablishment).toHaveBeenCalledWith(
        'est-1',
        [{ equipmentId: 'eq-1', quantity: 2 }],
        'court-1',
      );
      expect(result.priceSnapshot).toBe(200);
      expect(result.equipmentItems).toEqual({ create: records });
    });

    it('cria a reserva sem itens quando nenhum equipamento é informado', async () => {
      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
      });

      expect(equipmentService.resolveForEstablishment).toHaveBeenCalledWith(
        'est-1',
        undefined,
        'court-1',
      );
      expect(result.priceSnapshot).toBe(180);
      expect(result.equipmentItems).toEqual({ create: [] });
    });

    it('aplica cupom e equipamento juntos — desconto só no preço da quadra', async () => {
      const couponsService = service.couponsService as {
        validateForOrganization: jest.Mock;
        computeDiscount: jest.Mock;
      };
      const coupon = {
        id: 'coupon-1',
        discountType: 'FIXED',
        discountValue: 20,
      };
      couponsService.validateForOrganization.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(20);
      equipmentService.resolveForEstablishment.mockResolvedValue({
        total: 15,
        records: [
          { equipmentId: 'eq-1', name: 'Bola', unitPrice: 15, quantity: 1 },
        ],
      });

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        couponCode: 'PROMO20',
        equipmentItems: [{ equipmentId: 'eq-1', quantity: 1 }],
      });

      // 180 (quadra) - 20 (desconto) + 15 (equipamento, sem desconto) = 175
      expect(result.priceSnapshot).toBe(175);
    });

    it('rejeita quando o item de equipamento é inválido ou indisponível', async () => {
      equipmentService.resolveForEstablishment.mockRejectedValue(
        new BadRequestException('Equipamento não encontrado ou indisponível'),
      );

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
          equipmentItems: [{ equipmentId: 'eq-inexistente', quantity: 1 }],
        } as any),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('aplica equipamento em createForPlayer', async () => {
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        sport: 'FUTSAL',
        surfaceType: 'QUADRA_POLIESPORTIVA',
        hasLighting: true,
        photoUrls: [],
        owner: {},
      });
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
      equipmentService.resolveForCourt.mockResolvedValue({
        total: 10,
        records: [
          { equipmentId: 'eq-1', name: 'Colete', unitPrice: 10, quantity: 1 },
        ],
      });

      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(16).toISOString(),
        undefined,
        [{ equipmentId: 'eq-1', quantity: 1 }],
      );

      expect(equipmentService.resolveForCourt).toHaveBeenCalledWith('court-1', [
        { equipmentId: 'eq-1', quantity: 1 },
      ]);
      expect(result.priceSnapshot).toBe(190);
    });
  });

  describe('isolamento por dono', () => {
    it('rejeita operar numa quadra que não pertence ao dono autenticado', async () => {
      await expect(
        service.create('court-1', tenantFixture(2), {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(15).toISOString(),
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createForPlayer', () => {
    beforeEach(() => {
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        sport: 'FUTSAL',
        surfaceType: 'QUADRA_POLIESPORTIVA',
        hasLighting: true,
        photoUrls: [],
        minBookingMinutes: 60,
        owner: {},
      });
    });

    it('rejeita reserva mais curta que a duração mínima da quadra', async () => {
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });

      await expect(
        service.createForPlayer(
          'court-1',
          'player-1',
          nextSaturdayAt(14).toISOString(),
          nextSaturdayAt(14, 30).toISOString(),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('cria a reserva quando o jogador do token ainda existe', async () => {
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(16).toISOString(),
      );

      expect(result.priceSnapshot).toBe(180);
    });

    it('rejeita com 401 quando o jogador do token não existe mais (sessão obsoleta)', async () => {
      prisma.player.findUnique.mockResolvedValue(null);

      await expect(
        service.createForPlayer(
          'court-1',
          'player-fantasma',
          nextSaturdayAt(14).toISOString(),
          nextSaturdayAt(16).toISOString(),
        ),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });
  });

  describe('horário no passado (validação no servidor)', () => {
    const past = (minutesAgo: number) =>
      new Date(Date.now() - minutesAgo * 60_000);
    const iso = (d: Date) => d.toISOString();

    beforeEach(() => {
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        minBookingMinutes: 60,
        owner: {},
      });
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
    });

    it('o gestor não cria reserva que começou antes de agora', async () => {
      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente',
          guestPhone: '11999990000',
          startsAt: iso(past(30)),
          endsAt: iso(new Date(past(30).getTime() + 3_600_000)),
        } as any),
      ).rejects.toThrow('Não é possível reservar um horário no passado');
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('o jogador não cria reserva no passado nem por requisição direta', async () => {
      await expect(
        service.createForPlayer(
          'court-1',
          'player-1',
          iso(past(30)),
          iso(new Date(past(30).getTime() + 3_600_000)),
        ),
      ).rejects.toThrow('Não é possível reservar um horário no passado');
      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('o gestor não reagenda para o passado', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        guestPhone: '11999990000',
        player: null,
      });
      await expect(
        service.reschedule('court-1', TENANT, 'res-1', {
          startsAt: iso(past(120)),
          endsAt: iso(new Date(past(120).getTime() + 3_600_000)),
        }),
      ).rejects.toThrow('Não é possível reagendar para um horário no passado');
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('um horário futuro continua sendo aceito', async () => {
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-ok', ...data }),
      );
      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(15).toISOString(),
      );
      expect(result.id).toBe('res-ok');
    });
  });

  describe('resumo da semana por quadra (cards de Quadras)', () => {
    const day = (offset: number, hour: number) => {
      const d = new Date();
      d.setHours(hour, 0, 0, 0);
      d.setDate(d.getDate() + offset);
      return d;
    };

    it('devolve contagem e ocupação de cada quadra com uma consulta de reservas só', async () => {
      // Todos os dias, 08h às 12h (4h por dia, 28h na semana).
      const rules = Array.from({ length: 7 }, (_, dayOfWeek) => ({
        dayOfWeek,
        startMinute: 480,
        endMinute: 720,
      }));
      prisma.court = {
        ...prisma.court,
        findMany: jest.fn().mockResolvedValue([
          { id: 'c1', priceRules: rules },
          { id: 'c2', priceRules: [] },
        ]),
      };
      prisma.reservation.findMany.mockResolvedValue([
        { courtId: 'c1', startsAt: day(1, 8), endsAt: day(1, 10) },
        { courtId: 'c1', startsAt: day(2, 8), endsAt: day(2, 9) },
      ]);

      const result = await service.getCourtsWeekSummary(TENANT);

      expect(prisma.reservation.findMany).toHaveBeenCalledTimes(1);
      expect(result).toEqual([
        { courtId: 'c1', reservationsCount: 2, occupancyRate: 0.107 },
        { courtId: 'c2', reservationsCount: 0, occupancyRate: 0 },
      ]);
    });

    it('sem quadras não consulta reservas', async () => {
      prisma.court = {
        ...prisma.court,
        findMany: jest.fn().mockResolvedValue([]),
      };
      expect(await service.getCourtsWeekSummary(TENANT)).toEqual([]);
      expect(prisma.reservation.findMany).not.toHaveBeenCalled();
    });
  });

  describe('cancelamento', () => {
    it('rejeita cancelamento a menos de 2 horas do horário reservado', async () => {
      const startsAt = new Date(Date.now() + 30 * 60 * 1000);
      prisma.reservation.findFirst.mockResolvedValue({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt,
      });

      await expect(service.cancel('court-1', TENANT, 'res-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('permite cancelamento com mais de 2 horas de antecedência', async () => {
      const startsAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
      prisma.reservation.findFirst.mockResolvedValue({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt,
      });
      prisma.reservation.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );

      const result = await service.cancel('court-1', TENANT, 'res-1');
      expect(result.status).toBe('CANCELLED');
    });

    it('rejeita cancelar uma reserva que já não está confirmada', async () => {
      prisma.reservation.findFirst.mockResolvedValue({
        id: 'res-1',
        courtId: 'court-1',
        status: 'COMPLETED',
        startsAt: new Date(Date.now() + 5 * 60 * 60 * 1000),
      });

      await expect(service.cancel('court-1', TENANT, 'res-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('reagendamento', () => {
    // Sábado aberto das 14h às 23h a R$ 100/h.
    const OPEN_RULES = [
      { startMinute: 840, endMinute: 1380, pricePerHour: 100 },
    ];
    const playerReservation = () => ({
      id: 'res-1',
      courtId: 'court-1',
      status: 'CONFIRMED',
      startsAt: nextSaturdayAt(14),
      endsAt: nextSaturdayAt(15),
      court: { name: 'Quadra 1' },
      player: { phone: '85999998888' },
    });
    const move = (from: number, to: number) => ({
      startsAt: nextSaturdayAt(from).toISOString(),
      endsAt: nextSaturdayAt(to).toISOString(),
    });

    beforeEach(() => {
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.priceRule.findMany.mockResolvedValue(OPEN_RULES);
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        minBookingMinutes: 60,
        maxBookingMinutes: 120,
      });
    });

    it('recalcula o preço quando o jogador remarca, mantendo cupom e equipamentos', async () => {
      prisma.reservation.findFirst
        .mockResolvedValueOnce(playerReservation())
        .mockResolvedValueOnce(null);
      prisma.reservation.findUniqueOrThrow.mockResolvedValue({
        coupon: { id: 'coupon-1' },
        equipmentItems: [{ unitPrice: 15, quantity: 2 }],
      });
      service.couponsService.computeDiscount.mockReturnValue(20);

      await service.rescheduleForPlayer('player-1', 'res-1', move(18, 20));

      expect(prisma.reservation.update.mock.calls[0][0].data).toMatchObject({
        priceSnapshot: 210,
        discountAmount: 20,
        reminderSentAt: null,
      });
    });

    it('recusa o jogador remarcar acima da duração máxima', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce(playerReservation());

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', move(16, 21)),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('recusa remarcar para fora do horário de funcionamento', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce(playerReservation());

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', move(8, 9)),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('recusa a reserva quando o cupom esgota entre a validação e a gravação', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.$executeRaw
        .mockResolvedValueOnce(0) // trava
        .mockResolvedValueOnce(0); // cupom sem saldo
      const coupons = service.couponsService;
      coupons.validateForOrganization.mockResolvedValue({ id: 'coupon-1' });
      coupons.computeDiscount.mockReturnValue(10);

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          ...move(14, 15),
          couponCode: 'ULTIMO',
        }),
      ).rejects.toThrow('limite de uso');

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('reagenda uma reserva do dono quando o novo horário está livre', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        guestPhone: '85999998888',
        player: null,
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce(null);
      prisma.reservation.findUnique.mockResolvedValue({
        id: 'res-1',
        status: 'CONFIRMED',
      });

      const newStartsAt = nextSaturdayAt(16);
      const newEndsAt = nextSaturdayAt(17);

      const result = await service.reschedule('court-1', TENANT, 'res-1', {
        startsAt: newStartsAt.toISOString(),
        endsAt: newEndsAt.toISOString(),
      });

      expect(prisma.reservation.update).toHaveBeenCalledWith({
        where: { id: 'res-1' },
        // O dono remarca sem mudar o valor; o lembrete volta a valer.
        data: {
          startsAt: newStartsAt,
          endsAt: newEndsAt,
          reminderSentAt: null,
        },
      });
      expect(result).toEqual({ id: 'res-1', status: 'CONFIRMED' });
    });

    it('rejeita reagendar pra um horário que conflita com outra reserva', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        guestPhone: '85999998888',
        player: null,
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce({ id: 'outra-reserva' });

      await expect(
        service.reschedule('court-1', TENANT, 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('rejeita reagendar uma reserva que não está confirmada', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CANCELLED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
      });

      await expect(
        service.reschedule('court-1', TENANT, 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeita reagendamento do jogador a menos de 2 horas do horário atual', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: new Date(Date.now() + 30 * 60 * 1000),
        endsAt: new Date(Date.now() + 90 * 60 * 1000),
        court: { name: 'Quadra 1' },
        player: { phone: '85999998888' },
      });

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('permite o jogador reagendar com mais de 2 horas de antecedência e sem conflito', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        court: { name: 'Quadra 1' },
        player: { phone: '85999998888' },
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce(null);
      prisma.reservation.findUnique.mockResolvedValue({ id: 'res-1' });

      const result = await service.rescheduleForPlayer('player-1', 'res-1', {
        startsAt: nextSaturdayAt(18).toISOString(),
        endsAt: nextSaturdayAt(19).toISOString(),
      });

      expect(result).toEqual({ id: 'res-1' });
    });
  });

  describe('status da reserva (concluída / falta)', () => {
    const pastReservation = (status = 'CONFIRMED') => ({
      id: 'res-1',
      courtId: 'court-1',
      status,
      startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() - 60 * 60 * 1000),
    });

    it('marca como CONCLUÍDA uma reserva confirmada que já começou', async () => {
      prisma.reservation.findFirst.mockResolvedValue(pastReservation());
      prisma.reservation.update.mockResolvedValue({ id: 'res-1' });

      await service.updateStatus('court-1', TENANT, 'res-1', 'COMPLETED');

      expect(prisma.reservation.update).toHaveBeenCalledWith({
        where: { id: 'res-1' },
        data: { status: 'COMPLETED' },
      });
    });

    it('marca como NO_SHOW (falta) uma reserva confirmada que já começou', async () => {
      prisma.reservation.findFirst.mockResolvedValue(pastReservation());
      prisma.reservation.update.mockResolvedValue({ id: 'res-1' });

      await service.updateStatus('court-1', TENANT, 'res-1', 'NO_SHOW');

      expect(prisma.reservation.update).toHaveBeenCalledWith({
        where: { id: 'res-1' },
        data: { status: 'NO_SHOW' },
      });
    });

    it.each(['COMPLETED', 'NO_SHOW'] as const)(
      'recusa %s em reserva futura',
      async (status) => {
        prisma.reservation.findFirst.mockResolvedValue({
          ...pastReservation(),
          startsAt: nextSaturdayAt(14),
          endsAt: nextSaturdayAt(15),
        });

        await expect(
          service.updateStatus('court-1', TENANT, 'res-1', status),
        ).rejects.toThrow(/já começou/);
        expect(prisma.reservation.update).not.toHaveBeenCalled();
      },
    );

    it.each(['CANCELLED', 'COMPLETED', 'NO_SHOW'])(
      'recusa mudar o status de uma reserva %s',
      async (current) => {
        prisma.reservation.findFirst.mockResolvedValue(
          pastReservation(current),
        );

        await expect(
          service.updateStatus('court-1', TENANT, 'res-1', 'NO_SHOW'),
        ).rejects.toThrow(BadRequestException);
        expect(prisma.reservation.update).not.toHaveBeenCalled();
      },
    );

    it('não acha a reserva de outra quadra', async () => {
      prisma.reservation.findFirst.mockResolvedValue(null);

      await expect(
        service.updateStatus('court-1', TENANT, 'res-x', 'NO_SHOW'),
      ).rejects.toThrow(NotFoundException);
    });

    it('respeita o isolamento por dono', async () => {
      await expect(
        service.updateStatus('court-1', tenantFixture(2), 'res-1', 'NO_SHOW'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });
  });

  describe('bloqueio de manutenção', () => {
    it('cria o bloqueio quando o período está livre', async () => {
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.create.mockResolvedValue({ id: 'block-1' });

      await service.createMaintenanceBlock('court-1', TENANT, {
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        reason: 'Troca da rede',
      });

      expect(prisma.maintenanceBlock.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          courtId: 'court-1',
          reason: 'Troca da rede',
        }),
      });
    });

    it('recusa horário final igual ou anterior ao inicial', async () => {
      await expect(
        service.createMaintenanceBlock('court-1', TENANT, {
          startsAt: nextSaturdayAt(15).toISOString(),
          endsAt: nextSaturdayAt(14).toISOString(),
        } as any),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.maintenanceBlock.create).not.toHaveBeenCalled();
    });

    it('recusa bloquear um período que tem reserva ativa', async () => {
      prisma.reservation.findFirst.mockResolvedValue({ id: 'res-1' });

      await expect(
        service.createMaintenanceBlock('court-1', TENANT, {
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
        } as any),
      ).rejects.toThrow(ConflictException);
      expect(prisma.maintenanceBlock.create).not.toHaveBeenCalled();
    });

    it('respeita o isolamento por dono ao criar', async () => {
      await expect(
        service.createMaintenanceBlock('court-1', tenantFixture(2), {
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
        } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('remove um bloqueio existente e recusa um inexistente', async () => {
      prisma.maintenanceBlock.findFirst.mockResolvedValueOnce({ id: 'b1' });
      prisma.maintenanceBlock.delete.mockResolvedValue({ id: 'b1' });
      await service.removeMaintenanceBlock('court-1', TENANT, 'b1');
      expect(prisma.maintenanceBlock.delete).toHaveBeenCalledWith({
        where: { id: 'b1' },
      });

      prisma.maintenanceBlock.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.removeMaintenanceBlock('court-1', TENANT, 'nao-existe'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('busca por código do comprovante', () => {
    it('rejeita código fora do formato', async () => {
      await expect(service.findByCode(TENANT, 'abc')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('busca só nas quadras do dono, pelo prefixo do id em minúsculas', async () => {
      const findFirst = jest.fn().mockResolvedValue({
        id: 'abcdef12-0000-0000-0000-000000000000',
        courtId: 'court-1',
        startsAt: new Date('2026-11-20T21:00:00Z'),
        endsAt: new Date('2026-11-20T22:00:00Z'),
        status: 'CONFIRMED',
        guestName: 'Lucas',
        player: null,
        court: { name: 'Quadra 1' },
      });
      prisma.reservation.findFirst = findFirst;
      const result = await service.findByCode(TENANT, 'ABCDEF12');
      expect(findFirst.mock.calls[0][0].where).toEqual({
        id: { startsWith: 'abcdef12' },
        court: { establishmentId: 'est-1' },
      });
      expect(result).toMatchObject({
        courtName: 'Quadra 1',
        customerName: 'Lucas',
      });
    });

    it('devolve 404 quando não existe', async () => {
      prisma.reservation.findFirst = jest.fn().mockResolvedValue(null);
      await expect(service.findByCode(TENANT, 'abcdef12')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
