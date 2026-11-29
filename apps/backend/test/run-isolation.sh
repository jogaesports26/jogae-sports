#!/usr/bin/env bash
# Testes contra um Postgres de verdade: sobe um contêiner descartável (só em 127.0.0.1, dados em
# memória), aplica as migrações, roda test/*.e2e-spec.ts e remove o contêiner.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="jogae-test-db-$$"
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --rm --name "$NAME" --memory 512m --cpus 1 \
  --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=jogae -e POSTGRES_PASSWORD=teste -e POSTGRES_DB=jogae_test \
  -p 127.0.0.1::5432 postgres:16.15-alpine >/dev/null
PORT=$(docker port "$NAME" 5432/tcp | head -1 | awk -F: '{print $NF}')
for _ in $(seq 60); do
  docker exec "$NAME" pg_isready -h 127.0.0.1 -U jogae -d jogae_test >/dev/null 2>&1 && break
  sleep 1
done

# Como em produção: o dono aplica as migrações; a API conecta com o usuário restrito.
export DIRECT_URL="postgresql://jogae:teste@127.0.0.1:$PORT/jogae_test?schema=public"
export DATABASE_URL="postgresql://jogae_app:senha-somente-de-teste@127.0.0.1:$PORT/jogae_test?schema=public"
export JWT_SECRET="segredo-somente-de-teste-com-mais-de-32-caracteres"
export PLATFORM_JWT_SECRET="segredo-da-plataforma-somente-de-teste-123456"
export PLATFORM_TOTP_KEY="chave-do-autenticador-somente-de-teste-123456"
export TZ=America/Sao_Paulo
export OTP_EXPOSE_DEV_CODE=true
export WEATHER_ENABLED=false OPENAI_API_KEY= ANTHROPIC_API_KEY=

npx prisma migrate deploy >/dev/null
# Falha se o schema.prisma e as migrações divergirem.
npx prisma migrate diff --from-url "$DIRECT_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
npx ts-node --transpile-only src/cli/database-role.ts >/dev/null
npx jest --config ./test/jest-e2e.json --runInBand "$@"
