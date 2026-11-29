#!/usr/bin/env bash
# Ambiente de teste do Jogaê: subir | dados | situacao | parar
set -euo pipefail
cd "$(dirname "$0")"

gerar_senhas() {
  # Ambiente criado antes do isolamento no banco: falta só a senha do usuário restrito.
  if [ -f .env ] && ! grep -q '^ENSAIO_APP_PASSWORD=' .env; then
    echo "ENSAIO_APP_PASSWORD=$(openssl rand -hex 16)" >> .env
  fi
  for chave in ENSAIO_PLATFORM_JWT_SECRET ENSAIO_PLATFORM_TOTP_KEY; do
    if [ -f .env ] && ! grep -q "^$chave=" .env; then
      echo "$chave=$(openssl rand -hex 32)" >> .env
    fi
  done
  [ -f .env ] && return 0
  ( umask 077
    {
      echo "# Só para o ambiente de teste. Não vai para o git."
      echo "ENSAIO_DB_PASSWORD=$(openssl rand -hex 16)"
      echo "ENSAIO_APP_PASSWORD=$(openssl rand -hex 16)"
      echo "ENSAIO_JWT_SECRET=$(openssl rand -hex 32)"
      echo "ENSAIO_PLATFORM_JWT_SECRET=$(openssl rand -hex 32)"
      echo "ENSAIO_PLATFORM_TOTP_KEY=$(openssl rand -hex 32)"
      echo "ENSAIO_SENHA_DONO=Dono-$(openssl rand -hex 6)"
      echo "ENSAIO_SENHA_EQUIPE=Equipe-$(openssl rand -hex 6)"
    } > .env )
}

carregar_dados() {
  # A saída lista contas fictícias; as senhas são as do .env.
  docker compose --profile seed run --rm --build seed > ultimo-seed.log 2>&1 \
    || { tail -30 ultimo-seed.log; echo "Falha ao carregar os dados." >&2; exit 1; }
}

case "${1:-}" in
  subir)
    gerar_senhas
    nice -n 10 docker compose build --quiet api web
    docker compose up -d --wait
    QUANTAS=$(docker exec jogae-ensaio-db psql -U jogae -d jogae_ensaio -tAc 'select count(*) from "Establishment"')
    [ "$QUANTAS" -gt 0 ] || carregar_dados
    echo "No ar em http://127.0.0.1:8120 (senhas em $(pwd)/.env)"
    ;;
  dados)
    carregar_dados
    echo "Dados de demonstração recarregados (o que foi criado nas contas de demonstração é apagado)."
    ;;
  situacao)
    docker compose ps --format 'table {{.Name}}\t{{.Status}}\t{{.Ports}}'
    ;;
  parar)
    docker compose down
    echo "Parado. O banco de teste fica em memória: os dados foram descartados."
    ;;
  *)
    echo "uso: $0 subir | dados | situacao | parar" >&2
    exit 1
    ;;
esac
