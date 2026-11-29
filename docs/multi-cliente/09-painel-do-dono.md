# 9. Painel do Dono: plano da fase 1

Área da plataforma em `/plataforma`, só para quem opera o Jogaê. Escrito em 29/11/2026; **nada programado ainda**. Desenho das telas (privado): https://claude.ai/artifact/5SLyChLP4FPxevFjbHvRec

## 9.1 O que entra

| Entra na fase 1 | Fica para depois |
|---|---|
| Login com senha e código do celular | Análises (esportes, horários, risco) |
| Visão geral com números somados | Cadastrar cliente pela tela |
| Lista de clientes com filtros e busca | Planos, limites e recursos pela tela |
| Ficha do cliente: árvore, uso, histórico | Estrutura com coleta automática de saúde |
| Suspender e reativar com motivo | Entrar na conta de um cliente para suporte |

## 9.2 Acesso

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

A área da plataforma **não declara escopo** para ler: com o [isolamento no banco](08-isolamento-no-banco.md), qualquer consulta direta volta vazia. Os dados saem de funções do banco que só devolvem o permitido (`SECURITY DEFINER`, `search_path` fixo, execução só para `jogae_app`):

| Função | Devolve |
|---|---|
| `platform_overview(de, até)` | totais, reservas por semana, caminho até a primeira reserva |
| `platform_organizations()` | uma linha por organização: nome, link, situação, contagens, última reserva, nome e e-mail do proprietário |
| `platform_organization(id)` | unidade, quadras (nome, esporte, tem preço) e quantas pessoas por papel |

Nenhuma devolve reserva, cliente final, telefone de jogador ou anotação. Suspender e reativar usam o escopo só daquela organização. O histórico mostra o registro de ações dela, sem o conteúdo das ações da equipe além do que o `AuditLog` já grava.

Limite: as funções protegem contra consulta errada, não contra quem execute código dentro da API.

## 9.4 Rotas e telas

| Rota da API | Tela |
|---|---|
| `POST /platform/auth/login`, `POST /platform/auth/verify` | `/plataforma` |
| `GET /platform/me` | todas |
| `GET /platform/overview?dias=30` | `/plataforma/visao-geral` |
| `GET /platform/organizations` | `/plataforma/clientes` |
| `GET /platform/organizations/:id` e `/history` | `/plataforma/clientes/:id` |
| `POST /platform/organizations/:id/suspend` e `/activate` | ficha do cliente |

No front, `features/platform/`, carregado só quando alguém abre `/plataforma` (o jogador não baixa esse código), com `noindex`. Os links `plataforma` e `admin` já estão reservados.

## 9.5 O que cada número quer dizer

Datas no fuso de São Paulo; período padrão de 30 dias.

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
| 1. Acesso | tabela, comando, login em dois passos, proteção das rotas | testes: senha e código errados, bloqueio, código repetido, sessão expirada ou desativada; token de arena recusado na plataforma e o contrário |
| 2. Números | funções do banco, visão geral e lista | números conferidos com dados montados no teste; sem escopo, consulta direta na plataforma volta vazia; nenhuma resposta contém telefone ou nome de cliente final |
| 3. Ações | ficha, histórico, suspender e reativar | arena suspensa deixa de aceitar reserva e volta ao reativar; motivo registrado |
| 4. Telas | login, visão geral, clientes e ficha, como no desenho | fluxo completo em navegador, em 375, 768 e 1280 px, com teclado |
| 5. Ensaio | ambiente de teste e cópia do backup | migração sobre a cópia sem perda; restauração em servidor novo |

O teste de rotas do RLS passa a exigir que cada rota nova use a proteção da plataforma.

## 9.7 Publicação

1. Publicar antes a branch atual ([8](08-isolamento-no-banco.md#publicação-em-dois-passos)): a fase 1 depende do modelo novo e do RLS.
2. Publicar a fase 1: sem as variáveis, nada fica exposto.
3. Gerar `PLATFORM_JWT_SECRET` e `PLATFORM_TOTP_KEY` no `.env` sem mostrá-los, repassá-los no `compose.yaml`, subir a API.
4. Criar a conta por comando; a senha é trocada e o autenticador cadastrado por você.

Perdeu o celular ou a senha: `reset` no servidor. Para desligar a área: retirar as variáveis.

## 9.8 Decisões

| # | Pergunta | Recomendação |
|---|---|---|
| P1 | Publicar a branch atual antes de começar? | Sim; dá para programar antes, mas a fase 1 só vai ao ar depois |
| P2 | `/plataforma` aberta na internet ou só por túnel SSH? | Aberta, com os dois fatores, para usar do celular |
| P3 | Conta separada (`PlatformAdmin`) em vez de papel no `User`? | Sim |
| P4 | Mostrar nome e e-mail do proprietário? | Sim: é o seu cliente |
| P5 | Contas de demonstração entram nos números? | Marcar e deixar fora por padrão; hoje tudo em produção é teste |
| P6 | "Parada" com 14 dias sem reserva está bom? | Sim, ajustável depois |
