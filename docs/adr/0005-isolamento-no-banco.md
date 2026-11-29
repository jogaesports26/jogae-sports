# ADR 0005: Row Level Security com um papel restrito e escopo por operação

- Data: 2026-11-29
- Status: Aceita (o dono pediu a implementação). Ainda não publicada.

## Contexto
O isolamento dependia dos filtros do código e das chaves compostas. Uma consulta sem filtro entregaria dados de outra organização.

## Decisão
A API conecta como `jogae_app`; o dono das tabelas fica para migrações e operação. Cada operação do Prisma vai numa transação que declara o escopo (uma organização ou todas). Sem declaração, nenhuma linha.

## Alternativas
- Conectar como dono e trocar de papel só nas rotas do painel: dispensa senha nova, mas o que esquecesse de declarar ficaria sem restrição.
- Uma transação por requisição: prende conexões durante chamadas externas e muda o que é desfeito em caso de erro.
- Um papel por tipo de acesso (público, jogador, plataforma): mais forte nas rotas públicas, com várias conexões e políticas para manter. Fica para depois.

## Consequências
Tabela ou rota nova precisa declarar política ou escopo. Restaurar em servidor novo exige criar o papel antes. Detalhes e limites em [../multi-cliente/08-isolamento-no-banco.md](../multi-cliente/08-isolamento-no-banco.md).
