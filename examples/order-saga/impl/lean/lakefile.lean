import Lake
open Lake DSL

/-! The executable Lean specs of the three aggregates of `../../srs.md` and the proofs that every
behaviour keeps the invariants INV-ORD-*, INV-INV-* and INV-PAY-*. Lean core only, so that
leanfran can compile the specs into TypeScript, Go and Rust and the proofs build in seconds. -/

package «order-saga-aggregates»

@[default_target]
lean_lib OrderSaga
