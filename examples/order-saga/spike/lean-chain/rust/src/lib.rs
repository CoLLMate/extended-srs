//! One SKU of stock, verified against the executable Lean function `StockExec` of `../lean`
//! through leanfran, which translates the Rust functions with Charon and Aeneas.

leanfran::lean! {
    #[lean(imports = ["Aeneas", "StockExec"])]
    pub mod spec;
    r#"
    open Aeneas Aeneas.Std

    /-- An `Int` as Aeneas's `i64`, or `none` when it does not fit. -/
    def toI64? (r : Int) : Option Std.I64 :=
      if h : IScalar.cMin .I64 ≤ r ∧ r ≤ IScalar.cMax .I64 then some (Std.I64.ofInt r h) else none

    /-- `StockExec.reserveQty` over Aeneas's `i64`. -/
    def reserve (onHand reserved q : Std.I64) : Option Std.I64 :=
      (StockExec.reserveQty onHand.val reserved.val q.val).bind toI64?

    /-- `StockExec.releaseQty` over Aeneas's `i64`. -/
    def release (reserved q : Std.I64) : Option Std.I64 :=
      (StockExec.releaseQty reserved.val q.val).bind toI64?

    /-- `reservedWithinStock` of `stock.qnt`, the invariant the caller keeps. -/
    def within_stock (onHand reserved _q : Std.I64) : Bool := decide (0 ≤ reserved.val ∧ reserved.val ≤ onHand.val)

    def non_negative (reserved _q : Std.I64) : Bool := decide (0 ≤ reserved.val)
    "#
}

/// The reserved quantity after reserving `q`, or `None` when the stock refuses.
#[leanfran::model(refines = spec::reserve, requires = spec::within_stock)]
pub fn reserve(on_hand: i64, reserved: i64, q: i64) -> Option<i64> {
    if q <= 0 || q > 3 || q > on_hand - reserved {
        return None;
    }
    Some(reserved + q)
}

/// The reserved quantity after releasing `q`, or `None` when the stock refuses.
#[leanfran::model(refines = spec::release, requires = spec::non_negative)]
pub fn release(reserved: i64, q: i64) -> Option<i64> {
    if q <= 0 || q > 3 || q > reserved {
        return None;
    }
    Some(reserved - q)
}
