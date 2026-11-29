import { SetMetadata } from '@nestjs/common';

export const CROSS_TENANT = 'database:cross-tenant';

/**
 * Rota que atravessa clientes por natureza (pública, do jogador ou de entrada no sistema).
 * Rota do painel não usa: o escopo dela vem de quem está autenticado.
 */
export const CrossTenant = () => SetMetadata(CROSS_TENANT, true);
