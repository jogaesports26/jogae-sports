# 2. Arquitetura-alvo e permissões

Status: **proposta**, aguardando as decisões da seção 2.9. A decisão de fundo está no [ADR 0004](../adr/0004-organizacao-e-estabelecimento.md).

## 2.1 Os níveis

| Nível | O que é | Tem dados próprios |
|---|---|---|
| **Plataforma** | O produto Jogaê e quem o opera (você) | clientes, planos, status, auditoria da plataforma |
| **Organização** | Quem contrata e paga (empresa ou pessoa) | plano, status, equipe, cadastro de clientes finais, cupons |
| **Estabelecimento** | Uma unidade, com endereço e lojinha | slug, tema, fuso, regras de reserva, quadras, instrutores, equipamentos, meta |
| **Quadra** | Espaço esportivo de um estabelecimento | preços, bloqueios, reservas, fila, avaliações |
| **Usuário + vínculo** | Uma pessoa e o que ela pode em cada organização | papel e estabelecimentos permitidos |

Organização e estabelecimento ficam separados desde já, mesmo que quase todo cliente tenha uma unidade: quem paga e quem tem endereço são coisas diferentes, e separar depois custaria outra migração de todas as tabelas. Na interface, quem tem uma unidade só não vê nada novo.

## 2.2 Estratégia de isolamento

| Opção | Prós | Contras | Veredito |
|---|---|---|---|
| Banco único com coluna de organização | Uma migração, um backup, relatórios de plataforma simples, cabe na VPS | Depende de disciplina: precisa de defesa em camadas | **Escolhida** |
| Um schema por cliente | Separação mais forte | Prisma não lida bem; cada migração N vezes; jogador entre arenas complica | Não |
| Um banco por cliente | Isolamento máximo, restauração por cliente | RAM e operação inviáveis (2 GB para o Postgres) | Não |

### Camadas de defesa

1. **Contexto no servidor.** Um guard resolve `{ organizationId, establishmentIds, role }` consultando o banco a cada requisição. O que vem do navegador (cabeçalho `X-Establishment-Id`) só **escolhe** entre o que o usuário já pode; nunca concede. O token carrega só a identidade.
2. **Repositórios escopados.** Os serviços recebem o contexto (não um `ownerId` solto) e toda consulta parte dele. Recurso de outro cliente responde **404**, não 403, para não confirmar que existe.
3. **Chaves estrangeiras compostas.** `Reservation(courtId, organizationId) → Court(id, organizationId)`, o mesmo para cupom, equipamento, instrutor e cliente. O banco recusa misturar clientes mesmo com bug na API.
4. **Row Level Security.** A API passa a conectar com um papel **sem superusuário, sem BYPASSRLS e que não seja dono das tabelas** (o dono ignora as políticas, salvo com `FORCE ROW LEVEL SECURITY`); cada transação define `app.organization_id`. Rotas públicas resolvem o slug primeiro; "minhas reservas" do jogador filtra por `app.player_id`; plataforma e agendador usam um papel próprio. Migrações seguem com o papel dono das tabelas.
5. **Testes de isolamento** (`apps/backend/test/isolation.e2e-spec.ts`): dois clientes e todas as rotas cruzadas. Rota nova sem caso nesse arquivo não é aceita em revisão.

Trade-off da RLS: no Prisma exige transação por requisição, com o contexto local à transação (`set_config(..., true)`) e negação quando faltar. Por isso vem depois, quando o escopo da aplicação já estiver testado; a meta é tê-la antes do segundo cliente.

Implementada em 29/11/2026 com um papel único e escopo por operação, sem papéis separados para jogador e plataforma: ver [isolamento no banco](08-isolamento-no-banco.md).

## 2.3 Modelo de dados

```
Organization (id, name, status, plan, trialEndsAt)
 ├── Membership (userId, organizationId, role, allEstablishments, active)
 │     └── MembershipEstablishment (membershipId, establishmentId)
 ├── Invitation (email, role, establishments, tokenHash, expiresAt, acceptedAt)
 ├── Customer (organizationId, phone, name, birthDate, notes, playerId?)   único (org, phone)
 ├── Coupon (organizationId, establishmentId?, code)                        único (org, code)
 └── Establishment (organizationId, slug único global, name, phone, address, timezone, theme,
        │            about, cover, amenities, monthlyRevenueGoal, regras de reserva)
        ├── Instructor, Equipment (organizationId, establishmentId)
        └── Court (organizationId, establishmentId)
              └── PriceRule, MaintenanceBlock, RecurringMaintenanceBlock
              └── Reservation (organizationId, courtId, customerId, playerId?) ── ReservationEquipment, Review
              └── Waitlist
User (pessoa: nome, e-mail único, senha, sessionVersion, platformRole?)
Player (global: telefone verificado; só autentica)
AuditLog (organizationId?, actorType, actorId, action, entity, entityId, metadata, createdAt)
```

Decisões e motivos:

- **`Player` continua global, `Customer` é por organização.** O jogador entra uma vez e vê "minhas reservas" de várias arenas; cada arena tem a própria ficha (nome, nascimento, anotações) e nunca lê a ficha da outra. Reservas de balcão (`guestName`/`guestPhone`) passam a apontar para um `Customer`, mantendo os campos como foto histórica.
- **Preços e horários ficam na quadra**, como hoje. Não criei tabela de "horário de funcionamento": ele já é derivado das regras de preço.
- **`StaffMember` vira `User` + `Membership`.** Uma identidade por e-mail, acesso a várias organizações.
- **`organizationId` repetido nas tabelas filhas** para permitir chaves compostas e RLS sem junções.
- **O slug passa a ser do estabelecimento.** Links, QR codes e widgets existentes (`/:slug`) continuam iguais.

## 2.4 Papéis e permissões

| Ação | Proprietário | Administrador | Gerente | Atendente | Leitura |
|---|:-:|:-:|:-:|:-:|:-:|
| Plano, cobrança, excluir organização, transferir posse | ✔ | | | | |
| Criar estabelecimento | ✔ | ✔ | | | |
| Convidar e remover pessoas | ✔ | ✔ | | | |
| Configurar estabelecimento, aparência, quadras, preços, cupons | ✔ | ✔ | ✔ | | |
| Relatórios financeiros e exportações | ✔ | ✔ | ✔ | | |
| Reservas, bloqueios, fila (criar, remarcar, cancelar) | ✔ | ✔ | ✔ | ✔ | |
| Ficha de clientes | ✔ | ✔ | ✔ | ver (decisão D3) | |
| Ver agenda | ✔ | ✔ | ✔ | ✔ | ✔ |

- Gerente, Atendente e Leitura podem ser limitados a alguns estabelecimentos; Proprietário e Administrador veem todos.
- Correspondência com hoje: dono → Proprietário; `MANAGE_RESERVATIONS` → Atendente; `VIEW_ONLY` → Leitura.
- No código: um mapa `papel → permissões` e um decorador `@Can('reservation:write')`, no lugar de `@Roles` + `@RequireManage`. Toda rota sem permissão declarada é negada.
- Sempre existe ao menos um Proprietário por organização.

## 2.5 Administração da plataforma

- Área separada: rotas `/platform/*` na API e `/plataforma` no front (acrescentar `plataforma` aos slugs reservados antes que alguém o use).
- `platformRole` no `User`, concedido **só por comando no servidor**, nunca pela interface pública. Exigir segundo fator antes de abrir.
- Pode: listar organizações, ver plano e status, contagens de uso, suspender e reativar, ver a auditoria.
- **Não pode** ler reservas ou clientes de uma arena por essas rotas. Suporte que precise entrar na conta do cliente é um acesso temporário, com motivo, visível para o cliente e gravado na auditoria (fase posterior).
- Começa só leitura, como já anotado nas ideias do painel.

## 2.6 Independência por cliente

| Tema | Como |
|---|---|
| Reservas, preços, horários | por quadra, dentro do estabelecimento |
| Regras (antecedência para cancelar, janela de reserva, lembrete, fuso) | colunas no estabelecimento, com o padrão atual |
| Relatórios | por estabelecimento, com soma da organização para Proprietário e Administrador |
| Notificações | `NotificationChannel` por organização (provedor, remetente, ativo); fila `Notification` com status, para não perder nem duplicar. Enquanto não houver provedor, segue em log |
| Chaves de integrações | por organização, cifradas com chave do servidor; nunca devolvidas pela API |
| Chat com IA | cota diária por organização, contada no banco |
| Arquivos | object storage com prefixo `org/<id>/`; só URL no banco |

## 2.7 Planos e limites

`Organization.plan` (Essencial, Profissional, Completo) e `status` (`TRIAL`, `ACTIVE`, `PAST_DUE`, `SUSPENDED`, `CANCELLED`). Um único arquivo `plans.ts` diz quais recursos cada plano libera, conferido por guard no servidor. Suspenso: painel somente leitura e lojinha sem novas reservas, **sem apagar nada**. A cobrança em si (gateway) fica fora deste plano; no começo o status é alterado por você na área da plataforma.

## 2.8 Auditoria

Gravar na mesma transação da ação: login e falhas, convites e mudanças de papel, preço, cupom, cancelamento e remarcação (com antes e depois), exportação de clientes, mudança de plano ou status, acesso de suporte. Sem senha, token ou telefone completo no `metadata`. Registro só de inserção; retenção sugerida de 12 meses.

## 2.9 Decisões

| # | Pergunta | Recomendação | Situação |
|---|---|---|---|
| D1 | Adotar Organização → Estabelecimento (substitui "um dono, uma arena" do ADR 0002)? | Sim | aguarda aprovação (as tabelas já existem) |
| D2 | Os cinco papéis de 2.4 bastam? | Começar com Proprietário, Administrador, Atendente e Leitura (há funcionário "só leitura" em uso); Gerente depois | aguarda |
| D3 | Atendente vê a ficha e o telefone dos clientes? (hoje funcionário não abre a tela Clientes) | Manter como hoje: nome e contato só na reserva; sem ficha, nascimento ou exportação | aguarda |
| D4 | Como entra um cliente novo? | Ativação manual por você; teste automático de 14 dias só quando houver processo de venda | aguarda |
| D5 | Ao remarcar pelo jogador, recalcular o preço? | Sim | implementado; falta a tela mostrar o novo valor antes de confirmar |
| D6 | Cupom vale na organização toda ou por estabelecimento? | Organização, com restrição opcional | aguarda |
| D7 | Provedor de e-mail e de WhatsApp/SMS (custo novo) | E-mail antes dos convites; SMS ou WhatsApp antes de jogadores reais | adiada em 28/11/2026: convites pulados, revisar no final |
| D8 | Domínio antes da primeira venda | Um domínio do Jogaê (arenas continuam em `/slug`); domínio por arena não está no plano | aguarda |
