import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { PlatformAdmin } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../../shared/database/prisma.service';
import { asPlatform } from '../../../shared/database/tenant-scope';
import { BCRYPT_ROUNDS } from '../../../shared/security/bcrypt';
import { platformConfig, type PlatformConfig } from '../platform-config';
import { open } from './secret-box';
import { matchTotp } from './totp';

export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60 * 1000;
const CHALLENGE_TTL = '5m';
const SESSION_TTL = '8h';

export interface PlatformSession {
  id: string;
  username: string;
  name: string;
}

type Purpose = 'platform-2fa' | 'platform';
interface Token {
  sub: string;
  sv: number;
  purpose: Purpose;
}

// Mesma resposta para tudo: não revela se o usuário existe, o que errou ou se está bloqueado.
const refused = () =>
  new UnauthorizedException('Usuário, senha ou código inválidos');
const expired = () => new UnauthorizedException('Sessão expirada');

@Injectable()
export class PlatformAuthService {
  private readonly jwt = new JwtService({});
  // Compara mesmo quando o usuário não existe, para o tempo de resposta não denunciar.
  private readonly decoy = bcrypt.hash('senha-que-ninguem-tem', BCRYPT_ROUNDS);

  constructor(private readonly prisma: PrismaService) {}

  /** Passo 1: senha certa devolve um comprovante curto, que só serve para enviar o código. */
  async login(username: string, password: string) {
    const config = this.config();
    const admin = await asPlatform(() =>
      this.prisma.platformAdmin.findUnique({
        where: { username: username.trim().toLowerCase() },
      }),
    );
    // A vaga é reservada antes de conferir: tentativas simultâneas não passam do limite.
    const claimed = !!admin?.active && (await this.claimAttempt(admin));
    const matches = await bcrypt.compare(
      password,
      admin?.passwordHash ?? (await this.decoy),
    );
    if (!admin || !claimed) throw refused();
    if (!matches) {
      await this.registerFailure(admin, 'password');
      throw refused();
    }
    // A senha certa devolve a vaga, mas não zera as falhas: só a entrada completa zera.
    await this.releaseAttempt(admin);
    return {
      challengeToken: this.sign(config, admin, 'platform-2fa', CHALLENGE_TTL),
    };
  }

  /** Passo 2: o código do autenticador abre a sessão. */
  async verify(challengeToken: string, code: string) {
    const config = this.config();
    const admin = await this.fromToken(config, challengeToken, 'platform-2fa');
    if (!(await this.claimAttempt(admin))) throw refused();

    const step = matchTotp(
      open(admin.totpSecret, config.totpKey),
      code,
      Date.now(),
      admin.totpLastStep,
    );
    // Gasta o código numa gravação só: de duas chamadas simultâneas, uma passa.
    const spent =
      step === null
        ? 0
        : (
            await asPlatform(() =>
              this.prisma.platformAdmin.updateMany({
                where: {
                  id: admin.id,
                  OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
                },
                data: {
                  totpLastStep: step,
                  failedAttempts: 0,
                  lockedUntil: null,
                },
              }),
            )
          ).count;
    if (spent !== 1) {
      await this.registerFailure(admin, 'code');
      throw refused();
    }
    await this.record(admin.id, 'platform.login');
    return {
      accessToken: this.sign(config, admin, 'platform', SESSION_TTL),
      admin: { username: admin.username, name: admin.name },
    };
  }

  /** Quem é o dono da sessão, conferido no banco a cada pedido. */
  async session(accessToken: string): Promise<PlatformSession> {
    const admin = await this.fromToken(this.config(), accessToken, 'platform');
    return { id: admin.id, username: admin.username, name: admin.name };
  }

  /** Sair derruba todas as sessões desta conta. */
  async logout(adminId: string) {
    await asPlatform(() =>
      this.prisma.platformAdmin.update({
        where: { id: adminId },
        data: { sessionVersion: { increment: 1 } },
      }),
    );
    await this.record(adminId, 'platform.logout');
  }

  async changePassword(adminId: string, current: string, next: string) {
    const admin = await asPlatform(() =>
      this.prisma.platformAdmin.findUniqueOrThrow({ where: { id: adminId } }),
    );
    if (!(await this.claimAttempt(admin))) throw refused();
    if (!(await bcrypt.compare(current, admin.passwordHash))) {
      await this.registerFailure(admin, 'password');
      // 400 e não 401: a sessão continua válida, só a senha atual está errada.
      throw new BadRequestException('Senha atual incorreta');
    }
    await this.releaseAttempt(admin);
    const passwordHash = await bcrypt.hash(next, BCRYPT_ROUNDS);
    await asPlatform(() =>
      this.prisma.platformAdmin.update({
        where: { id: adminId },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      }),
    );
    await this.record(adminId, 'platform.password');
  }

  private config(): PlatformConfig {
    const config = platformConfig();
    if (!config) throw new NotFoundException();
    return config;
  }

  /** Reserva uma das tentativas permitidas. Falso: conta bloqueada ou no limite. */
  private async claimAttempt(admin: PlatformAdmin): Promise<boolean> {
    const { count } = await asPlatform(() =>
      this.prisma.platformAdmin.updateMany({
        where: {
          id: admin.id,
          failedAttempts: { lt: MAX_FAILURES },
          OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }],
        },
        data: { failedAttempts: { increment: 1 } },
      }),
    );
    if (count === 1) return true;
    await this.lockIfAtLimit(admin);
    return false;
  }

  private async releaseAttempt(admin: PlatformAdmin) {
    await asPlatform(() =>
      this.prisma.platformAdmin.updateMany({
        where: { id: admin.id, failedAttempts: { gt: 0 } },
        data: { failedAttempts: { decrement: 1 } },
      }),
    );
  }

  /** A tentativa reservada continua contada. */
  private async registerFailure(
    admin: PlatformAdmin,
    step: 'password' | 'code',
  ) {
    await this.record(admin.id, 'platform.login_failed', { step });
    await this.lockIfAtLimit(admin);
  }

  private async lockIfAtLimit(admin: PlatformAdmin) {
    // Uma gravação condicional: o bloqueio acontece e é registrado uma vez só.
    const { count } = await asPlatform(() =>
      this.prisma.platformAdmin.updateMany({
        where: { id: admin.id, failedAttempts: { gte: MAX_FAILURES } },
        data: {
          failedAttempts: 0,
          lockedUntil: new Date(Date.now() + LOCK_MS),
        },
      }),
    );
    if (count === 1) await this.record(admin.id, 'platform.locked');
  }

  private sign(
    config: PlatformConfig,
    admin: PlatformAdmin,
    purpose: Purpose,
    expiresIn: '5m' | '8h',
  ) {
    const token: Token = {
      sub: admin.id,
      sv: admin.sessionVersion,
      purpose,
    };
    return this.jwt.sign(token, { secret: config.jwtSecret, expiresIn });
  }

  private async fromToken(
    config: PlatformConfig,
    raw: string,
    purpose: Purpose,
  ) {
    let token: Token;
    try {
      token = await this.jwt.verifyAsync<Token>(raw, {
        secret: config.jwtSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw expired();
    }
    if (token.purpose !== purpose) throw expired();
    const admin = await asPlatform(() =>
      this.prisma.platformAdmin.findUnique({ where: { id: token.sub } }),
    );
    if (!admin || !admin.active || admin.sessionVersion !== token.sv) {
      throw expired();
    }
    return admin;
  }

  private record(
    adminId: string,
    action: string,
    metadata: Record<string, string> = {},
  ) {
    return asPlatform(() =>
      this.prisma.auditLog.create({
        data: {
          actorType: 'PLATFORM',
          actorId: adminId,
          action,
          metadata,
        },
      }),
    );
  }
}
