#!/usr/bin/env bash
# Derruba tudo que ./scripts/up.sh iniciou. Use --volumes para apagar também os dados.
set -euo pipefail
cd "$(dirname "$0")/.."

args=(down --remove-orphans)
if [[ "${1:-}" == "--volumes" ]]; then
  args+=(--volumes)
fi
docker compose "${args[@]}"
