import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  TENANT,
  createScenario,
  nextSaturdayAt,
} from '../booking/testing/booking-fixture';
import { tenantFixture } from '../tenancy/testing/tenant-fixture';

describe('Quadras: manutenção', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, service } = createScenario());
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
});
