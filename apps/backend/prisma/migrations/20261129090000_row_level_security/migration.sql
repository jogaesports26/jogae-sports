-- Isolamento entre clientes também no banco (Row Level Security).
--
-- A API passa a conectar como "jogae_app", que não é dono das tabelas nem superusuário.
-- O dono (migrações, seed e comandos de operação) continua sem restrição.
-- Cada transação declara o que pode ver:
--   app.organization_id = '<id>'  -> só esse cliente
--   app.scope = 'all'             -> fluxos que atravessam clientes (público, jogador, login, rotinas)
--   nada declarado                -> nenhuma linha das tabelas de cliente

-- O papel nasce sem login; a senha é definida na subida da API (dist/cli/database-role.js).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jogae_app') THEN
    CREATE ROLE jogae_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO jogae_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO jogae_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO jogae_app;
REVOKE ALL ON "_prisma_migrations" FROM jogae_app;
REVOKE UPDATE, DELETE ON "AuditLog" FROM jogae_app;

CREATE FUNCTION app_sees_all() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.scope', true), '') = 'all' $$;

CREATE FUNCTION app_sees_organization(organization text) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT app_sees_all() OR coalesce(organization = nullif(current_setting('app.organization_id', true), ''), false) $$;

-- Tabelas que guardam o próprio cliente.
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Organization"
  USING (app_sees_organization("id")) WITH CHECK (app_sees_organization("id"));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Establishment','Court','Reservation','ReservationEquipment','Coupon',
                           'Equipment','Instructor','Customer','Membership','AuditLog'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (app_sees_organization("organizationId")) WITH CHECK (app_sees_organization("organizationId"))', t);
  END LOOP;

  -- Filhas da quadra: valem quando a quadra é visível (a própria "Court" já é filtrada).
  FOREACH t IN ARRAY ARRAY['PriceRule','MaintenanceBlock','RecurringMaintenanceBlock','Waitlist','Review'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (app_sees_all() OR EXISTS (SELECT 1 FROM "Court" c WHERE c."id" = %I."courtId")) WITH CHECK (app_sees_all() OR EXISTS (SELECT 1 FROM "Court" c WHERE c."id" = %I."courtId"))', t, t, t);
  END LOOP;
END $$;

ALTER TABLE "_EquipmentCourts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "_EquipmentCourts"
  USING (app_sees_all() OR EXISTS (SELECT 1 FROM "Court" c WHERE c."id" = "_EquipmentCourts"."A"))
  WITH CHECK (app_sees_all() OR (
    EXISTS (SELECT 1 FROM "Court" c WHERE c."id" = "_EquipmentCourts"."A")
    AND EXISTS (SELECT 1 FROM "Equipment" e WHERE e."id" = "_EquipmentCourts"."B")));
