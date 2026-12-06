#!/usr/bin/env bash
# Sobe o produto (app + db), aplica migrações e seed. Retorna quando /health responde.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose up -d --build --wait --wait-timeout 180

cat <<INFO

Catraca no ar.
  WEB  = http://localhost:3000
  API  = http://localhost:3000   (rotas em /api/partner/*)
  KEY  = ${PARTNER_API_KEY:-catraca-partner-dev-key}   (cabeçalho X-Api-Key)

Contas da seed (senha catraca123):
  organizador.a@catraca.dev  organizador.b@catraca.dev  participante@catraca.dev
INFO
