# 4. Estrutura do backend

Resultado da etapa A (28/11/2026): só organização; rotas, proteções, respostas e banco não mudaram.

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
    │   ├── usecases/  agenda, jogador, estabelecimento, remarcação
    │   ├── domain/    preço, duração, desconto, prazos
    │   └── data/      conflito, preço e uso de cupom no banco
    ├── reports/
    ├── customers/
    ├── catalog/       coupons, equipment, instructors
    ├── engagement/    reviews, waitlist
    ├── notifications/
    └── assistant/     chat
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

## Ainda por fazer

- Os casos de uso ainda consultam o Prisma direto; as consultas com contexto de cliente entram em `data/` na etapa B.
- Casos de uso recebem os DTOs de `booking/http/dto`.
- `assistant/chat.service.ts` continua grande e repete parte da agenda.
- Os cenários de reserva seguem num arquivo só (`booking/booking.spec.ts`).
