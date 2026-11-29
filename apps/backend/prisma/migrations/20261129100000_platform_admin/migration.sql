-- Administrador da plataforma. A tabela só é visível no escopo próprio (app.scope = 'platform'):
-- nem rota pública, nem do jogador, nem do painel de uma arena a enxerga.
CREATE TABLE "PlatformAdmin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "totpSecret" TEXT NOT NULL,
    "totpLastStep" INTEGER,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");

CREATE FUNCTION app_is_platform() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.scope', true), '') = 'platform' $$;

ALTER TABLE "PlatformAdmin" ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_only ON "PlatformAdmin"
  USING (app_is_platform()) WITH CHECK (app_is_platform());
-- A API não cria nem apaga administrador: isso é feito por comando no servidor.
REVOKE INSERT, DELETE ON "PlatformAdmin" FROM jogae_app;

-- Entradas, falhas e bloqueios da plataforma (sem organização) entram no mesmo registro.
CREATE POLICY platform_events ON "AuditLog"
  USING (app_is_platform() AND "organizationId" IS NULL AND "actorType" = 'PLATFORM')
  WITH CHECK (app_is_platform() AND "organizationId" IS NULL AND "actorType" = 'PLATFORM');
