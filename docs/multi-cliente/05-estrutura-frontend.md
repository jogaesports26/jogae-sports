# 5. Estrutura do frontend

Etapa C1 (28/11/2026): só organização. O JavaScript e o CSS gerados pelo build ficaram idênticos byte a byte aos de antes.

```
apps/frontend/src/
├── app/        rotas (App.tsx) e página não encontrada
├── shared/     components, panel (peças do painel), hooks, lib (API, formatos)
├── styles/     tokens e estilos base
└── features/
    ├── auth/  panel/  agenda/  courts/  customers/  team/
    ├── catalog/  reports/  reviews/  settings/
    ├── storefront/  booking/  player/
    └── landing/  legal/
```

Cada pasta de `features/` guarda as próprias telas, componentes, estilos e chamadas à API. Os testes continuam em `edge/`.

## Telas de reserva e de preços (29/11/2026)

| Tela | Página | Partes |
|---|---|---|
| Quadra pública (reserva) | `booking/CourtBookingPage.tsx` | `booking/court-page/`: carregamento, contas do dia (`daySlots.ts`), fotos, resumo, dia e duração, horários, barra de confirmação, avaliações |
| Preços & disponibilidade | `courts/CourtPricingPage.tsx` | `courts/pricing/`: um hook por bloco que salva, um componente por seção, conferências em `drafts.ts` |

O HTML das duas telas, em 39 situações, e os pedidos enviados ao salvar saíram iguais antes e depois, num navegador com a API simulada.

## Teste das telas contra o backend novo

Imagens construídas, banco descartável com o seed, navegador automático (28/11/2026): login de dono, as telas do painel, cadastro de funcionário pela tela Equipe, login desse funcionário, lojinha, página da quadra e "minhas reservas" com login de jogador abriram sem erro de página. Não foram exercitados pela tela: criar, remarcar e cancelar reserva, nem salvar configurações.

Os pontos observados nesse teste foram corrigidos na C2.

## Equipe e papéis (C2)

| Papel | Na tela | Pode |
|---|---|---|
| Proprietário | Gestor | tudo; entra pelo acesso de dono |
| Administrador | Administrador | tudo o que há hoje no painel; entra por "Sou funcionário" |
| Atendente | Funcionário | Hoje, Quadras e reservas |
| Somente visualiza | Funcionário | Hoje e Quadras, sem alterar |

- Quem administra cria, troca o papel e desativa pessoas; ninguém altera o próprio acesso, e o proprietário não aparece na lista.
- Plano, cobrança e transferência de posse ainda não existem; quando existirem, serão só do proprietário.
- `shared/lib/roles.ts` decide o que a tela mostra; quem garante o acesso é o servidor.
- A tela Hoje não pede dados de gestão para atendente e leitura; eles também não veem botões de criar, editar ou precificar quadras.
- O aviso de limite de requisições está em português.

Conferido no navegador: criar administrador, trocar papel, entrar como administrador e como quem só visualiza, sem nenhuma chamada recusada.

## Ficha do cliente (C3)

Na tela Clientes, abrir um cliente permite corrigir o **nome**, informar a **data de nascimento** e escrever **anotações** (até 1.000 caracteres), também para quem reservou no balcão. Só proprietário e administrador veem; cada arena tem a própria ficha. O telefone não é editável: é ele que identifica a ficha. A exportação CSV inclui as anotações. A rota passou a ser `PATCH /customers/:id` (antes `/customers/:playerId/birth-date`).

## Ainda por fazer

- "Cliente desde" usa a primeira reserva do histórico, mesmo que ela ainda esteja no futuro.

