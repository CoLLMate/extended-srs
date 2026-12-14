/-! The executable transition function of one SKU of stock.

It imports Lean core only. leanfran compiles it into each host language and binds host functions to
it with `refines`, and `StockRefine.lean` proves that it refines the transition relation that
`stock.qnt` gets through Quint's Lean embedding. -/

namespace StockExec

/-- The largest quantity one reservation or release takes, `MAX_QTY` of `stock.qnt`. -/
def maxQty : Int := 3

structure Stock where
  onHand : Int
  reserved : Int
  deriving Repr, DecidableEq

/-- The reserved quantity after reserving `q`, or `none` when the reservation is refused. -/
def reserveQty (onHand reserved q : Int) : Option Int :=
  if 0 < q ∧ q ≤ maxQty ∧ reserved + q ≤ onHand then some (reserved + q) else none

/-- The reserved quantity after releasing `q`, or `none` when the release is refused. -/
def releaseQty (reserved q : Int) : Option Int :=
  if 0 < q ∧ q ≤ maxQty ∧ q ≤ reserved then some (reserved - q) else none

inductive Cmd where
  | reserve (q : Int)
  | release (q : Int)

/-- The state after the command, or `none` when the command is refused. -/
def step (s : Stock) : Cmd → Option Stock
  | .reserve q => (reserveQty s.onHand s.reserved q).map fun r => { s with reserved := r }
  | .release q => (releaseQty s.reserved q).map fun r => { s with reserved := r }

/-- The initial state with `n` on hand, for the `n` that `init` of `stock.qnt` chooses from. -/
def init (n : Int) : Option Stock :=
  if 0 ≤ n ∧ n ≤ 5 then some { onHand := n, reserved := 0 } else none

end StockExec
