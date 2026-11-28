# 3. Plano de migração

## 3.1 Princípios

- **Expandir, preencher, trocar, só então remover.** Até a última etapa nada é apagado nem renomeado.
- Cada etapa é publicável sozinha e o código anterior continua funcionando sobre o banco novo (o `publicar.sh` volta a imagem, **não** desfaz migração).
- IDs de quadras, reservas, jogadores e slugs não mudam: links, comprovantes e sessões seguem válidos.
- Antes de cada publicação: backup (o `publicar.sh` já faz) e ensaio da migração numa **cópia restaurada** do backup, em contêiner temporário.

## 3.2 Etapas

| Etapa | Entrega | Arquivos e tabelas | Pode quebrar | Pronto quando | Voltar atrás |
|---|---|---|---|---|---|
| **0. Segurança** | S1, S3 a S6 | `auth.service.ts`, `jwt-auth.guard.ts`, `reservations.service.ts` | Recuperação de senha deixa de mostrar o link (não há e-mail); remarcação inválida passa a ser recusada | testes novos passam | voltar a imagem |
| **1. Rede de testes** | testes de isolamento e de concorrência com Postgres real | `apps/backend/test/`, `app.setup.ts` | nada em produção | todas as rotas cruzadas cobertas | n/a |
| **2. Expandir o banco** | `Organization`, `Establishment`, `Membership`; `organizationId`/`establishmentId` anuláveis em `Court`, `Instructor`, `Coupon`, `Equipment`; preenchimento e gatilhos de sincronia | migração Prisma | nada visível | cópia de produção migrada com contagens iguais e nenhuma linha sem organização | voltar a imagem; tabelas extras ficam ociosas |
| **3. Contexto no servidor** | guard de contexto lê `Membership`; serviços e lojinha leem de `Establishment`; API grava no modelo novo (fim da dependência dos gatilhos) | `auth/`, todos os serviços, `server.ts` sem mudança de contrato | tela de Configurar e lojinha | testes de isolamento passam com o contexto novo; respostas da API iguais | voltar a imagem (gatilho inverso mantém `User` atualizado) |
| **4. Pessoas e papéis** | `StaffMember` → `User` + `Membership`; convites; papéis; seletor de estabelecimento; segundo estabelecimento | `staff*`, `PainelLayout.tsx`, `StaffPage.tsx` | login de funcionário (manter `/staff-auth/login` como atalho durante a transição) | os 3 funcionários atuais entram com a mesma senha | voltar a imagem; `StaffMember` intacta |
| **5. Clientes, plataforma, auditoria, planos** | `Customer` (preenchido a partir das reservas por organização e telefone), `AuditLog`, `/platform`, status e plano | novas tabelas, `customers.service.ts` | números da tela Clientes | totais por cliente iguais aos atuais | voltar a imagem |
| **6. Endurecer e remover** | `NOT NULL`, chaves compostas, papel de banco sem superusuário, RLS; remover `ownerId`, colunas de `User` e `StaffMember` | migrações, `compose.yaml` | **única etapa sem volta simples** | 2 semanas estável na etapa 5, backup restaurado e testado | restaurar backup |
| **7. Escala comercial** | fuso por estabelecimento, notificações reais, object storage, cobrança | vários | | por item | por item |

## 3.3 Como os dados atuais viram clientes

Para cada `User` com `role = COURT_OWNER` (hoje 8):

1. uma `Organization` (nome: `establishmentName`, ou o nome da pessoa) com `legacyOwnerId`;
2. um `Establishment` com os campos de perfil copiados e o **mesmo slug**;
3. um `Membership` de Proprietário;
4. `organizationId` e `establishmentId` preenchidos em quadras, instrutores, cupons e equipamentos daquele dono.

Reservas, preços, bloqueios, avaliações e fila seguem presos à quadra: nada muda neles na etapa 2. Funcionários e clientes são migrados nas etapas 4 e 5.

Contas de teste e contas vazias também viram organizações; apagá-las é decisão sua, em separado.

Durante as etapas 2 a 6, quem escreve continua sendo `User`/`ownerId`; os gatilhos copiam para o modelo novo. Assim um retorno de versão não deixa dados para trás.

## 3.4 Backup, ensaio e restauração

1. `./backup.sh <pasta>` (dump + `.env` + `compose.yaml`).
2. Restaurar o dump num Postgres temporário da mesma versão, rodar `prisma migrate deploy` e as conferências abaixo.
3. Publicar; repetir as conferências em produção.
4. Se a migração falhar no meio, o contêiner da API não sobe e o `publicar.sh` volta a imagem. Cada migração roda numa transação; se o Prisma marcar falha, resolver com `prisma migrate resolve --rolled-back` antes da próxima tentativa.
5. Restauração completa: `/srv/infra/backup/restore.md`. Perde o que foi gravado depois do backup, por isso a janela de publicação deve ser de baixo uso.

Conferências da etapa 2 (todas devem dar zero, e as contagens das tabelas antigas não mudam):

```sql
SELECT count(*) FROM "User" u WHERE role = 'COURT_OWNER'
  AND NOT EXISTS (SELECT 1 FROM "Organization" o WHERE o."legacyOwnerId" = u.id);
SELECT count(*) FROM "Court" WHERE "organizationId" IS NULL OR "establishmentId" IS NULL;
SELECT count(*) FROM "Instructor" WHERE "organizationId" IS NULL;
SELECT count(*) FROM "Coupon" WHERE "organizationId" IS NULL;
SELECT count(*) FROM "Equipment" WHERE "organizationId" IS NULL;
SELECT count(*) FROM "Court" c JOIN "Organization" o ON o.id = c."organizationId"
  WHERE o."legacyOwnerId" <> c."ownerId";
```

## 3.5 Riscos e dependências

| Risco | Mitigação |
|---|---|
| Consulta nova sem filtro de cliente | contexto obrigatório, testes de isolamento, depois RLS |
| Divergência entre modelo antigo e novo | gatilhos no banco e conferências de 3.4 após cada publicação |
| E-mail igual em `User` e `StaffMember` ao unificar | hoje não há duplicidade; conferir de novo na etapa 4 |
| Mesmo telefone escrito de formas diferentes ao criar `Customer` | hoje todos são só dígitos; normalizar na entrada antes da etapa 5 |
| Publicação direto em produção, sem ambiente de teste (ADR 0001) | **criar ambiente de teste antes da etapa 3**; rever o ADR 0001 ao ter o primeiro cliente |
| Backup só local | levar para fora do servidor antes da primeira venda |
| Falta de provedor de e-mail e SMS | bloqueia convites, recuperação de senha e login real do jogador |
