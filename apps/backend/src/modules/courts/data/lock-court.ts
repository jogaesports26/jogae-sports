import type { Prisma } from '@prisma/client';

/** Serializa as gravações de uma quadra até o fim da transação. */
export async function lockCourt(tx: Prisma.TransactionClient, courtId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${courtId}))`;
}
