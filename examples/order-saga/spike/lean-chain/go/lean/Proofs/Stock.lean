import LeanGoModel.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b

/-! The Go functions of `stock/stock.go` refine the executable Lean function `StockExec`. Go's int64 wraps,
so each proof shows that no operation overflows under the precondition, the invariant `reservedWithinStock`. -/

open LeanGoEmbed.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b

namespace LeanGoModel.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b

theorem bmod64 {x : Int} (h1 : -2^63 ≤ x) (h2 : x < 2^63) : x.bmod (2^64) = x := Int.bmod_eq_of_le h1 h2

theorem Reserve.proof.refines : Reserve.obligation.refines := by
  intro onHand reserved q h
  simp only [withinStock, decide_eq_true_eq] at h
  have a1 := Int64.le_toInt onHand; have a2 := Int64.toInt_lt onHand
  have b1 := Int64.le_toInt reserved; have b2 := Int64.toInt_lt reserved
  have c1 := Int64.le_toInt q; have c2 := Int64.toInt_lt q
  have hsub : (onHand - reserved).toInt = onHand.toInt - reserved.toInt := by
    rw [Int64.toInt_sub]; exact bmod64 (by omega) (by omega)
  have h3 : (3 : Int64).toInt = 3 := by decide
  have h0 : (0 : Int64).toInt = 0 := by decide
  have hm : StockExec.maxQty = 3 := rfl
  have hsz : Int64.size = 2^64 := rfl
  apply Int64.toInt_inj.mp
  simp only [Reserve, reserveSpec, StockExec.reserveQty, Id.run]
  split <;> rename_i hc <;> split <;> rename_i hd <;>
    simp only [Bool.or_eq_true, decide_eq_true_eq, Int64.le_iff_toInt_le, GT.gt, Int64.lt_iff_toInt_lt, hsub, h3, h0,
      hm, Option.getD_some, Option.getD_none, Int64.toInt_ofInt, Int64.toInt_add, hsz, pure] at hc hd ⊢
  all_goals
    (try rw [bmod64 (x := reserved.toInt) (by omega) (by omega)])
    (try rw [bmod64 (x := reserved.toInt + q.toInt) (by omega) (by omega)])
    (try omega)

theorem Release.proof.refines : Release.obligation.refines := by
  intro reserved q h
  simp only [nonNegative, decide_eq_true_eq] at h
  have b1 := Int64.le_toInt reserved; have b2 := Int64.toInt_lt reserved
  have c1 := Int64.le_toInt q; have c2 := Int64.toInt_lt q
  have h3 : (3 : Int64).toInt = 3 := by decide
  have h0 : (0 : Int64).toInt = 0 := by decide
  have hm : StockExec.maxQty = 3 := rfl
  have hsz : Int64.size = 2^64 := rfl
  apply Int64.toInt_inj.mp
  simp only [Release, releaseSpec, StockExec.releaseQty, Id.run]
  split <;> rename_i hc <;> split <;> rename_i hd <;>
    simp only [Bool.or_eq_true, decide_eq_true_eq, Int64.le_iff_toInt_le, GT.gt, Int64.lt_iff_toInt_lt, h3, h0,
      hm, Option.getD_some, Option.getD_none, Int64.toInt_ofInt, Int64.toInt_sub, hsz, pure] at hc hd ⊢
  all_goals
    (try rw [bmod64 (x := reserved.toInt) (by omega) (by omega)])
    (try rw [bmod64 (x := reserved.toInt - q.toInt) (by omega) (by omega)])
    (try omega)

end LeanGoModel.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b
