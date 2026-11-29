import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../../shared/database/prisma.service';
import {
  permissionFromRole,
  STAFF_ROLES,
} from '../../tenancy/staff/staff-permission';
import { StaffLoginDto } from './dto/staff-login.dto';

@Injectable()
export class StaffAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: StaffLoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        memberships: {
          where: { active: true, role: { in: STAFF_ROLES } },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });
    const membership = user?.memberships[0];

    if (!user || user.role !== 'STAFF' || !membership) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    const permission = permissionFromRole(membership.role);
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: 'STAFF',
      permission,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: 'STAFF',
        permission,
      },
    };
  }
}
