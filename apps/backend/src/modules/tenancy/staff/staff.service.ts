import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type MembershipRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../../shared/database/prisma.service';
import { BCRYPT_ROUNDS } from '../../../shared/security/bcrypt';
import type { Tenant } from '../tenant';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import {
  permissionFromRole,
  roleFromPermission,
  STAFF_ROLES,
  StaffPermission,
} from './staff-permission';

const WITH_USER = {
  user: { select: { id: true, name: true, email: true, createdAt: true } },
} as const;

interface StaffRow {
  role: MembershipRole;
  active: boolean;
  user: { id: string; name: string; email: string; createdAt: Date };
}

/** Funcionário = pessoa (`User`) com vínculo de atendente ou leitura na organização. */
@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(tenant: Tenant) {
    const rows = await this.prisma.membership.findMany({
      where: this.scope(tenant),
      include: WITH_USER,
      orderBy: { user: { name: 'asc' } },
    });
    return rows.map((row) => this.toStaff(row));
  }

  async create(tenant: Tenant, dto: CreateStaffDto) {
    const password = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      // Pessoa e vínculo numa gravação só.
      const row = await this.prisma.membership.create({
        data: {
          organization: { connect: { id: tenant.organizationId } },
          role: roleFromPermission(
            dto.permission ?? StaffPermission.MANAGE_RESERVATIONS,
          ),
          user: {
            create: {
              name: dto.name,
              email: dto.email,
              password,
              role: 'STAFF',
            },
          },
        },
        include: WITH_USER,
      });
      return this.toStaff(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Já existe uma conta com esse e-mail');
      }
      throw error;
    }
  }

  async update(
    tenant: Tenant,
    actorId: string,
    id: string,
    dto: UpdateStaffDto,
  ) {
    if (dto.permission !== undefined || dto.active !== undefined) {
      this.assertNotSelf(actorId, id);
    }
    const membershipId = await this.findOneOrThrow(id, tenant);
    const password = dto.password
      ? await bcrypt.hash(dto.password, BCRYPT_ROUNDS)
      : undefined;

    const row = await this.prisma.membership.update({
      where: { id: membershipId },
      data: {
        role: dto.permission ? roleFromPermission(dto.permission) : undefined,
        active: dto.active,
        user: {
          update: {
            name: dto.name,
            password,
            passwordChangedAt: password ? new Date() : undefined,
          },
        },
      },
      include: WITH_USER,
    });

    return this.toStaff(row);
  }

  async remove(tenant: Tenant, actorId: string, id: string) {
    this.assertNotSelf(actorId, id);
    const membershipId = await this.findOneOrThrow(id, tenant);

    const row = await this.prisma.membership.update({
      where: { id: membershipId },
      data: { active: false },
      include: WITH_USER,
    });

    return this.toStaff(row);
  }

  /** Ninguém muda o próprio papel nem se desativa: outra pessoa com acesso faz isso. */
  private assertNotSelf(actorId: string, userId: string) {
    if (actorId === userId) {
      throw new ForbiddenException('Você não pode alterar o próprio acesso');
    }
  }

  /** Só funcionários desta organização: o proprietário não é alterado por aqui. */
  private scope(tenant: Tenant) {
    return {
      organizationId: tenant.organizationId,
      role: { in: STAFF_ROLES },
    };
  }

  private async findOneOrThrow(userId: string, tenant: Tenant) {
    const row = await this.prisma.membership.findFirst({
      where: { ...this.scope(tenant), userId },
      select: { id: true },
    });

    if (!row) {
      throw new NotFoundException('Funcionário não encontrado');
    }

    return row.id;
  }

  private toStaff(row: StaffRow) {
    return {
      id: row.user.id,
      name: row.user.name,
      email: row.user.email,
      permission: permissionFromRole(row.role),
      active: row.active,
      createdAt: row.user.createdAt,
    };
  }
}
