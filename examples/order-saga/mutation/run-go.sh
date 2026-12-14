#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
GREMLINS_BIN="${GREMLINS_BIN:-$(command -v gremlins || echo "${HOME}/go/bin/gremlins")}"

if [ ! -x "$GREMLINS_BIN" ]; then
  echo "ERROR: gremlins not found. Install with: go install github.com/go-gremlins/gremlins/cmd/gremlins@latest" >&2
  exit 1
fi

cd "$ROOT_DIR/mbt/go"
exec "$GREMLINS_BIN" unleash \
  --invert-logical \
  --invert-assignments \
  --invert-loopctrl \
  --remove-self-assignments \
  --output-diff-statuses l \
  ./shell/...
