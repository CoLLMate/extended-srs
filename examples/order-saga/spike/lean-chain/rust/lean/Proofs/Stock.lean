import LeanRustGen.Obligation.stock_chain

/-! The Rust functions of `src/lib.rs`, as Charon and Aeneas translate them, refine the executable Lean
function `StockExec`. Aeneas's `i64` arithmetic fails on overflow, so each proof also shows that no
operation overflows under the precondition, the invariant `reservedWithinStock`. -/

open Aeneas Aeneas.Std Result

namespace stock_chain

theorem sub_ok (x y : Std.I64) (h : IScalar.inBounds .I64 (x.val - y.val)) :
    ∃ z : Std.I64, x - y = ok z ∧ z.val = x.val - y.val := by
  have hs := IScalar.sub_equiv x y
  split at hs
  · rename_i z hz; exact ⟨z, Result.match.isOk.mp hz, hs.2.1⟩
  all_goals simp_all

theorem add_ok (x y : Std.I64) (h : IScalar.inBounds .I64 (x.val + y.val)) :
    ∃ z : Std.I64, x + y = ok z ∧ z.val = x.val + y.val := by
  have hs := IScalar.add_equiv x y
  split at hs
  · rename_i z hz; exact ⟨z, Result.match.isOk.mp hz, hs.2.1⟩
  all_goals simp_all

theorem reserve.proof.refines : reserve.obligation.refines := by
  intro onHand reserved q h
  simp only [_root_.spec.within_stock, decide_eq_true_eq] at h
  unfold stock_chain.reserve _root_.spec.reserve
  simp only [StockExec.reserveQty, IScalar.le_equiv, IScalar.lt_equiv, GT.gt]
  have ho := onHand.hBounds; have hr := reserved.hBounds; have hq := q.hBounds
  have hn : IScalarTy.I64.numBits = 64 := rfl
  simp only [hn] at ho hr hq
  have hm : StockExec.maxQty = 3 := rfl
  have h0 : (0#i64 : Std.I64).val = 0 := by simp
  have h3 : (3#i64 : Std.I64).val = 3 := by simp
  rw [h0, h3]
  by_cases c1 : q.val ≤ 0
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ reserved.val + q.val ≤ onHand.val) := by omega
    simp only [c1, hc, ite_true, ite_false]; rfl
  by_cases c2 : 3 < q.val
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ reserved.val + q.val ≤ onHand.val) := by omega
    simp only [c1, c2, hc, ite_true, ite_false]; rfl
  obtain ⟨d, hd, hdv⟩ := sub_ok onHand reserved (by simp [IScalar.inBounds]; omega)
  simp only [c1, c2, ite_false, hd, bind_ok, hdv]
  by_cases c3 : onHand.val - reserved.val < q.val
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ reserved.val + q.val ≤ onHand.val) := by omega
    simp only [c3, hc, ite_true, ite_false]; rfl
  obtain ⟨s, hs, hsv⟩ := add_ok reserved q (by simp [IScalar.inBounds]; omega)
  have hc : 0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ reserved.val + q.val ≤ onHand.val := by omega
  have hb : IScalar.cMin .I64 ≤ reserved.val + q.val ∧ reserved.val + q.val ≤ IScalar.cMax .I64 := by
    simp only [IScalar.cMin, IScalar.cMax, IScalar.rMin, IScalar.rMax, I64.rMin, I64.rMax]; omega
  simp only [c3, hc, ite_false, hs, bind_ok, and_self, ite_true, Option.bind_some, _root_.spec.toI64?,
    hb, _root_.dite_true, Result.ok.injEq, Option.some.injEq]
  rw [I64.eq_equiv_bv_eq, I64.ofInt_bv, ← IScalar.BitVec_ofInt_val s, hsv]

theorem release.proof.refines : release.obligation.refines := by
  intro reserved q h
  simp only [_root_.spec.non_negative, decide_eq_true_eq] at h
  unfold stock_chain.release _root_.spec.release
  simp only [StockExec.releaseQty, IScalar.le_equiv, IScalar.lt_equiv, GT.gt]
  have hr := reserved.hBounds; have hq := q.hBounds
  have hn : IScalarTy.I64.numBits = 64 := rfl
  simp only [hn] at hr hq
  have hm : StockExec.maxQty = 3 := rfl
  have h0 : (0#i64 : Std.I64).val = 0 := by simp
  have h3 : (3#i64 : Std.I64).val = 3 := by simp
  rw [h0, h3]
  by_cases c1 : q.val ≤ 0
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ q.val ≤ reserved.val) := by omega
    simp only [c1, hc, ite_true, ite_false]; rfl
  by_cases c2 : 3 < q.val
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ q.val ≤ reserved.val) := by omega
    simp only [c1, c2, hc, ite_true, ite_false]; rfl
  by_cases c3 : reserved.val < q.val
  · have hc : ¬(0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ q.val ≤ reserved.val) := by omega
    simp only [c1, c2, c3, hc, ite_true, ite_false]; rfl
  obtain ⟨d, hd, hdv⟩ := sub_ok reserved q (by simp [IScalar.inBounds]; omega)
  have hc : 0 < q.val ∧ q.val ≤ StockExec.maxQty ∧ q.val ≤ reserved.val := by omega
  have hb : IScalar.cMin .I64 ≤ reserved.val - q.val ∧ reserved.val - q.val ≤ IScalar.cMax .I64 := by
    simp only [IScalar.cMin, IScalar.cMax, IScalar.rMin, IScalar.rMax, I64.rMin, I64.rMax]; omega
  simp only [c1, c2, c3, hc, ite_false, hd, bind_ok, and_self, ite_true, Option.bind_some, _root_.spec.toI64?,
    hb, _root_.dite_true, Result.ok.injEq, Option.some.injEq]
  rw [I64.eq_equiv_bv_eq, I64.ofInt_bv, ← IScalar.BitVec_ofInt_val d, hdv]

/-- info: 'stock_chain.reserve.proof.refines' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms reserve.proof.refines

end stock_chain
