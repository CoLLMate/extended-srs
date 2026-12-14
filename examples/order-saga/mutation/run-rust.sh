#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$ROOT_DIR/mbt/node_modules/.bin:$PATH"

CARGO_MUTANTS_BIN="${CARGO_MUTANTS_BIN:-$(command -v cargo-mutants || find "${HOME}/.local/share/mise/installs/cargo-cargo-mutants" -name cargo-mutants -type f 2>/dev/null | head -n 1)}"

if [ -z "$CARGO_MUTANTS_BIN" ] || [ ! -x "$CARGO_MUTANTS_BIN" ]; then
  echo "ERROR: cargo-mutants not found. Install with: cargo install --locked cargo-mutants" >&2
  exit 1
fi

cd "$ROOT_DIR/mbt/rust"
exec "$CARGO_MUTANTS_BIN" mutants --in-place -o "$ROOT_DIR/mutation/mutants.out"
