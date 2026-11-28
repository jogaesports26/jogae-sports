# 1. Diagnóstico: o Jogaê para vários clientes

Base: commit `0275909` e consultas **somente leitura** ao banco de produção em 28/11/2026. Marcas: **[confirmado]** = lido no código ou medido; **[hipótese]** = inferência não testada.

## 1.1 Estrutura atual

| Camada | O que é |
|---|---|
| Front | React 19 + Vite (`apps/frontend`), rotas em `src/App.tsx`: landing, `/painel/**` (gestão), `/:slug/**` (lojinha e embed), `/minhas-reservas` |
| Servidor web | `apps/frontend/server/server.ts`: estáticos, `<head>` e tema por slug, CSP |
| API | NestJS 11, módulos por domínio em `apps/backend/src` |
| Banco | PostgreSQL 16, Prisma 6, 21 migrações, 13 modelos (`apps/backend/prisma/schema.prisma`) |
| Produção | Compose em `/srv/apps/jogae`, publicação com `./publicar.sh` |

Dados em produção **[confirmado]**: 8 contas de dono (4 com slug), 3 funcionários, 22 quadras, 269 reservas, 2 jogadores, 10 cupons, 11 equipamentos, 9 instrutores, 9,3 MB. Não há reservas sobrepostas, nem referência cruzada entre donos (instrutor, cupom, equipamento), nem jogador em duas arenas.

### Como a posse dos dados funciona hoje

**O cliente é o usuário.** `User` com `role = COURT_OWNER` é ao mesmo tempo o login, o cliente que contrata e o estabelecimento (`establishmentName`, `establishmentSlug`, `theme`, `amenities`, `monthlyRevenueGoal`...).

```
User (dono = cliente = estabelecimento)
├── Court ── PriceRule, Reservation, MaintenanceBlock, RecurringMaintenanceBlock, Review, Waitlist
│             └── Reservation ── ReservationEquipment
├── Instructor, Coupon (código único por dono), Equipment
└── StaffMember (tabela de login separada, e-mail único global)
Player (global, telefone único) ── Reservation, Review
OtpCode (global, por telefone) · PasswordResetToken (só de User)
```

### Fluxos principais

| Fluxo | Caminho no código |
|---|---|
| Cadastro e login do dono | `auth/auth.service.ts` (`register`, `login`), JWT de 7 dias em `localStorage` (`lib/api.ts`) |
| Login de funcionário | `staff-auth/staff-auth.service.ts`: JWT com `ownerId` e `permission` dentro do token |
| Escopo na API | `@CurrentOwnerId()` (`auth/decorators/current-owner-id.decorator.ts`) e `where: { ownerId }` em cada serviço |
| Login do jogador | `player-auth/player-auth.service.ts`: OTP de 6 dígitos, sem provedor de SMS |
| Reserva | `reservations/reservations.service.ts` (`createForPlayer`, `create`, `calculatePrice`, `assertNoConflict`) |
| Disponibilidade e preço | Derivados de `PriceRule` menos reservas e bloqueios; horário de funcionamento = união das regras de preço |
| Cancelamento | Até 2 h antes; avisa a fila de espera (`waitlist/waitlist.service.ts`) |
| Pagamento | **Não existe.** Só `priceSnapshot`; cobrança é combinada fora do sistema |
| Notificações | `notifications/notifications.service.ts` apenas grava log |
| Arquivos | Fotos, capa e logo em base64 no banco (corpo de até 10 MB, `main.ts`) |
| Integrações | ViaCEP, OpenAI ou Anthropic (chat), Open-Meteo (clima), com chaves **globais** do servidor |

## 1.2 O que já isola bem

**[confirmado]** Não é um sistema de um cliente só: toda rota autenticada de dono ou funcionário que li filtra por dono. Quadras (`CourtsService.findOneOrThrow`), reservas e bloqueios (via quadra), relatórios (`getOwnerCourtsForReport`), clientes (`court: { ownerId }`), cupons, equipamentos (inclusive o vínculo equipamento-quadra), instrutores, avaliações, fila de espera e equipe. Não encontrei IDOR entre donos nas rotas de gestão.

O limite: esse isolamento depende de cada consulta lembrar do filtro, não há teste dedicado a ele e o banco não impede nada: para a Row Level Security valer, a API precisará conectar com um usuário sem privilégios de superusuário.

## 1.3 Falhas de segurança (corrigir antes de qualquer cliente)

| # | Gravidade | Achado | Evidência |
|---|---|---|---|
| S1 | **Crítica** | `POST /auth/forgot-password` devolvia o token de redefinição na resposta (`devResetToken`). | `auth.service.ts` (`forgotPassword`) |
| S2 | **Crítica** | O modo de demonstração do login do jogador (`OTP_EXPOSE_DEV_CODE`) precisa estar desligado em qualquer ambiente com clientes reais; depende de um provedor de SMS ou WhatsApp. | `player-auth.service.ts` (`requestOtp`) |
| S3 | Alta | Funcionário desativado, rebaixado ou com senha trocada continua com o acesso antigo por até 7 dias: o token não é conferido no banco. | `jwt-auth.guard.ts`, `staff-auth.service.ts` |
| S4 | Alta | O jogador remarca sem validar duração, horário de funcionamento nem recalcular preço: reserva barata de 1 h vira 5 h no horário nobre pelo mesmo valor. | `reservations.service.ts` (`validateAndApplyReschedule`) |
| S5 | Alta | Conflito de horário é checado fora de transação: duas reservas simultâneas do mesmo horário passam. O limite de uso do cupom tem a mesma corrida. | `createForPlayer`, `create` |
| S6 | Média | A agenda pública devolve o custo e o motivo das manutenções. | `getPublicAgenda` |
| S7 | Média | Trocar ou redefinir senha não derruba sessões abertas do dono. | `resetPassword` |
| S8 | Baixa | Fila de espera pública grava telefone sem confirmação; cadastro de arena é aberto, sem aprovação. | `waitlist.controller.ts`, `auth.controller.ts` |

## 1.4 O que impede vender para vários estabelecimentos

| # | Problema | Efeito |
|---|---|---|
| M1 | Cliente, estabelecimento e login são a mesma linha (`User`) | Impossível ter duas unidades, dois sócios ou trocar o responsável |
| M2 | `StaffMember` é um login à parte, preso a um dono, só com `MANAGE_RESERVATIONS` ou `VIEW_ONLY` | A mesma pessoa não atende duas arenas; sem administrador ou gerente; sem convite nem recuperação de senha |
| M3 | Não existe administrador da plataforma | Suporte e suspensão de cliente só direto no banco |
| M4 | Sem assinatura, status do cliente ou limites | Os planos da landing (`Pricing.tsx`) não são aplicados; não há como suspender inadimplente |
| M5 | `Player` global: nome e **data de nascimento** são compartilhados. `PATCH /customers/:playerId/birth-date` de uma arena muda o que a outra vê | Vazamento e sobrescrita entre clientes |
| M6 | Não há cadastro de cliente da arena: a lista é recalculada agrupando reservas por telefone, em memória, sem paginação no banco (`customers.service.ts`) | Sem anotações, bloqueio ou consentimento por arena; fica lento com volume |
| M7 | Sem auditoria | Não se sabe quem cancelou, mudou preço ou criou acesso |
| M8 | Fuso e local fixos: `TZ=America/Sao_Paulo` no servidor, datas montadas no fuso do processo, clima fixo em Fortaleza | Arena em outro fuso fica com horários errados |
| M9 | Chaves de IA e limite diário do chat globais (500/dia no total) | Um cliente consome a cota de todos; custo não atribuível |
| M10 | Notificações só em log; sem e-mail transacional | Sem convite, sem recuperação de senha real, sem aviso ao jogador |
| M11 | Imagens em base64 no banco | Banco e backup crescem com o número de clientes |
| M12 | Limitadores em memória (`attempt-limiter.ts`) | Só funcionam com uma instância da API |

## 1.5 Global, fixo ou "de um estabelecimento só"

| Item | Onde | Situação desejada |
|---|---|---|
| `User.establishment*`, `theme`, `amenities`, `coverPhotoUrl`, `monthlyRevenueGoal` | schema | `Establishment` |
| `ownerId` em `Court`, `Instructor`, `Coupon`, `Equipment`, `StaffMember` | schema | organização e estabelecimento |
| `Player.name`, `Player.birthDate` | schema | cadastro por organização |
| Cancelamento com 2 h de antecedência (`CANCELLATION_MIN_NOTICE_MS`) | `reservations.service.ts` | configuração do estabelecimento |
| Lembrete 2 h antes (`REMINDER_WINDOW_MS`) | `reservation-reminder.scheduler.ts` | configuração do estabelecimento |
| Janela de 7 dias (`BOOKING_WINDOW_DAYS`) | `chat.service.ts` e front | configuração do estabelecimento |
| Lista de slugs reservados duplicada | `common/reserved-slugs.ts` e `server/server.ts` | uma fonte, ou teste que compare |
| `GET /public/stats` | `getPublicStats` | continua global (só contagens) |

## 1.6 Testes e pontos frágeis

- **[confirmado]** Linha de base: 174 testes no backend (24 suítes) e 62 no front, todos passando. São unitários com Prisma simulado; **nenhum** testa isolamento entre donos nem roda contra banco real.
- `reservations.service.ts` (1.377 linhas) concentra agenda, preço, reservas, relatórios, lojinha e estatísticas; `chat.service.ts` repete parte da lógica de agenda.
- A montagem do perfil está duplicada em `getProfile` e `updateProfile`.
- `PrismaExceptionFilter` transforma qualquer erro de chave estrangeira (P2003) em "Sessão expirada", o que esconderia erros de migração.
- **[hipótese]** O agendador de lembretes envia em duplicidade se houver duas instâncias.
