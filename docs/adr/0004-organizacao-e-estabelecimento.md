# ADR 0004: Organização e estabelecimento em banco compartilhado

- Data: 2026-11-28
- Status: Aceita (o dono pediu a implementação em 28/11/2026). Implementada na etapa B, ainda não publicada; em produção estão só as tabelas de transição. Se aceita, revê o "um dono, uma arena" do ADR 0002; o modelo SaaS continua.

## Contexto
Hoje a linha `User` do dono é o login, o cliente e o estabelecimento. Não há como ter duas unidades, vários responsáveis, plano, suspensão ou administração da plataforma.

## Decisão
Separar `Organization` (quem contrata), `Establishment` (unidade com lojinha), `User` (pessoa) e `Membership` (acesso), num único banco com `organizationId` nas tabelas. Isolamento em camadas: contexto resolvido no servidor, chaves compostas e, ao final, Row Level Security. Migração por expansão, sem trocar IDs nem slugs.

## Alternativas
Schema ou banco por cliente (operação inviável na VPS e com Prisma); manter `ownerId` e só criar um campo de "filial" (não resolve pessoas, planos nem posse).

## Consequências
Mais tabelas e um período com dois modelos sincronizados por gatilhos. Detalhes em [../multi-cliente/](../multi-cliente/README.md).
