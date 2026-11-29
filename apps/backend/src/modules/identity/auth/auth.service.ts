import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../../../shared/database/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { RESERVED_SLUGS } from '../../storefront/reserved-slugs';
import { BCRYPT_ROUNDS } from '../../../shared/security/bcrypt';
import { isResetTokenExposed } from '../../../shared/config/env';
import {
  buildStoredTheme,
  resolveTheme,
  type StoredTheme,
  type ThemeInput,
} from '../../storefront/theme/theme.util';
import type { Tenant } from '../../tenancy/tenant';

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const GENERIC_RESET_MESSAGE =
  'Se esse e-mail existir, enviaremos um link de redefinição.';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Já existe uma conta com esse e-mail');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    // Quem se cadastra nasce com a própria organização, uma unidade e o vínculo de proprietário.
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          password: passwordHash,
          role: 'COURT_OWNER',
        },
      });
      await tx.organization.create({
        data: {
          name: dto.name,
          establishments: { create: {} },
          memberships: { create: { userId: created.id, role: 'OWNER' } },
        },
      });
      return created;
    });

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // A equipe entra pela própria porta (/staff-auth/login).
    if (!user || user.role === 'STAFF') {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);

    if (!passwordMatches) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    return this.buildAuthResponse(user);
  }

  async getProfile(userId: string, tenant: Tenant) {
    const [user, unit] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.establishment.findUniqueOrThrow({
        where: { id: tenant.establishmentId },
      }),
    ]);

    // Mesmo formato de antes: o painel não muda.
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      establishmentName: unit.name,
      establishmentPhone: unit.phone,
      establishmentAddress: unit.address,
      establishmentSlug: unit.slug,
      monthlyRevenueGoal: unit.monthlyRevenueGoal
        ? Number(unit.monthlyRevenueGoal)
        : null,
      aboutDescription: unit.aboutDescription,
      coverPhotoUrl: unit.coverPhotoUrl,
      amenities: unit.amenities,
      theme: (unit.theme as StoredTheme | null) ?? null,
    };
  }

  async updateProfile(userId: string, tenant: Tenant, dto: UpdateProfileDto) {
    if (dto.establishmentSlug && RESERVED_SLUGS.has(dto.establishmentSlug)) {
      throw new BadRequestException(
        'Esse link é reservado pelo sistema, escolha outro',
      );
    }
    const data: Prisma.EstablishmentUpdateInput = {
      name: dto.establishmentName,
      phone: dto.establishmentPhone,
      address: dto.establishmentAddress,
      slug: dto.establishmentSlug,
      monthlyRevenueGoal: dto.monthlyRevenueGoal,
      aboutDescription: dto.aboutDescription,
      coverPhotoUrl: dto.coverPhotoUrl,
      amenities: dto.amenities,
    };

    if (dto.theme !== undefined) {
      data.theme = buildStoredTheme(
        dto.theme,
        await this.currentTheme(tenant),
      ) as unknown as Prisma.InputJsonValue;
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.establishment.update({
          where: { id: tenant.establishmentId },
          data,
        });
        // A organização acompanha o nome do estabelecimento (há uma unidade por organização).
        const name = dto.establishmentName?.trim();
        if (name) {
          await tx.organization.update({
            where: { id: tenant.organizationId },
            data: { name },
          });
        }
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Esse link já está em uso, escolha outro');
      }
      throw error;
    }

    return this.getProfile(userId, tenant);
  }

  private async currentTheme(tenant: Tenant) {
    const unit = await this.prisma.establishment.findUniqueOrThrow({
      where: { id: tenant.establishmentId },
      select: { theme: true },
    });
    return unit.theme as StoredTheme | null;
  }

  /** Calcula o tema sem gravar — alimenta o preview ao vivo do painel. */
  previewTheme(input: ThemeInput) {
    return resolveTheme(input);
  }

  /** Volta pra uma versão anterior do tema (índice 0 = a mais recente do histórico). */
  async restoreTheme(tenant: Tenant, index: number) {
    const current = await this.currentTheme(tenant);
    const target = current?.history?.[index];
    if (!current || !target) {
      throw new BadRequestException('Versão de tema não encontrada.');
    }
    const restored = buildStoredTheme(target, current);
    await this.prisma.establishment.update({
      where: { id: tenant.establishmentId },
      data: { theme: restored as unknown as Prisma.InputJsonValue },
    });
    return restored;
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Funcionário tem a senha trocada por quem administra a equipe.
    if (!user || user.role === 'STAFF') {
      // Não revela se o e-mail existe ou não — mesma resposta nos dois casos.
      return { message: GENERIC_RESET_MESSAGE };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    // Sem provedor de e-mail transacional configurado ainda (ver card "Recuperação de
    // Senha" do Trello). O token só volta na resposta em desenvolvimento, com a variável ligada.
    return isResetTokenExposed()
      ? { message: GENERIC_RESET_MESSAGE, devResetToken: rawToken }
      : { message: GENERIC_RESET_MESSAGE };
  }

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const invalidLink = () =>
      new BadRequestException('Link inválido ou expirado');

    const resetToken = await this.prisma.passwordResetToken.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    });

    if (!resetToken) {
      throw invalidLink();
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await this.prisma.$transaction(async (tx) => {
      // Marca o token antes de trocar a senha: só uma de várias chamadas simultâneas passa.
      const { count } = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (count !== 1) {
        throw invalidLink();
      }
      await tx.user.update({
        where: { id: resetToken.userId },
        // passwordChangedAt derruba as sessões abertas com a senha antiga (JwtAuthGuard).
        data: { password: passwordHash, passwordChangedAt: new Date() },
      });
    });

    return { message: 'Senha redefinida com sucesso' };
  }

  private buildAuthResponse(user: {
    id: string;
    name: string;
    email: string;
    role: string;
  }) {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }
}
