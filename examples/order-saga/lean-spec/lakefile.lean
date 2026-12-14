import Lake
open Lake DSL

-- Quint's Lean library at the commit of the v0.35.0 tag, the one the npm package 0.35.0 ships.
-- It brings Veil and its dependencies, all on Lean v4.35.0.
require «quint-lean» from git "https://github.com/quint-co/quint" @ "8f5ca049111972f3cb64e7b4e5c18e71275b4dd3" / "lean"

package «order-saga-spec»

/-- `../quint/order_saga.qnt` embedded through Veil, and the proofs of SAF-001..SAF-004 that
`quint verify --proofs` checks. -/
@[default_target]
lean_lib SafetyProof

/-- The executable behaviours of the aggregates and of the saga. Imports Lean core only. -/
lean_lib OrderSagaExec

/-- The executable step of the saga and the proof that it refines the embedded transition relation. -/
@[default_target]
lean_lib OrderSagaRefine

/-- `execStep` run on a scenario, checked with `#guard`. -/
@[default_target]
lean_lib OrderSagaRun
