-- Números da plataforma. A API não lê tabela de arena no escopo da plataforma: só estas
-- funções, que rodam com o dono do banco e devolvem apenas somas e o contato do proprietário.
-- Nenhuma devolve reserva, cliente final, telefone de jogador ou anotação.

-- Contas de demonstração ficam fora dos números, a menos que se peça.
ALTER TABLE "Organization" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

CREATE FUNCTION platform_organizations(
  p_previous timestamptz, p_from timestamptz, p_to timestamptz, p_recent timestamptz, p_now timestamptz
) RETURNS TABLE (
  "id" text, "name" text, "slug" text, "status" text, "isDemo" boolean, "since" timestamptz,
  "units" int, "courts" int, "newCourts" int, "pricedCourts" int,
  "reservations" int, "previousReservations" int, "revenue" float8, "previousRevenue" float8,
  "totalReservations" int, "recentReservations" int, "lastReservationAt" timestamptz,
  "ownerName" text, "ownerEmail" text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o."id", o."name", unit."slug", o."status"::text, o."isDemo",
         -- Organizações migradas nasceram depois da conta do proprietário: vale a data mais antiga.
         LEAST(o."createdAt", COALESCE(owner."createdAt", o."createdAt")),
         units."total", courts."total", courts."recent", courts."priced",
         r."current", r."previous", r."revenue", r."previousRevenue",
         r."total", r."recent", r."last",
         owner."name", owner."email"
  FROM "Organization" o
  LEFT JOIN LATERAL (
    SELECT e."slug" FROM "Establishment" e WHERE e."organizationId" = o."id" ORDER BY e."createdAt" LIMIT 1
  ) unit ON true
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS "total" FROM "Establishment" e WHERE e."organizationId" = o."id"
  ) units
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS "total",
           count(*) FILTER (WHERE c."createdAt" >= p_from AND c."createdAt" < p_to)::int AS "recent",
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "PriceRule" p WHERE p."courtId" = c."id"))::int AS "priced"
    FROM "Court" c WHERE c."organizationId" = o."id"
  ) courts
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE x."startsAt" >= p_from AND x."startsAt" < p_to)::int AS "current",
           count(*) FILTER (WHERE x."startsAt" >= p_previous AND x."startsAt" < p_from)::int AS "previous",
           COALESCE(sum(x."priceSnapshot") FILTER (WHERE x."startsAt" >= p_from AND x."startsAt" < p_to), 0)::float8 AS "revenue",
           COALESCE(sum(x."priceSnapshot") FILTER (WHERE x."startsAt" >= p_previous AND x."startsAt" < p_from), 0)::float8 AS "previousRevenue",
           count(*)::int AS "total",
           count(*) FILTER (WHERE x."startsAt" >= p_recent)::int AS "recent",
           max(x."startsAt") FILTER (WHERE x."startsAt" <= p_now) AS "last"
    FROM "Reservation" x WHERE x."organizationId" = o."id" AND x."status" <> 'CANCELLED'
  ) r
  LEFT JOIN LATERAL (
    SELECT u."name", u."email", u."createdAt" FROM "Membership" m JOIN "User" u ON u."id" = m."userId"
    WHERE m."organizationId" = o."id" AND m."role" = 'OWNER' ORDER BY m."createdAt" LIMIT 1
  ) owner ON true
  WHERE app_is_platform()
$$;

-- Jogadores com reserva no período e quantos deles reservaram pela primeira vez nele.
CREATE FUNCTION platform_players(p_from timestamptz, p_to timestamptz, p_include_demo boolean)
RETURNS TABLE ("players" int, "newPlayers" int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*) FILTER (WHERE p."inPeriod")::int,
         count(*) FILTER (WHERE p."inPeriod" AND p."first" >= p_from)::int
  FROM (
    SELECT min(r."startsAt") AS "first",
           bool_or(r."startsAt" >= p_from AND r."startsAt" < p_to) AS "inPeriod"
    FROM "Reservation" r JOIN "Organization" o ON o."id" = r."organizationId"
    WHERE r."playerId" IS NOT NULL AND r."status" <> 'CANCELLED' AND (p_include_demo OR NOT o."isDemo")
    GROUP BY r."playerId"
  ) p
  WHERE app_is_platform()
$$;

CREATE FUNCTION platform_weekly(p_from timestamptz, p_to timestamptz, p_include_demo boolean)
RETURNS TABLE ("week" text, "reservations" int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT to_char(date_trunc('week', r."startsAt" AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD'), count(*)::int
  FROM "Reservation" r JOIN "Organization" o ON o."id" = r."organizationId"
  WHERE app_is_platform() AND r."status" <> 'CANCELLED' AND r."startsAt" >= p_from AND r."startsAt" < p_to
    AND (p_include_demo OR NOT o."isDemo")
  GROUP BY 1
$$;

REVOKE ALL ON FUNCTION platform_organizations(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_players(timestamptz, timestamptz, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_weekly(timestamptz, timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_organizations(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) TO jogae_app;
GRANT EXECUTE ON FUNCTION platform_players(timestamptz, timestamptz, boolean) TO jogae_app;
GRANT EXECUTE ON FUNCTION platform_weekly(timestamptz, timestamptz, boolean) TO jogae_app;
