import {
  ArgumentsHost,
  Catch,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/** Restrição do banco que impede duas reservas no mesmo horário. */
const OVERLAP_CONSTRAINT = 'Reservation_no_overlap';

// P2025 (registro que devia existir pra um update/delete não existe mais) e
// P2003 (violação de foreign key num create) só acontecem, hoje, quando o
// `sub`/`playerId` de um JWT ainda válido aponta pra um User/Player que já
// foi apagado do banco — sessão obsoleta, não um erro do cliente. Sem isso
// esses casos vazavam como 500 genérico em vez de pedir login de novo.
// O Prisma não dá código à violação de exclusão: ela chega como erro "desconhecido".
@Catch(
  Prisma.PrismaClientKnownRequestError,
  Prisma.PrismaClientUnknownRequestError,
)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(
    exception:
      | Prisma.PrismaClientKnownRequestError
      | Prisma.PrismaClientUnknownRequestError,
    host: ArgumentsHost,
  ) {
    if (exception.message.includes(OVERLAP_CONSTRAINT)) {
      super.catch(
        new ConflictException('Já existe uma reserva nesse horário'),
        host,
      );
      return;
    }

    const code = 'code' in exception ? exception.code : undefined;
    if (code === 'P2025' || code === 'P2003') {
      super.catch(new UnauthorizedException('Sessão expirada'), host);
      return;
    }

    super.catch(exception, host);
  }
}
