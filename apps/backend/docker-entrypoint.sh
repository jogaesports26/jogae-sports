#!/bin/sh
# Aplica as migrações pendentes (conexão de dono, DIRECT_URL), prepara o usuário restrito e sobe
# a API, que recebe só DATABASE_URL. Falha (e o container reinicia) se algum passo falhar.
set -eu
node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma
node dist/cli/database-role.js
exec env -u DIRECT_URL node dist/main
