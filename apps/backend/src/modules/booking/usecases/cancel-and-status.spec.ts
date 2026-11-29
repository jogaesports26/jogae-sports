import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  TENANT,
  createScenario,
  nextSaturdayAt,
} from '../testing/booking-fixture';
import { tenantFixture } from '../../tenancy/testing/tenant-fixture';

describe('Reservas: cancelamento e status', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, service } = createScenario());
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
});
