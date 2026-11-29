# Jogaê para vários clientes

1. [Diagnóstico](01-diagnostico.md): como o sistema funciona hoje e o que falta.
2. [Arquitetura-alvo e permissões](02-arquitetura-alvo.md): modelo, isolamento e **decisões** (2.9).
3. [Plano de reestruturação](03-migracao.md): etapas A a E, critérios, riscos e rollback.
4. [Estrutura do backend](04-estrutura-backend.md): onde fica cada coisa e o que o banco garante.
5. [Estrutura do frontend](05-estrutura-frontend.md): pastas e teste das telas.
6. [Operação de clientes](06-operacao-de-clientes.md): suspender, reativar e registro de ações.
7. [Ambiente de teste](07-ambiente-de-teste.md): como subir, acessar e desligar.
8. [Isolamento no banco](08-isolamento-no-banco.md): RLS, limites, publicação e restauração.
9. [Painel do Dono](09-painel-do-dono.md): fase 1 aprovada; etapas 1 a 5 publicadas em 29/11/2026.

## Situação (29/11/2026)

**Publicado em produção em 29/11/2026** (commit `76ae213`), com o isolamento no banco ligado e o Painel do Dono disponível. Backup anterior: `/srv/backups/jogae/2026-11-29-pre-publicacao-153504`. Nada foi enviado ao GitHub.

| Etapa | Estado |
|---|---|
| 0. Segurança | publicada em 28/11/2026. Corrige S1, S3, S4, S5, S6 e S7; S2 depende de configuração; S8 depende da decisão D4 |
| 1. Rede de testes | pronta: `npm run test:isolation` em `apps/backend` (precisa de Docker) |
| 2. Expandir o banco | publicada em 28/11/2026, depois de ensaio em cópia do backup; conferências de integridade todas em zero |
| Correções pós-revisão | código de login e link de senha de uso único, código guardado só como HMAC (publicadas em 29/11/2026) |
| A. Arrumar a casa | publicada em 29/11/2026, com as pendências de organização concluídas em 29/11/2026: ver [backend](04-estrutura-backend.md) e [frontend](05-estrutura-frontend.md) |
| B. Modelo novo | publicada em 29/11/2026 (B1 a B4) |
| C. Telas | C1 (frontend por assunto), C2 (equipe e papéis) e C3 (ficha do cliente) publicadas em 29/11/2026; C4 (convites) **pulada**, [revisar no final](#revisar-no-final) |
| D. Primeiro cliente | D1 (suspender e reativar), D2 (registro de ações), D3 (ambiente de teste) e [isolamento no banco](08-isolamento-no-banco.md) (RLS, 29/11/2026) publicados em 29/11/2026; falta o backup fora do servidor |
| E. Crescimento | não iniciada |

O diagnóstico descreve o commit `0275909`, anterior a estas mudanças.

## Revisar no final

Itens deixados para trás de propósito. Antes de dar a reestruturação por encerrada (e antes de vender), rever um a um.

| Item | Por que ficou | O que falta enquanto isso |
|---|---|---|
| **C4: convites por e-mail** (decisão D7) | o dono pediu para pular em 28/11/2026 | pessoa é cadastrada com e-mail e senha definidos por quem administra |
| Recuperação de senha automática | depende do mesmo serviço de e-mail | trocar a senha só com suporte |
| Login do jogador sem código na tela | depende de SMS ou WhatsApp | `OTP_EXPOSE_DEV_CODE` ligado em produção |
| Login no registro de ações e valor anterior das mudanças | fora do que a D2 grava | só o que foi pedido fica registrado |
| Ativação antes do primeiro acesso (D4) | aguarda sua decisão | cadastro novo nasce ativo |
| "Cliente desde" com data futura | ajuste pequeno notado na C3 | aparece para quem só tem reserva futura |
| Criar, remarcar e cancelar reserva pelo navegador | não exercitados nos testes de tela | cobertos só pelos testes de API |

## O que mudou com as etapas 0 a 2

- "Esqueci minha senha" deixa de mostrar o link. Sem provedor de e-mail, **não há recuperação automática**.
- Remarcar passa a exigir horário dentro do funcionamento; se a duração mudar, respeita mínimo e máximo. Pelo jogador, o preço é recalculado; pelo estabelecimento, o valor é mantido.
- Duas reservas simultâneas do mesmo horário: a segunda recebe "Já existe uma reserva nesse horário".
- Funcionário desativado ou rebaixado perde o acesso na hora.
- O slug `plataforma` passa a ser reservado (ninguém o usava).
- Duas migrações aditivas. Ensaio em cópia do backup de 28/11/2026: contagens iguais, nenhuma linha sem organização e a imagem anterior funcionando sobre o banco migrado.
- S2 é de configuração e depende de um provedor de SMS ou WhatsApp.

## Testes

```bash
cd apps/backend && npm test && npm run test:isolation
```

O segundo sobe um PostgreSQL descartável em `127.0.0.1`, aplica as migrações, confere se o `schema.prisma` bate com elas e roda `test/*.e2e-spec.ts`. O `publicar.sh` ainda **não** o executa.
