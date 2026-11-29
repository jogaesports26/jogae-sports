import type { Prisma } from '@prisma/client';

/** Telefone como chave da ficha: só dígitos. */
export const normalizePhone = (phone: string) => phone.replace(/\D/g, '');

/**
 * Abre a ficha do cliente na organização, ou acha a que existe, e devolve o id. É um comando só
 * no banco, para duas reservas simultâneas do mesmo telefone não criarem fichas repetidas. O nome
 * já gravado vale (a arena pode corrigi-lo na ficha); a reserva só preenche ficha sem nome.
 */
export async function ensureCustomer(
  tx: Prisma.TransactionClient,
  data: {
    organizationId: string;
    phone: string;
    name?: string | null;
    playerId?: string;
  },
): Promise<string | undefined> {
  const phone = normalizePhone(data.phone);
  if (!phone) return undefined;
  const name = data.name?.trim() || null;
  const playerId = data.playerId ?? null;

  const rows = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO "Customer" ("id", "organizationId", "phone", "name", "playerId")
    VALUES (gen_random_uuid()::text, ${data.organizationId}, ${phone}, ${name}, ${playerId})
    ON CONFLICT ("organizationId", "phone") DO UPDATE SET
      "name" = COALESCE("Customer"."name", EXCLUDED."name"),
      "playerId" = COALESCE(EXCLUDED."playerId", "Customer"."playerId"),
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING "id"`;
  return rows[0].id;
}
