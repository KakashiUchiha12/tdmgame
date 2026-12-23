#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

NODE_BIN="${NODE_BIN:-/usr/bin/node}"
if [[ ! -x "$NODE_BIN" ]]; then
  NODE_BIN="$(command -v node)"
fi

export PORT="${PORT:-4800}"
export HOST="${HOST:-0.0.0.0}"
export DATA_DIR="${DATA_DIR:-$SCRIPT_DIR/data}"

mkdir -p "$DATA_DIR"
echo "[fps-backend] Starting Node.js backend ($("$NODE_BIN" -v)) on http://${HOST}:${PORT} (data: ${DATA_DIR})"
exec "$NODE_BIN" "$SCRIPT_DIR/src/server.js"
