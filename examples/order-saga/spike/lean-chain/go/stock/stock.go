// Package stock reserves and releases one SKU of stock, verified against the executable Lean
// function StockExec of ../../lean through leanfran.
package stock

import "github.com/conao3/leanfran-go"

// The specs wrap StockExec by name. Go models are fixed-width, so a spec takes Int64, converts to
// the Int of StockExec, and gives the reserved quantity after the command: unchanged when refused.
var _ = leanfran.Lean(`
def reserveSpec (onHand reserved q : Int64) : Int64 :=
  Int64.ofInt ((StockExec.reserveQty onHand.toInt reserved.toInt q.toInt).getD reserved.toInt)

def releaseSpec (reserved q : Int64) : Int64 :=
  Int64.ofInt ((StockExec.releaseQty reserved.toInt q.toInt).getD reserved.toInt)

/-- reservedWithinStock of stock.qnt, the invariant the caller keeps. -/
def withinStock (onHand reserved _q : Int64) : Bool := decide (0 ≤ reserved.toInt ∧ reserved.toInt ≤ onHand.toInt)

def nonNegative (reserved _q : Int64) : Bool := decide (0 ≤ reserved.toInt)
`, leanfran.Imports("StockExec"))

// Reserve gives the reserved quantity after reserving q, or reserved itself when the stock refuses.
//
//leanfran:model refines=reserveSpec requires=withinStock
func Reserve(onHand, reserved, q int64) int64 {
	if q <= 0 || q > 3 || q > onHand-reserved {
		return reserved
	}
	return reserved + q
}

// Release gives the reserved quantity after releasing q, or reserved itself when the stock refuses.
//
//leanfran:model refines=releaseSpec requires=nonNegative
func Release(reserved, q int64) int64 {
	if q <= 0 || q > 3 || q > reserved {
		return reserved
	}
	return reserved - q
}
