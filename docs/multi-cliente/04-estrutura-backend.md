# 4. Estrutura do backend

Resultado da etapa A (28/11/2026) e das pendências de organização (29/11/2026). Nenhuma das duas mudou rotas, proteções, respostas ou banco.

```
apps/backend/src/
├── shared/        config, database, security, rate-limit, http, health, money.ts
├── integrations/  cep, weather
└── modules/
    ├── identity/      auth, player-auth, staff-auth
    ├── tenancy/       staff
    ├── storefront/    dados públicos, tema, endereços reservados
    ├── courts/        quadras, quadra pública, manutenção
    ├── booking/       reserva
    │   ├── http/      rotas e DTOs
    │   ├── usecases/  agenda, disponibilidade, jogador, estabelecimento, remarcação
    │   ├── domain/    preço, horários livres, duração, desconto, prazos, entradas
    │   ├── data/      todas as consultas e gravações de reserva
    │   └── testing/   cenário compartilhado pelos testes
    ├── reports/
    ├── customers/
    ├── catalog/       coupons, equipment, instructors
    ├── engagement/    reviews, waitlist
    ├── notifications/
    └── assistant/     chat
        ├── context/   dados públicos do estabelecimento
        ├── prompt/    instruções e data/hora de cada pedido
        ├── tools/     horários livres, preço e previsão
        └── providers/ OpenAI e Anthropic
```

## Para onde foi o antigo `reservations.service.ts`

| Era | Agora |
|---|---|
| estatísticas, tema e página da arena | `storefront/storefront.service.ts` |
| quadra pública | `courts/public-court.service.ts` |
| manutenção | `courts/maintenance.service.ts` |
| relatórios | `reports/reports.service.ts` |
| agendas, hoje, código, resumo da semana | `booking/usecases/agenda.service.ts` |
| reservar, cancelar, remarcar (jogador) | `booking/usecases/player-booking.service.ts` |
| criar, cancelar, remarcar, status (estabelecimento) | `booking/usecases/owner-booking.service.ts` |
| validar e gravar remarcação | `booking/usecases/reschedule.service.ts` |
| preço, conflito, trava e cupom | `booking/domain/`, `booking/data/`, `courts/data/` |

## Reservas: onde mexer

| Para mudar | Arquivo |
|---|---|
| como uma reserva é gravada, conferida ou remarcada | `booking/data/booking.repository.ts` |
| o que uma tela de agenda ou o histórico lê | `booking/data/agenda.repository.ts` |
| o que ocupa uma quadra (conflito e horários livres) | `booking/data/occupancy.ts` |
| o valor de um período | `booking/domain/availability.ts` (`quoteRange`) |
| o que um caso de uso recebe | `booking/domain/inputs.ts`; os DTOs HTTP implementam esses tipos |

O assistente pede os horários a `AvailabilityService`, exportado por `booking`. O valor que ele informa sai da mesma função que cobra a reserva; antes havia duas contas, que divergiam em um centavo em alguns valores. O valor cobrado não mudou.

Os testes de reserva ficam em `booking/usecases/*.spec.ts` (criação, cupom e equipamento, cancelamento e status, remarcação, agenda) e `courts/maintenance.service.spec.ts`.

## Contexto de cliente (B1)

`JwtAuthGuard` resolve `{ organizationId, establishmentId, role }` no banco; as rotas recebem com `@CurrentTenant()` (`modules/tenancy/`). Conta sem vínculo ativo recebe 403. Nada do token ou do navegador define o cliente.

Rotas de gestão declaram `@Can('...')` e passam pelo `PermissionsGuard`; sem permissão declarada, a rota é negada. A tabela papel → permissões está em `modules/tenancy/permissions.ts`.

## O que o próprio banco garante (B3)

| Regra | Como |
|---|---|
| Reserva, cupom, instrutor e equipamento do mesmo cliente | chaves compostas `(id, organizationId)` |
| Quadra, instrutor e equipamento na unidade da própria organização | chave composta com `Establishment` |
| Equipamento só ligado a quadra da mesma unidade | gatilho em `_EquipmentCourts` |
| Duas reservas válidas nunca se sobrepõem | restrição `Reservation_no_overlap` (vira 409 na API) |
| Reserva ligada à ficha da própria organização; uma ficha por telefone | chave composta e índice único em `Customer` |
| Fim depois do início | restrição `Reservation_period_check` |
| Instantes com fuso | `timestamptz` (a data de nascimento continua `date`) |

Reserva contra manutenção continua garantida só pelo código, com a trava por quadra.

## Regras

- Rota chama caso de uso, que usa regra e dados.
- Um módulo usa outro pelo que o módulo exporta.
- Só `booking` tem camadas; módulo simples fica com rota e serviço.

## Como a mudança de 29/11/2026 foi conferida

227 testes unitários (um novo, do preço), 125 contra banco real e uma comparação temporária, antes e depois, das respostas das rotas de reserva, do que fica gravado, das notificações disparadas e de tudo o que o chat envia à IA (com a IA simulada).

## Ainda por fazer

- `courts`, `reports` e `storefront` continuam consultando o banco direto nos serviços; é o previsto para módulo simples.
