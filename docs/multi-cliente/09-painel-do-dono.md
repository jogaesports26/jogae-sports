# 9. Painel do Dono: plano da fase 1

Área da plataforma em `/plataforma`, só para quem opera o Jogaê. Plano aprovado em 29/11/2026, com as recomendações de 9.9. **Etapas 1 (acesso), 2 (números), 3 (ações) e 4 (telas) prontas na branch** e no ambiente de teste, não publicadas. Desenho das telas (privado): https://claude.ai/artifact/5SLyChLP4FPxevFjbHvRec

## 9.1 O que entra

| Entra na fase 1 | Fica para depois |
|---|---|
| Login com senha e código do celular | Análises (esportes, horários, risco) |
| Visão geral com números somados | Cadastrar cliente pela tela |
| Lista de clientes com filtros e busca | Planos, limites e recursos pela tela |
| Ficha do cliente: árvore, uso, histórico | Estrutura com coleta automática de saúde |
| Suspender e reativar com motivo | Entrar na conta de um cliente para suporte |

## 9.2 Acesso

Entra-se com **nome de usuário** (de 3 a 60 caracteres: letras sem acento, números, ponto, hífen ou `_`), não com e-mail.

| Tema | Como |
|---|---|
| Conta | tabela própria `PlatformAdmin`, sem ligação com `User`: cadastro, "esqueci a senha" e equipe das arenas não alcançam |
| Criar e redefinir | só no servidor: `node dist/cli/platform-admin.js create\|reset\|disable\|list`; a senha provisória e a chave do autenticador aparecem uma vez |
| Segundo fator | código de 6 dígitos (TOTP, RFC 6238), feito com o `crypto` do Node, sem dependência nova; código usado não vale de novo |
| Chave do autenticador | cifrada no banco (AES-GCM) com `PLATFORM_TOTP_KEY` |
| Sessão | token assinado com `PLATFORM_JWT_SECRET`, diferente do das arenas; vale 8 horas; conferida no banco a cada pedido; guardada só na aba (`sessionStorage`) |
| Tentativas erradas | 5 bloqueiam a conta por 15 minutos (gravado no banco), além do limite por endereço; a mensagem não diz o que errou |
| Registro | entrada, falha, bloqueio, suspensão e reativação vão para o `AuditLog` |
| Desligado por padrão | sem as duas variáveis no ambiente, as rotas respondem 404 |

Difere de [2.5](02-arquitetura-alvo.md), que previa um `platformRole` no `User`: a tabela separada impede que um erro no cadastro ou na equipe promova alguém.

## 9.3 Privacidade garantida pelo banco

A área da plataforma não lê tabela de arena: com o [isolamento no banco](08-isolamento-no-banco.md), consulta direta no escopo dela volta vazia. Os dados saem de funções do banco (`SECURITY DEFINER`, `search_path` fixo, execução só para `jogae_app`) que **só respondem no escopo da plataforma**:

| Função | Devolve | Estado |
|---|---|---|
| `platform_organizations(...)` | uma linha por organização: nome, link, situação, contagens, valores, última reserva, nome e e-mail do proprietário | pronta |
| `platform_players(...)` | quantos jogadores no período e quantos são novos | pronta |
| `platform_weekly(...)` | reservas por semana | pronta |
| `platform_organization(id)` | unidades, quadras (nome, esporte, ativa, tem preço) e quantas pessoas ativas por papel | pronta |
| `platform_history(id, limite)` | ação, data e papel de quem fez; o motivo, só em suspensão e reativação. Nada sobre reservas | pronta |

Nenhuma devolve reserva, cliente final, telefone de jogador ou anotação. Suspender e reativar usam o escopo só daquela organização, e a mudança e o registro são gravados juntos.

Limite: as funções protegem contra consulta errada, não contra quem execute código dentro da API.

## 9.4 Rotas e telas

| Rota da API | Tela |
|---|---|
| `POST /platform/auth/login`, `POST /platform/auth/verify` | `/plataforma` |
| `GET /platform/me` | todas |
| `GET /platform/overview?dias=30\|90\|365` | `/plataforma/visao-geral` |
| `GET /platform/organizations?situacao=&q=&pagina=` | `/plataforma/clientes` |
| `GET /platform/organizations/:id?dias=` e `/history` | `/plataforma/clientes/:id` |
| `POST /platform/organizations/:id/suspend` e `/activate`, com `reason` | ficha do cliente |

No front, `features/platform/`, carregado só quando alguém abre `/plataforma` (o jogador não baixa esse código), com `noindex`. Os links `plataforma` e `admin` já estão reservados.

## 9.5 O que cada número quer dizer

Datas no fuso de São Paulo; período padrão de 30 dias, contando hoje inteiro e comparado com o anterior do mesmo tamanho. O gráfico semanal mostra 12 semanas e inclui, na semana atual, o que está marcado até domingo. `demonstracao=true` inclui as contas de demonstração.

| Número | Regra |
|---|---|
| Reservas | não canceladas, com início no período |
| Valor reservado | soma do preço dessas reservas, a mesma regra do Financeiro da arena; **não é faturamento do Jogaê** |
| Arena ativa | ao menos uma reserva no período |
| Jogadores | jogadores diferentes com reserva no período |
| Situação "Suspensa" | suspensa por você |
| Situação "Incompleta" | sem quadra, sem preço ou sem nenhuma reserva até hoje |
| Situação "Parada" | já teve reserva, mas nenhuma nos últimos 14 dias nem marcada |
| Situação "Ativa" | as demais |

## 9.6 Etapas

Cada etapa termina com testes e um commit local.

| Etapa | Entrega | Pronta quando |
|---|---|---|
| 1. Acesso ✔ | tabela, comando, login em dois passos, proteção das rotas | testes: senha e código errados, bloqueio, código repetido, sessão expirada ou desativada; token de arena recusado na plataforma e o contrário |
| 2. Números ✔ | funções do banco, visão geral e lista | números conferidos com dados montados no teste; sem escopo, consulta direta na plataforma volta vazia; nenhuma resposta contém telefone ou nome de cliente final |
| 3. Ações ✔ | ficha, histórico, suspender e reativar | arena suspensa deixa de aceitar reserva e volta ao reativar; motivo registrado |
| 4. Telas ✔ | login, visão geral, clientes e ficha, como no desenho | fluxo completo em navegador, em 375, 768 e 1280 px, com teclado |
| 5. Ensaio | ambiente de teste e cópia do backup | migração sobre a cópia sem perda; restauração em servidor novo |

O teste de rotas do RLS passa a exigir que cada rota nova use a proteção da plataforma.

## 9.7 Etapa 1: o que ficou pronto

Código em `apps/backend/src/modules/platform/`, comando em `cli/platform-admin.ts`, migração `20261129100000_platform_admin`.

| Rota | Faz |
|---|---|
| `POST /platform/auth/login` | senha; devolve um comprovante de 5 minutos |
| `POST /platform/auth/verify` | código do autenticador; devolve a sessão de 8 horas |
| `GET /platform/me` | quem está logado |
| `POST /platform/auth/logout` | encerra todas as sessões da conta |
| `POST /platform/auth/password` | troca a senha (12 caracteres ou mais) e encerra as sessões |

```bash
docker exec jogae-api node dist/cli/platform-admin.js create seu.usuario "Seu nome"
docker exec jogae-api node dist/cli/platform-admin.js list
docker exec jogae-api node dist/cli/platform-admin.js reset seu.usuario
docker exec jogae-api node dist/cli/platform-admin.js disable seu.usuario
```

O administrador fica num escopo próprio do banco (`app.scope = 'platform'`): nenhuma rota de arena, pública ou de jogador enxerga a tabela, esse escopo não enxerga dado de arena, e a API não cria nem apaga administrador.

Conferido por `test/platform-auth.e2e-spec.ts`: dois passos, recusa com a mesma mensagem, código usado uma vez só (mesmo em chamadas simultâneas), bloqueio sem brecha para tentativas simultâneas, sessões vencidas, forjadas, encerradas ou desativadas, tokens de arena e plataforma recusados um no outro.

**Limites:** quem souber o seu usuário consegue bloquear a conta por 15 minutos errando a senha cinco vezes (o `reset` no servidor desbloqueia). As proteções do banco não valem contra quem execute código dentro da API. O autenticador precisa do relógio do celular certo.

### As telas

| Endereço | Tela |
|---|---|
| `/plataforma` | senha e depois o código |
| `/plataforma/visao-geral` | indicadores, 12 semanas, pendências, caminho até a primeira reserva e arenas com mais reservas |
| `/plataforma/clientes` | filtros por situação, busca e páginas |
| `/plataforma/clientes/:id` | ficha, estrutura, equipe, histórico, suspender e reativar |
| `/plataforma/senha` | trocar a senha |

Código em `apps/frontend/src/features/platform/`, baixado só por quem abre `/plataforma`. A sessão fica só na aba. O servidor do site responde essas páginas com `noindex` e sem cache. O menu mostra só o que existe: Análises, Configurações e Estrutura do desenho ficam para depois.

Conferido em 29/11/2026 num navegador, contra o ambiente de teste: o fluxo completo (entrar pelo teclado, senha e código errados, visão geral, busca, filtro, suspender, reativar, trocar a senha e sair) e, em 375, 768 e 1280 px, ausência de rolagem lateral, um título por página, alvos de 24 px ou mais e contraste AA.

## 9.8 Publicação

1. Publicar antes a branch atual ([8](08-isolamento-no-banco.md#publicação-em-dois-passos)): a fase 1 depende do modelo novo e do RLS.
2. Publicar a fase 1: sem as variáveis, nada fica exposto.
3. Gerar `PLATFORM_JWT_SECRET` e `PLATFORM_TOTP_KEY` no `.env` sem mostrá-los, repassá-los no `compose.yaml`, subir a API.
4. Criar a conta por comando; a senha é trocada e o autenticador cadastrado por você.

Perdeu o celular ou a senha: `reset` no servidor. Para desligar a área: retirar as variáveis.

## 9.9 Decisões

| # | Pergunta | Recomendação |
|---|---|---|
| P1 | Publicar a branch atual antes de começar? | Sim; dá para programar antes, mas a fase 1 só vai ao ar depois |
| P2 | `/plataforma` aberta na internet ou só por túnel SSH? | Aberta, com os dois fatores, para usar do celular |
| P3 | Conta separada (`PlatformAdmin`) em vez de papel no `User`? | Sim |
| P4 | Mostrar nome e e-mail do proprietário? | Sim: é o seu cliente |
| P5 | Contas de demonstração entram nos números? | Marcar e deixar fora por padrão; hoje tudo em produção é teste |
| P6 | "Parada" com 14 dias sem reserva está bom? | Sim, ajustável depois |
