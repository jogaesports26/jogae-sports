# 8. Isolamento no banco (RLS)

Segunda barreira entre clientes: se um trecho do código esquecer o filtro, o PostgreSQL continua não entregando linha de outra organização. Implementado e **publicado em produção em 29/11/2026**, com o isolamento ligado.

## Como funciona

| Conexão | Usuário | Restrições |
|---|---|---|
| API (`DATABASE_URL`) | `jogae_app` | sujeito às políticas; não é dono das tabelas |
| Migrações, seed e comandos de operação (`DIRECT_URL`) | `jogae` (dono) | nenhuma |

Cada operação da API declara ao banco, na mesma transação, o que pode ver:

| Situação | Escopo | De onde vem |
|---|---|---|
| Rota do painel | só a organização de quem está logado | `JwtAuthGuard`, consultando o banco |
| Rota pública, do jogador, cadastro e entrada da equipe | todas | `@CrossTenant()` na rota |
| Rotina de lembretes | todas | `acrossTenants()` |
| Nada declarado | **nenhuma linha** | padrão |

`@CrossTenant()` nunca amplia o escopo de quem já está preso a uma organização.

Código: `apps/backend/src/shared/database/` (`tenant-scope.ts`, `scoped-client.ts`) e a migração `20261129090000_row_level_security`. A subida da API roda as migrações, define a senha de `jogae_app` a partir de `DATABASE_URL` (`cli/database-role.ts`) e inicia o processo sem `DIRECT_URL`.

## O que é protegido

`Organization`, `Establishment`, `Membership`, `Court`, `PriceRule`, `MaintenanceBlock`, `RecurringMaintenanceBlock`, `Reservation`, `ReservationEquipment`, `Coupon`, `Equipment`, `Instructor`, `Customer`, `Waitlist`, `Review`, `AuditLog` e a ligação equipamento-quadra.

`PlatformAdmin` só aparece no escopo da plataforma (ver [9](09-painel-do-dono.md)).

Sem política, por serem identidades que não pertencem a uma organização: `User`, `Player`, `OtpCode`, `PasswordResetToken`.

## Limites

- Protege o **painel**. Rotas públicas, do jogador e a rotina enxergam todas as organizações e dependem dos filtros do código.
- Protege contra erro de consulta, não contra quem consiga executar código ou SQL arbitrário na API: o próprio usuário `jogae_app` escolhe o escopo, e o processo de subida conhece a conexão de dono.
- Um papel único atende jogador, público e rotina; o plano previa escopos próprios para jogador e plataforma, que ficam para depois.
- Cada operação vira uma transação curta (um comando a mais por consulta).

## Ao mexer no sistema

- **Tabela nova:** a migração precisa de `ENABLE ROW LEVEL SECURITY` e de uma política. O teste falha se faltar.
- **Rota nova:** painel usa `PermissionsGuard`; as demais que leem tabela de cliente usam `@CrossTenant()`. O teste falha se faltar.
- **Rotina ou comando novo dentro da API:** `acrossTenants()` ou `asTenant()`.
- **Transações:** só a forma interativa, `$transaction(async (tx) => …)`.
- Consulta que "volta vazia" ou erro `row-level security`: o escopo não foi declarado.

Testes em `apps/backend/test/rls.e2e-spec.ts`. Conferido que 44 dos 48 falham quando a API conecta como dono.

## Publicação, em dois passos

Feita em 29/11/2026. Fica como guia para um servidor novo.

Depois do backup com restauração ensaiada exigido pela etapa B:

1. **Publicar o código** sem mudar o `compose.yaml`. A migração cria o papel e as políticas; a API, ainda como dono, registra o aviso `Isolamento no banco (RLS) INATIVO`. Nada muda no comportamento.
2. **Ligar o isolamento**, depois de conferir o passo 1:
   - gerar uma senha (`openssl rand -hex 24`) no `.env` como `APP_DB_PASSWORD`, sem mostrá-la;
   - no `compose.yaml`, trocar só `DATABASE_URL` para `postgresql://jogae_app:${APP_DB_PASSWORD}@jogae-db:5432/jogae?schema=public` (`DIRECT_URL` continua com o dono);
   - `docker compose up -d jogae-api`;
   - no log, esperar `Usuário jogae_app pronto` e nenhum aviso; conferir lojinha, reserva e painel.

Para desligar: voltar `DATABASE_URL` ao usuário `jogae` e subir a API de novo.

## Restauração

O backup passa a citar `jogae_app`. Em um PostgreSQL **novo**, crie o papel antes de importar, ou a importação para no erro `role "jogae_app" does not exist`:

```sql
CREATE ROLE jogae_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
```

A senha volta sozinha na subida da API. Ensaiado em 29/11/2026 sobre cópia do backup: 23 para 30 migrações com os dados preservados, API como `jogae_app`, dump do banco migrado restaurado em um servidor novo com 17 políticas e a API funcionando sobre ele.
