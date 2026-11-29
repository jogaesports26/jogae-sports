import { createHmac, randomInt } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../shared/database/prisma.service';
import { AttemptLimiter } from '../../../shared/rate-limit/attempt-limiter';
import { isOtpDevCodeExposed } from '../../../shared/config/env';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_WINDOW_MS = 10 * 60 * 1000;
const MAX_OTP_REQUESTS = 3;
const MAX_VERIFY_FAILURES = 5;

const tooMany = (message: string) =>
  new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

const invalidCode = () =>
  new UnauthorizedException('Código inválido ou expirado');

// O banco guarda só o HMAC: um código de 6 dígitos com hash simples seria descoberto por força bruta
// por quem lesse a tabela; sem o segredo do servidor, não.
const hashOtp = (phone: string, code: string) =>
  createHmac('sha256', process.env.JWT_SECRET ?? '')
    .update(`otp:${phone}:${code}`)
    .digest('hex');

@Injectable()
export class PlayerAuthService {
  // Em memória (instância única). Limites por telefone, somados ao throttler por IP.
  private readonly requests = new AttemptLimiter(
    MAX_OTP_REQUESTS,
    OTP_WINDOW_MS,
  );
  private readonly failures = new AttemptLimiter(
    MAX_VERIFY_FAILURES,
    OTP_WINDOW_MS,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async requestOtp(phone: string) {
    if (!this.requests.hit(phone)) {
      throw tooMany(
        'Muitos códigos solicitados. Tente novamente em alguns minutos.',
      );
    }

    const code = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.prisma.otpCode.create({
      data: { phone, code: hashOtp(phone, code), expiresAt },
    });

    // Sem provedor de SMS/WhatsApp configurado ainda (ver card "Notificações" do Trello).
    // O código só volta na resposta se OTP_EXPOSE_DEV_CODE=true (ambiente de demonstração,
    // com dados fictícios). Deve ficar desligada antes de qualquer cliente real.
    return isOtpDevCodeExposed()
      ? { message: 'Código enviado', devCode: code }
      : { message: 'Código enviado' };
  }

  async verifyOtp(phone: string, code: string) {
    // Conta a tentativa antes de consultar o banco, para chamadas simultâneas não passarem do limite.
    if (!this.failures.hit(phone)) {
      throw tooMany('Muitas tentativas. Solicite um novo código mais tarde.');
    }

    const otp = await this.prisma.otpCode.findFirst({
      where: {
        phone,
        code: hashOtp(phone, code),
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) {
      throw invalidCode();
    }

    // Só uma de várias chamadas com o mesmo código consegue marcá-lo como usado.
    const { count } = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count !== 1) {
      throw invalidCode();
    }

    this.failures.reset(phone);

    const player = await this.prisma.player.upsert({
      where: { phone },
      update: { phoneVerifiedAt: new Date() },
      create: { phone, phoneVerifiedAt: new Date() },
    });

    const accessToken = this.jwtService.sign({
      sub: player.id,
      phone: player.phone,
      role: 'PLAYER',
    });

    return {
      accessToken,
      player: { id: player.id, phone: player.phone, name: player.name },
    };
  }

  async getProfile(playerId: string) {
    const player = await this.prisma.player.findUniqueOrThrow({
      where: { id: playerId },
    });
    return { id: player.id, phone: player.phone, name: player.name };
  }

  async updateName(playerId: string, name: string) {
    const player = await this.prisma.player.update({
      where: { id: playerId },
      data: { name },
    });
    return { id: player.id, phone: player.phone, name: player.name };
  }
}
