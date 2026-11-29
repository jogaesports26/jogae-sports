import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TENANT, createScenario } from '../testing/booking-fixture';

describe('Reservas: agenda', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, service } = createScenario());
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
