#!/usr/bin/env bash
# Gates do projeto: typecheck + testes automatizados (Vitest) contra um Postgres próprio.
# Não toca no ambiente de ./scripts/up.sh (projeto Compose separado: catraca-gates).
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose -f docker-compose.gates.yml)
cleanup() { "${compose[@]}" down --volumes --remove-orphans > /dev/null 2>&1 || true; }
trap cleanup EXIT

"${compose[@]}" build tests
"${compose[@]}" run --rm tests

echo "GATES OK"
