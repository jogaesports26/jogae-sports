import { ForbiddenException } from '@nestjs/common';
import type { OrganizationStatus } from '@prisma/client';

/** Estabelecimento suspenso não recebe reserva, remarcação nem fila de espera pela lojinha. */
export function assertAcceptingBookings(status?: OrganizationStatus) {
  if (status === 'SUSPENDED') {
    throw new ForbiddenException(
      'Este estabelecimento não está aceitando reservas no momento.',
    );
  }
}
