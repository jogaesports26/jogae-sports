import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { CreateInstructorDto } from './dto/create-instructor.dto';
import { UpdateInstructorDto } from './dto/update-instructor.dto';
import type { Tenant } from '../../tenancy/tenant';

@Injectable()
export class InstructorsService {
  constructor(private readonly prisma: PrismaService) {}

  findAllByOwner(tenant: Tenant) {
    return this.prisma.instructor.findMany({
      where: { establishmentId: tenant.establishmentId },
      orderBy: { name: 'asc' },
    });
  }

  create(tenant: Tenant, dto: CreateInstructorDto) {
    return this.prisma.instructor.create({
      data: {
        organizationId: tenant.organizationId,
        establishmentId: tenant.establishmentId,
        name: dto.name,
        phone: dto.phone,
      },
    });
  }

  async update(tenant: Tenant, id: string, dto: UpdateInstructorDto) {
    await this.findOneOrThrow(id, tenant);

    return this.prisma.instructor.update({
      where: { id },
      data: dto,
    });
  }

  async remove(tenant: Tenant, id: string) {
    await this.findOneOrThrow(id, tenant);

    return this.prisma.instructor.update({
      where: { id },
      data: { active: false },
    });
  }

  async findOneOrThrow(id: string, tenant: Tenant) {
    const instructor = await this.prisma.instructor.findFirst({
      where: { id, establishmentId: tenant.establishmentId },
    });

    if (!instructor) {
      throw new NotFoundException('Instrutor não encontrado');
    }

    return instructor;
  }
}
