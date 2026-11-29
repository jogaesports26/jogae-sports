-- Ficha de um cliente para a plataforma: estrutura e quem fez o quê, sem reservas nem
-- clientes finais. Como as demais, só respondem no escopo da plataforma.

-- Unidades, quadras e quantas pessoas ativas há em cada papel. NULL: organização inexistente.
CREATE FUNCTION platform_organization(p_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'units', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', e."name", 'slug', e."slug",
        'courts', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'name', c."name", 'sport', c."sport", 'active', c."active",
            'priced', EXISTS (SELECT 1 FROM "PriceRule" p WHERE p."courtId" = c."id")
          ) ORDER BY c."name")
          FROM "Court" c WHERE c."establishmentId" = e."id"), '[]'::jsonb)
      ) ORDER BY e."createdAt")
      FROM "Establishment" e WHERE e."organizationId" = o."id"), '[]'::jsonb),
    'team', COALESCE((
      SELECT jsonb_object_agg(t."role", t."total") FROM (
        SELECT m."role"::text AS "role", count(*)::int AS "total"
        FROM "Membership" m WHERE m."organizationId" = o."id" AND m."active"
        GROUP BY m."role") t), '{}'::jsonb)
  )
  FROM "Organization" o WHERE o."id" = p_id AND app_is_platform()
$$;

-- Ações de administração. Fica de fora tudo sobre reservas, e nenhum conteúdo é devolvido:
-- só o motivo de suspensão e reativação.
CREATE FUNCTION platform_history(p_id text, p_limit int)
RETURNS TABLE ("action" text, "at" timestamptz, "actor" text, "reason" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a."action", a."createdAt",
         CASE
           WHEN a."actorType" IN ('PLATFORM', 'SYSTEM') THEN a."actorType"
           ELSE COALESCE((SELECT m."role"::text FROM "Membership" m
                          WHERE m."organizationId" = a."organizationId" AND m."userId" = a."actorId"), 'USER')
         END,
         CASE WHEN a."action" IN ('organization.suspend', 'organization.activate')
              THEN a."metadata"->>'reason' END
  FROM "AuditLog" a
  WHERE app_is_platform() AND a."organizationId" = p_id AND a."action" NOT LIKE 'reservation.%'
  ORDER BY a."createdAt" DESC, a."id"
  LIMIT p_limit
$$;

REVOKE ALL ON FUNCTION platform_organization(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_history(text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_organization(text) TO jogae_app;
GRANT EXECUTE ON FUNCTION platform_history(text, int) TO jogae_app;
