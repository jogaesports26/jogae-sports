# 3. Plano de reestruturação

Revisto em 28/11/2026: o dono informou que **os dados do banco são só de teste**. Sai a migração gradual (dois modelos sincronizados por gatilhos, colunas antigas convivendo) e o banco passa a nascer direto no modelo novo.

## 3.1 Princípios

- O banco de produção será **recriado**, só com confirmação explícita do dono na hora e depois de um backup.
- Cada etapa termina com os testes passando e é feita em branch. Publicar continua sendo um pedido à parte.
- Os dados de demonstração voltam pelo `prisma/seed.ts` (`arena-vitoria`, `ace-tenis`, `praiana-volei`, `move-mais`), adaptado ao modelo novo. Arenas criadas à mão, como a `arena-green`, **não** voltam sozinhas.
- Na troca do banco, voltar a imagem não basta: o retorno é restaurar o backup junto com a imagem anterior.

## 3.2 Etapas

| Etapa | Entrega | Pronto quando |
|---|---|---|
| **A. Arrumar a casa** | backend reorganizado por módulos e arquivo de reservas dividido, sem mudar comportamento nem banco | mesmos testes passando; rotas e respostas iguais |
| **B. Modelo novo** | schema final (organização, unidade, membros, papéis, `Customer`), chaves compostas, restrição de horário sobreposto, `timestamptz`; API com contexto de cliente; seed novo | testes de isolamento por organização passam; banco recusa mistura entre clientes e reserva dupla |
| **C. Telas** | frontend por assunto; equipe, convites e ficha de cliente | testes do frontend passando; fluxos conferidos num ambiente de teste |
| **D. Primeiro cliente** | e-mail transacional (custo a aprovar), RLS, auditoria das ações sensíveis, ativação por comando, ambiente de teste e backup fora do servidor | lista de venda completa |
| **E. Crescimento** | segunda unidade, painel da plataforma, planos, cobrança, notificações por cliente, armazenamento de fotos | por item |

As etapas A e B podem ser feitas e revisadas sem tocar em produção. Como a B muda o contrato de equipe e clientes, B e C são publicadas juntas.

## 3.3 O que se aproveita do que já foi feito

- Correções de segurança, sessão, remarcação e reservas simultâneas: valem no modelo novo.
- Testes de isolamento e de concorrência: são a rede de proteção da reestruturação.
- Tabelas `Organization`, `Establishment` e `Membership`: ficam; saem `legacyOwnerId`, os gatilhos `jogae_*`, `ownerId`, as colunas de arena em `User` e a tabela `StaffMember`.

## 3.4 Antes de recriar o banco

1. `./backup.sh <pasta>` e conferência de que o dump restaura num Postgres temporário.
2. Confirmação do dono.
3. Publicar, rodar o seed e conferir login, lojinha, reserva e painel.
4. Se falhar: restaurar o dump (`/srv/infra/backup/restore.md`) e voltar a imagem anterior.

## 3.5 Riscos

| Risco | Mitigação |
|---|---|
| Consulta sem filtro de cliente | contexto obrigatório, testes de isolamento, RLS |
| Reorganização grande esconder regressão | etapa A separada, sem mudança de comportamento |
| Aparecer um cliente real antes do fim | avisar antes de recriar o banco; a partir daí, toda mudança volta a exigir migração com dados |
| Publicação sem ambiente de teste (ADR 0001) | criar ambiente de teste antes de publicar a etapa B |
| Backup só local | levar para fora do servidor antes da primeira venda |
| Sem provedor de e-mail e SMS | bloqueia convites, recuperação de senha e login real do jogador |
