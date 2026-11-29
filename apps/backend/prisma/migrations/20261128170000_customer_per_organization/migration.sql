-- Cada organização passa a ter a própria ficha de cliente; o jogador fica só com o login.
-- Sem volta simples: retornar à versão anterior exige restaurar o backup.
-- O arquivo inteiro vale como uma transação (não usar COMMIT nem comandos fora de transação).

CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "birthDate" DATE,
    "playerId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Customer_playerId_idx" ON "Customer"("playerId");
CREATE UNIQUE INDEX "Customer_organizationId_phone_key" ON "Customer"("organizationId", "phone");
CREATE UNIQUE INDEX "Customer_id_organizationId_key" ON "Customer"("id", "organizationId");

ALTER TABLE "Customer" ADD CONSTRAINT "Customer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Reservation" ADD COLUMN "customerId" TEXT;

-- Uma ficha por organização e telefone (só dígitos), a partir das reservas já feitas.
-- Nome e jogador: o da reserva mais recente que tiver essa informação.
WITH visits AS (
  SELECT r."organizationId",
         regexp_replace(COALESCE(p."phone", r."guestPhone", ''), '[^0-9]', '', 'g') AS phone,
         NULLIF(btrim(COALESCE(p."name", r."guestName", '')), '') AS name,
         p."id" AS player_id, p."birthDate" AS birth_date,
         r."startsAt", r."createdAt"
  FROM "Reservation" r
  LEFT JOIN "Player" p ON p."id" = r."playerId"
)
INSERT INTO "Customer" ("id", "organizationId", "phone", "name", "birthDate", "playerId", "createdAt")
SELECT gen_random_uuid()::text, "organizationId", phone,
       (array_agg(name ORDER BY "startsAt" DESC) FILTER (WHERE name IS NOT NULL))[1],
       (array_agg(birth_date ORDER BY "startsAt" DESC) FILTER (WHERE birth_date IS NOT NULL))[1],
       (array_agg(player_id ORDER BY "startsAt" DESC) FILTER (WHERE player_id IS NOT NULL))[1],
       min("createdAt")
FROM visits
WHERE phone <> ''
GROUP BY "organizationId", phone;

UPDATE "Reservation" r SET "customerId" = c."id"
FROM "Customer" c
WHERE c."organizationId" = r."organizationId"
  AND c."phone" = regexp_replace(
        COALESCE((SELECT p."phone" FROM "Player" p WHERE p."id" = r."playerId"), r."guestPhone", ''),
        '[^0-9]', '', 'g');

-- Nenhuma reserva com telefone pode ficar sem ficha.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Reservation" r LEFT JOIN "Player" p ON p."id" = r."playerId"
    WHERE r."customerId" IS NULL
      AND regexp_replace(COALESCE(p."phone", r."guestPhone", ''), '[^0-9]', '', 'g') <> ''
  ) THEN
    RAISE EXCEPTION 'reserva com telefone sem ficha de cliente';
  END IF;
END $$;

CREATE INDEX "Reservation_customerId_idx" ON "Reservation"("customerId");
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_customerId_organizationId_fkey" FOREIGN KEY ("customerId", "organizationId") REFERENCES "Customer"("id", "organizationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A data de nascimento agora é da ficha de cada organização.
ALTER TABLE "Player" DROP COLUMN "birthDate";
