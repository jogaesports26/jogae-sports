-- Banco final do modelo multi-cliente: sai o dono antigo, entram as proteções no próprio banco.
-- Sem volta simples: retornar à versão anterior exige restaurar o backup.
-- O arquivo inteiro vale como uma transação (não usar COMMIT nem comandos fora de transação).

-- Os gatilhos preenchiam organização e unidade a partir de ownerId; a API passa a gravar direto.
DROP TRIGGER "Court_fill_tenant" ON "Court";
DROP TRIGGER "Instructor_fill_tenant" ON "Instructor";
DROP TRIGGER "Equipment_fill_tenant" ON "Equipment";
DROP TRIGGER "Coupon_fill_tenant" ON "Coupon";
DROP FUNCTION jogae_fill_establishment();
DROP FUNCTION jogae_fill_organization();

-- Reservas e itens herdam a organização da quadra. Cupom ou instrutor de outro cliente faz a
-- migração falhar nas chaves compostas, sem perder nada.
ALTER TABLE "Reservation" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "ReservationEquipment" ADD COLUMN "organizationId" TEXT;
UPDATE "Reservation" r SET "organizationId" = c."organizationId" FROM "Court" c WHERE c."id" = r."courtId";
UPDATE "ReservationEquipment" i SET "organizationId" = r."organizationId" FROM "Reservation" r WHERE r."id" = i."reservationId";

-- As datas sem fuso foram gravadas em UTC pelo Prisma: a conversão diz isso explicitamente.

-- DropForeignKey
ALTER TABLE "Coupon" DROP CONSTRAINT "Coupon_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "Court" DROP CONSTRAINT "Court_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "Equipment" DROP CONSTRAINT "Equipment_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "Establishment" DROP CONSTRAINT "Establishment_legacyOwnerId_fkey";

-- DropForeignKey
ALTER TABLE "Instructor" DROP CONSTRAINT "Instructor_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "Organization" DROP CONSTRAINT "Organization_legacyOwnerId_fkey";

-- DropForeignKey
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_couponId_fkey";

-- DropForeignKey
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_courtId_fkey";

-- DropForeignKey
ALTER TABLE "Reservation" DROP CONSTRAINT "Reservation_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "ReservationEquipment" DROP CONSTRAINT "ReservationEquipment_equipmentId_fkey";

-- DropForeignKey
ALTER TABLE "ReservationEquipment" DROP CONSTRAINT "ReservationEquipment_reservationId_fkey";

-- DropIndex
DROP INDEX "Coupon_organizationId_idx";

-- DropIndex
DROP INDEX "Coupon_ownerId_code_key";

-- DropIndex
DROP INDEX "Coupon_ownerId_idx";

-- DropIndex
DROP INDEX "Court_ownerId_idx";

-- DropIndex
DROP INDEX "Equipment_ownerId_idx";

-- DropIndex
DROP INDEX "Establishment_legacyOwnerId_key";

-- DropIndex
DROP INDEX "Instructor_ownerId_idx";

-- DropIndex
DROP INDEX "Organization_legacyOwnerId_key";

-- AlterTable
ALTER TABLE "Coupon" DROP COLUMN "ownerId",
ALTER COLUMN "validFrom" SET DATA TYPE TIMESTAMPTZ(3) USING "validFrom" AT TIME ZONE 'UTC',
ALTER COLUMN "validUntil" SET DATA TYPE TIMESTAMPTZ(3) USING "validUntil" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "organizationId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Court" DROP COLUMN "ownerId",
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "establishmentId" SET NOT NULL,
ALTER COLUMN "organizationId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Equipment" DROP COLUMN "ownerId",
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "establishmentId" SET NOT NULL,
ALTER COLUMN "organizationId" SET NOT NULL;

-- AlterTable
ALTER TABLE "Establishment" DROP COLUMN "legacyOwnerId",
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Instructor" DROP COLUMN "ownerId",
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "establishmentId" SET NOT NULL,
ALTER COLUMN "organizationId" SET NOT NULL;

-- AlterTable
ALTER TABLE "MaintenanceBlock" ALTER COLUMN "startsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "startsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "endsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "endsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "completedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "completedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Membership" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Organization" DROP COLUMN "legacyOwnerId",
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "OtpCode" ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3) USING "expiresAt" AT TIME ZONE 'UTC',
ALTER COLUMN "consumedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "consumedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "PasswordResetToken" ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3) USING "expiresAt" AT TIME ZONE 'UTC',
ALTER COLUMN "usedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "usedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Player" ALTER COLUMN "phoneVerifiedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "phoneVerifiedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "PriceRule" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "RecurringMaintenanceBlock" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Reservation" ALTER COLUMN "organizationId" SET NOT NULL,
ALTER COLUMN "startsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "startsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "endsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "endsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "cancelledAt" SET DATA TYPE TIMESTAMPTZ(3) USING "cancelledAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "reminderSentAt" SET DATA TYPE TIMESTAMPTZ(3) USING "reminderSentAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "ReservationEquipment" ALTER COLUMN "organizationId" SET NOT NULL,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Review" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "ownerRepliedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "ownerRepliedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC',
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "updatedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "passwordChangedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "passwordChangedAt" AT TIME ZONE 'UTC';

-- AlterTable
ALTER TABLE "Waitlist" ALTER COLUMN "startsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "startsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "endsAt" SET DATA TYPE TIMESTAMPTZ(3) USING "endsAt" AT TIME ZONE 'UTC',
ALTER COLUMN "notifiedAt" SET DATA TYPE TIMESTAMPTZ(3) USING "notifiedAt" AT TIME ZONE 'UTC',
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3) USING "createdAt" AT TIME ZONE 'UTC';

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_organizationId_code_key" ON "Coupon"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_id_organizationId_key" ON "Coupon"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Court_id_organizationId_key" ON "Court"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_id_organizationId_key" ON "Equipment"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Instructor_id_organizationId_key" ON "Instructor"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_id_organizationId_key" ON "Reservation"("id", "organizationId");

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_courtId_organizationId_fkey" FOREIGN KEY ("courtId", "organizationId") REFERENCES "Court"("id", "organizationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_instructorId_organizationId_fkey" FOREIGN KEY ("instructorId", "organizationId") REFERENCES "Instructor"("id", "organizationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_couponId_organizationId_fkey" FOREIGN KEY ("couponId", "organizationId") REFERENCES "Coupon"("id", "organizationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReservationEquipment" ADD CONSTRAINT "ReservationEquipment_reservationId_organizationId_fkey" FOREIGN KEY ("reservationId", "organizationId") REFERENCES "Reservation"("id", "organizationId") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReservationEquipment" ADD CONSTRAINT "ReservationEquipment_equipmentId_organizationId_fkey" FOREIGN KEY ("equipmentId", "organizationId") REFERENCES "Equipment"("id", "organizationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Duas reservas válidas nunca ocupam o mesmo horário da mesma quadra, mesmo com erro na API.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_period_check" CHECK ("endsAt" > "startsAt");
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_no_overlap"
  EXCLUDE USING gist ("courtId" WITH =, tstzrange("startsAt", "endsAt") WITH &&)
  WHERE ("status" <> 'CANCELLED');

-- A ligação equipamento-quadra (tabela implícita do Prisma) só aceita a mesma unidade.
CREATE FUNCTION jogae_equipment_court_same_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Court" c JOIN "Equipment" e ON e."establishmentId" = c."establishmentId"
    WHERE c."id" = NEW."A" AND e."id" = NEW."B"
  ) THEN
    RAISE EXCEPTION 'equipamento e quadra de unidades diferentes' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "_EquipmentCourts" l
             JOIN "Court" c ON c."id" = l."A" JOIN "Equipment" e ON e."id" = l."B"
             WHERE c."establishmentId" <> e."establishmentId") THEN
    RAISE EXCEPTION 'há equipamento ligado a quadra de outra unidade';
  END IF;
END $$;

CREATE TRIGGER "EquipmentCourts_same_unit" BEFORE INSERT OR UPDATE ON "_EquipmentCourts"
FOR EACH ROW EXECUTE FUNCTION jogae_equipment_court_same_unit();
