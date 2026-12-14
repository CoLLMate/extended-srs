import Lake
open Lake DSL

-- Quint's Lean library at the commit of the v0.35.0 tag, the one the npm package 0.35.0 ships.
-- It brings Veil and its dependencies, all on Lean v4.35.0.
require «quint-lean» from git "https://github.com/quint-co/quint" @ "8f5ca049111972f3cb64e7b4e5c18e71275b4dd3" / "lean"

package «stock-chain»

/-- The executable transition function. Imports Lean core only, so leanfran can compile it. -/
lean_lib StockExec

/-- The Quint spec embedded through Veil, and the proof of its invariant that `quint verify --proofs` checks. -/
lean_lib StockProof

/-- The proof that the executable function refines the embedded transition relation. -/
@[default_target]
lean_lib StockRefine
