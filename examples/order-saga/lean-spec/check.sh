#!/usr/bin/env bash
# Checks the Lean proofs of this folder and the two controls that show the check is not vacuous.
# Step 0 builds every Lean target (the refinement and the run of OrderSagaRun.lean are not part of
# `quint verify --proofs`).
# Run from this folder after sourcing ../spike/lean-chain/env.sh. Exits non-zero on the first unexpected result.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
spec="$here/../quint/order_saga.qnt"
props=(SAF_001 SAF_002 SAF_003 SAF_004)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

verify() { quint verify "$1" --main order_saga --backend veil --proofs "$2" --invariants "${props[@]}"; }

echo "== 0. lake build: the safety proofs, the refinement and the executed scenario"
(cd "$here" && lake build >"$tmp/lake.log" 2>&1) || { tail -30 "$tmp/lake.log"; exit 1; }
tail -1 "$tmp/lake.log"

echo "== 1. the proofs: every SAF property is proved"
verify "$spec" "$here/SafetyProof.lean" | tee "$tmp/ok.log" | grep -E '✓|✗|\[ok\]|error:'
[ "$(grep -c '✓ SAF_00[1-4] is proved' "$tmp/ok.log")" -eq 4 ]

echo "== 2. control: SAF_003's proof replaced by sorry is not counted"
mkdir "$tmp/sorry"
perl -0pe 's/(theorem SAF_003_holds : holds% SAF_003 := by\n).*?\n\n/$1  sorry\n\n/s' \
  "$here/SafetyProof.lean" >"$tmp/sorry/SafetyProof.lean"
grep -q '^  sorry$' "$tmp/sorry/SafetyProof.lean"
if verify "$spec" "$tmp/sorry/SafetyProof.lean" >"$tmp/sorry.log" 2>&1; then
  echo "unexpected: the check passed"; exit 1
fi
grep -E '✓|✗' "$tmp/sorry.log"
grep -q '✗ SAF_003 is not proved' "$tmp/sorry.log"

echo "== 3. control: a model where Payment captures again (SAF-001 broken) fails the same proof"
mkdir "$tmp/broken"
perl -0pe 's/(def canPayCapture.*?)w\.payments\.get\(id\)\.status == PayAuthorized,/$1Set(PayAuthorized, PayCaptured).contains(w.payments.get(id).status),/s' \
  "$spec" >"$tmp/broken/order_saga.qnt"
! cmp -s "$spec" "$tmp/broken/order_saga.qnt"
if verify "$tmp/broken/order_saga.qnt" "$here/SafetyProof.lean" >"$tmp/broken.log" 2>&1; then
  echo "unexpected: the check passed"; exit 1
fi
grep -E '✓|✗' "$tmp/broken.log"
echo "   first error (the payCapture case of inv_step):"
grep -m1 -A1 -E 'SafetyProof\.lean:[0-9]+:[0-9]+: [A-Z]' "$tmp/broken.log" || true
grep -q '✗' "$tmp/broken.log"
echo "   and TLC finds the SAF-001 violation in that model:"
if quint verify "$tmp/broken/order_saga.qnt" --backend tlc --main order_saga_verify --invariant SAF_001 \
  >"$tmp/broken-tlc.log" 2>&1; then
  echo "unexpected: TLC found no violation"; exit 1
fi
grep -E 'violation|Violation' "$tmp/broken-tlc.log" | head -1

echo "== all checks behaved as expected"
