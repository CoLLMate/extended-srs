// One SKU of stock that orders reserve and release. A toy of the order saga's
// Inventory aggregate, small enough to carry through the whole Lean chain.
module stock {
  /// The largest quantity one reservation or release takes.
  pure val MAX_QTY = 3

  var onHand: int
  var reserved: int

  action init = {
    nondet n = 0.to(5).oneOf()
    all {
      onHand' = n,
      reserved' = 0,
    }
  }

  action reserve(q: int): bool = all {
    q > 0,
    q <= MAX_QTY,
    reserved + q <= onHand,
    reserved' = reserved + q,
    onHand' = onHand,
  }

  action release(q: int): bool = all {
    q > 0,
    q <= reserved,
    reserved' = reserved - q,
    onHand' = onHand,
  }

  action step = {
    nondet q = 1.to(MAX_QTY).oneOf()
    any {
      reserve(q),
      release(q),
    }
  }

  /// INV-STOCK-1: reservations never exceed the stock on hand, and never go negative.
  val reservedWithinStock = 0 <= reserved and reserved <= onHand
}
