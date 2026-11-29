import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/database/prisma.service';
import { CourtsService } from './courts.service';
import { lockCourt } from './data/lock-court';
import { CreateMaintenanceBlockDto } from './dto/create-maintenance-block.dto';
import { UpdateMaintenanceBlockDto } from './dto/update-maintenance-block.dto';
import type { Tenant } from '../tenancy/tenant';

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtsService: CourtsService,
  ) {}

  async createMaintenanceBlock(
    courtId: string,
    tenant: Tenant,
    dto: CreateMaintenanceBlockDto,
  ) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await lockCourt(tx, courtId);

      const overlapping = await tx.reservation.findFirst({
        where: {
          courtId,
          status: { not: 'CANCELLED' },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });

      if (overlapping) {
        throw new ConflictException(
          'Existe uma reserva confirmada nesse período — cancele-a antes de bloquear o horário',
        );
      }

      return tx.maintenanceBlock.create({
        data: { courtId, startsAt, endsAt, reason: dto.reason },
      });
    });
  }

  async removeMaintenanceBlock(
    courtId: string,
    tenant: Tenant,
    blockId: string,
  ) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    const block = await this.prisma.maintenanceBlock.findFirst({
      where: { id: blockId, courtId },
    });
    if (!block) {
      throw new NotFoundException('Bloqueio não encontrado');
    }

    return this.prisma.maintenanceBlock.delete({ where: { id: blockId } });
  }

  async listMaintenanceHistory(courtId: string, tenant: Tenant) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    return this.prisma.maintenanceBlock.findMany({
      where: { courtId },
      orderBy: { startsAt: 'desc' },
    });
  }

  async updateMaintenanceBlock(
    courtId: string,
    tenant: Tenant,
    blockId: string,
    dto: UpdateMaintenanceBlockDto,
  ) {
    await this.courtsService.findOneOrThrow(courtId, tenant);

    const block = await this.prisma.maintenanceBlock.findFirst({
      where: { id: blockId, courtId },
    });
    if (!block) {
      throw new NotFoundException('Bloqueio não encontrado');
    }

    return this.prisma.maintenanceBlock.update({
      where: { id: blockId },
      data: {
        cost: dto.cost,
        completedAt: dto.completedAt ? new Date(dto.completedAt) : undefined,
      },
    });
  }
}
