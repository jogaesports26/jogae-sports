import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  TENANT,
  createScenario,
  nextSaturdayAt,
  SATURDAY_RULES,
} from '../testing/booking-fixture';
import { tenantFixture } from '../../tenancy/testing/tenant-fixture';

describe('Reservas: criação', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let courtsService: ReturnType<typeof createScenario>['courtsService'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, courtsService, service } = createScenario());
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
});
