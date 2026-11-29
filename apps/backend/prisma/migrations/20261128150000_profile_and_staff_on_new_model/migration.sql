-- A API passa a gravar direto em Organization, Establishment e Membership.
-- Sem volta simples: retornar à versão anterior exige restaurar o backup.

-- O perfil já está copiado em Establishment pelo gatilho; a cópia deixa de existir.
DROP TRIGGER "User_sync_tenant" ON "User";
DROP FUNCTION jogae_sync_owner();

-- Cada funcionário vira uma pessoa (mesmo id, e-mail e senha) com um vínculo na organização do dono.
-- E-mail repetido entre dono e funcionário faz a migração falhar inteira, sem perder nada.
INSERT INTO "User" ("id", "name", "email", "password", "role", "passwordChangedAt", "createdAt", "updatedAt")
SELECT "id", "name", "email", "password", 'STAFF', "passwordChangedAt", "createdAt", "updatedAt"
FROM "StaffMember";

INSERT INTO "Membership" ("id", "userId", "organizationId", "role", "active", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, s."id", o."id",
       CASE s."permission" WHEN 'VIEW_ONLY' THEN 'VIEWER'::"MembershipRole" ELSE 'ATTENDANT'::"MembershipRole" END,
       s."active", s."createdAt", s."updatedAt"
FROM "StaffMember" s
JOIN "Organization" o ON o."legacyOwnerId" = s."ownerId";

-- Nenhum funcionário pode ficar para trás.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "StaffMember" s
             WHERE NOT EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = s."id")) THEN
    RAISE EXCEPTION 'funcionário sem organização';
  END IF;
END $$;

DROP TABLE "StaffMember";
DROP TYPE "StaffPermission";

ALTER TABLE "User"
  DROP COLUMN "establishmentName",
  DROP COLUMN "establishmentPhone",
  DROP COLUMN "establishmentAddress",
  DROP COLUMN "establishmentSlug",
  DROP COLUMN "monthlyRevenueGoal",
  DROP COLUMN "aboutDescription",
  DROP COLUMN "coverPhotoUrl",
  DROP COLUMN "amenities",
  DROP COLUMN "theme";
