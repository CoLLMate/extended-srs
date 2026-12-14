import Lake
open Lake DSL

/-! Step 4 of the chain on the real model: the aggregate specs of `../../impl/lean` against the executable step
of `../../lean-spec`, in one build that requires both packages. -/

require «order-saga-spec» from "../../lean-spec"
require «order-saga-aggregates» from "../../impl/lean"

package «order-saga-chain»

/-- The abstraction from the aggregate states to the saga's state, and the proof that every step of the
executable saga is a step of the aggregates. -/
@[default_target]
lean_lib OrderSagaChain
