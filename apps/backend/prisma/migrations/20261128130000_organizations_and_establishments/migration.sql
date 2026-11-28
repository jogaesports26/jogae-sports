-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'ATTENDANT', 'VIEWER');

-- AlterTable
ALTER TABLE "Coupon" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "Court" ADD COLUMN     "establishmentId" TEXT,
ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "Equipment" ADD COLUMN     "establishmentId" TEXT,
ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "Instructor" ADD COLUMN     "establishmentId" TEXT,
ADD COLUMN     "organizationId" TEXT;

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legacyOwnerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Establishment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legacyOwnerId" TEXT,
    "slug" TEXT,
    "name" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "aboutDescription" TEXT,
    "coverPhotoUrl" TEXT,
    "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "theme" JSONB,
    "monthlyRevenueGoal" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Establishment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_legacyOwnerId_key" ON "Organization"("legacyOwnerId");

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_legacyOwnerId_key" ON "Establishment"("legacyOwnerId");

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_slug_key" ON "Establishment"("slug");

-- CreateIndex
CREATE INDEX "Establishment_organizationId_idx" ON "Establishment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_id_organizationId_key" ON "Establishment"("id", "organizationId");

-- CreateIndex
CREATE INDEX "Membership_organizationId_idx" ON "Membership"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_organizationId_key" ON "Membership"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "Coupon_organizationId_idx" ON "Coupon"("organizationId");

-- CreateIndex
CREATE INDEX "Court_establishmentId_idx" ON "Court"("establishmentId");

-- CreateIndex
CREATE INDEX "Court_organizationId_idx" ON "Court"("organizationId");

-- CreateIndex
CREATE INDEX "Equipment_establishmentId_idx" ON "Equipment"("establishmentId");

-- CreateIndex
CREATE INDEX "Equipment_organizationId_idx" ON "Equipment"("organizationId");

-- CreateIndex
CREATE INDEX "Instructor_establishmentId_idx" ON "Instructor"("establishmentId");

-- CreateIndex
CREATE INDEX "Instructor_organizationId_idx" ON "Instructor"("organizationId");

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_establishmentId_organizationId_fkey" FOREIGN KEY ("establishmentId", "organizationId") REFERENCES "Establishment"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Instructor" ADD CONSTRAINT "Instructor_establishmentId_organizationId_fkey" FOREIGN KEY ("establishmentId", "organizationId") REFERENCES "Establishment"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_establishmentId_organizationId_fkey" FOREIGN KEY ("establishmentId", "organizationId") REFERENCES "Establishment"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_legacyOwnerId_fkey" FOREIGN KEY ("legacyOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Establishment" ADD CONSTRAINT "Establishment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Establishment" ADD CONSTRAINT "Establishment_legacyOwnerId_fkey" FOREIGN KEY ("legacyOwnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Transição (etapas 2 a 6): quem escreve continua sendo User/ownerId; o banco mantém o modelo novo.
-- Assim a versão anterior da API segue funcionando sem deixar linhas sem organização.
-- A etapa 3 troca a direção e a etapa 6 remove estas funções.

CREATE FUNCTION jogae_sync_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  org_id TEXT;
BEGIN
  IF NEW."role" <> 'COURT_OWNER' THEN
    RETURN NEW;
  END IF;

  INSERT INTO "Organization" ("id", "name", "legacyOwnerId", "createdAt")
  VALUES (gen_random_uuid()::text,
          COALESCE(NULLIF(btrim(NEW."establishmentName"), ''), NEW."name"),
          NEW."id", NEW."createdAt")
  ON CONFLICT ("legacyOwnerId") DO UPDATE
    SET "name" = EXCLUDED."name", "updatedAt" = CURRENT_TIMESTAMP
  RETURNING "id" INTO org_id;

  INSERT INTO "Establishment" ("id", "organizationId", "legacyOwnerId", "slug", "name", "phone",
      "address", "aboutDescription", "coverPhotoUrl", "amenities", "theme", "monthlyRevenueGoal",
      "createdAt")
  VALUES (gen_random_uuid()::text, org_id, NEW."id", NEW."establishmentSlug",
      NEW."establishmentName", NEW."establishmentPhone", NEW."establishmentAddress",
      NEW."aboutDescription", NEW."coverPhotoUrl", COALESCE(NEW."amenities", ARRAY[]::TEXT[]),
      NEW."theme", NEW."monthlyRevenueGoal", NEW."createdAt")
  ON CONFLICT ("legacyOwnerId") DO UPDATE SET
      "slug" = EXCLUDED."slug",
      "name" = EXCLUDED."name",
      "phone" = EXCLUDED."phone",
      "address" = EXCLUDED."address",
      "aboutDescription" = EXCLUDED."aboutDescription",
      "coverPhotoUrl" = EXCLUDED."coverPhotoUrl",
      "amenities" = EXCLUDED."amenities",
      "theme" = EXCLUDED."theme",
      "monthlyRevenueGoal" = EXCLUDED."monthlyRevenueGoal",
      "updatedAt" = CURRENT_TIMESTAMP;

  INSERT INTO "Membership" ("id", "userId", "organizationId", "role")
  VALUES (gen_random_uuid()::text, NEW."id", org_id, 'OWNER')
  ON CONFLICT ("userId", "organizationId") DO NOTHING;

  RETURN NEW;
END $$;

CREATE TRIGGER "User_sync_tenant"
AFTER INSERT OR UPDATE OF "name", "role", "establishmentName", "establishmentSlug",
  "establishmentPhone", "establishmentAddress", "aboutDescription", "coverPhotoUrl",
  "amenities", "theme", "monthlyRevenueGoal"
ON "User" FOR EACH ROW EXECUTE FUNCTION jogae_sync_owner();

-- Court, Instructor e Equipment pertencem a um estabelecimento.
CREATE FUNCTION jogae_fill_establishment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT e."id", e."organizationId" INTO NEW."establishmentId", NEW."organizationId"
  FROM "Establishment" e WHERE e."legacyOwnerId" = NEW."ownerId";
  RETURN NEW;
END $$;

CREATE TRIGGER "Court_fill_tenant" BEFORE INSERT OR UPDATE OF "ownerId" ON "Court"
FOR EACH ROW EXECUTE FUNCTION jogae_fill_establishment();
CREATE TRIGGER "Instructor_fill_tenant" BEFORE INSERT OR UPDATE OF "ownerId" ON "Instructor"
FOR EACH ROW EXECUTE FUNCTION jogae_fill_establishment();
CREATE TRIGGER "Equipment_fill_tenant" BEFORE INSERT OR UPDATE OF "ownerId" ON "Equipment"
FOR EACH ROW EXECUTE FUNCTION jogae_fill_establishment();

-- Cupom vale para a organização inteira.
CREATE FUNCTION jogae_fill_organization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT o."id" INTO NEW."organizationId"
  FROM "Organization" o WHERE o."legacyOwnerId" = NEW."ownerId";
  RETURN NEW;
END $$;

CREATE TRIGGER "Coupon_fill_tenant" BEFORE INSERT OR UPDATE OF "ownerId" ON "Coupon"
FOR EACH ROW EXECUTE FUNCTION jogae_fill_organization();

-- Preenchimento do que já existe: as próprias funções acima, disparadas sem mudar valor algum.
UPDATE "User" SET "name" = "name" WHERE "role" = 'COURT_OWNER';
UPDATE "Court" SET "ownerId" = "ownerId";
UPDATE "Instructor" SET "ownerId" = "ownerId";
UPDATE "Equipment" SET "ownerId" = "ownerId";
UPDATE "Coupon" SET "ownerId" = "ownerId";
