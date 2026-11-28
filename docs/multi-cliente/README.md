# Jogaê para vários clientes

1. [Diagnóstico](01-diagnostico.md): como o sistema funciona hoje e o que falta.
2. [Arquitetura-alvo e permissões](02-arquitetura-alvo.md): modelo, isolamento e **decisões pendentes** (2.9).
3. [Plano de migração](03-migracao.md): etapas, critérios, riscos e rollback.

## Situação (28/11/2026)

| Etapa | Estado |
|---|---|
| 0. Segurança | código pronto, **não publicado**. Corrige S1, S3, S4, S5, S6 e S7; S2 depende de configuração; S8 depende da decisão D4 |
| 1. Rede de testes | pronta: `npm run test:isolation` em `apps/backend` (precisa de Docker) |
| 2. Expandir o banco | pronta e ensaiada em cópia do backup de 28/11/2026, **não publicada** |
| 3 a 7 | não iniciadas; dependem das decisões D1 a D8 |

O diagnóstico descreve o commit `0275909`, anterior a estas mudanças.

## O que muda ao publicar as etapas 0 a 2

- "Esqueci minha senha" deixa de mostrar o link. Sem provedor de e-mail, **não há recuperação automática**.
- Remarcar passa a exigir horário dentro do funcionamento; se a duração mudar, respeita mínimo e máximo. Pelo jogador, o preço é recalculado; pelo estabelecimento, o valor é mantido.
- Duas reservas simultâneas do mesmo horário: a segunda recebe "Já existe uma reserva nesse horário".
- Funcionário desativado ou rebaixado perde o acesso na hora.
- O slug `plataforma` passa a ser reservado (ninguém o usa hoje nos dados do backup ensaiado).
- Duas migrações aditivas. Voltar a imagem continua funcionando sobre o banco migrado (testado).
- S2 é de configuração e depende de um provedor de SMS ou WhatsApp.

## Conferências depois de publicar

As consultas da seção 3.4 do [plano](03-migracao.md); todas devem dar zero.

## Testes

```bash
cd apps/backend && npm test && npm run test:isolation
```

O segundo sobe um PostgreSQL descartável em `127.0.0.1`, aplica as migrações, confere se o `schema.prisma` bate com elas e roda `test/*.e2e-spec.ts`. O `publicar.sh` ainda **não** o executa.
