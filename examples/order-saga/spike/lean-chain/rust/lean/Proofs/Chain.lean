import Proofs.Stock
import StockRefine

/-! The whole chain for `reserve` and `release` in one theorem each: a change that the Rust function makes,
as Aeneas translates it, is a transition of the Quint spec `stock.qnt` in the semantics of Veil, through
`StockExec` and the proof of `../lean/StockRefine.lean`. -/

namespace Chain

open Aeneas Aeneas.Std Result

theorem rust_reserve_is_spec_transition {th : stock.Theory} (onHand reserved q r : Std.I64)
    (hinv : _root_.spec.within_stock onHand reserved q = true)
    (h : stock_chain.reserve onHand reserved q = ok (some r)) :
    ∃ l, stock.relationalTransitionSystem.tr th (stock.abs ⟨onHand.val, reserved.val⟩) l
      (stock.abs ⟨onHand.val, r.val⟩) := by
  rw [stock_chain.reserve.proof.refines onHand reserved q hinv, Result.ok.injEq] at h
  cases hq : StockExec.reserveQty onHand.val reserved.val q.val with
  | none => simp [_root_.spec.reserve, hq] at h
  | some x =>
    simp only [_root_.spec.reserve, hq, Option.bind_some, _root_.spec.toI64?] at h
    split at h
    · rename_i hb
      simp only [Option.some.injEq] at h
      subst h
      apply stock.step_veil (c := .reserve q.val)
      simp [StockExec.step, hq]
    · simp at h

theorem rust_release_is_spec_transition {th : stock.Theory} (onHand reserved q r : Std.I64)
    (hinv : _root_.spec.non_negative reserved q = true)
    (h : stock_chain.release reserved q = ok (some r)) :
    ∃ l, stock.relationalTransitionSystem.tr th (stock.abs ⟨onHand.val, reserved.val⟩) l
      (stock.abs ⟨onHand.val, r.val⟩) := by
  rw [stock_chain.release.proof.refines reserved q hinv, Result.ok.injEq] at h
  cases hq : StockExec.releaseQty reserved.val q.val with
  | none => simp [_root_.spec.release, hq] at h
  | some x =>
    simp only [_root_.spec.release, hq, Option.bind_some, _root_.spec.toI64?] at h
    split at h
    · rename_i hb
      simp only [Option.some.injEq] at h
      subst h
      apply stock.step_veil (c := .release q.val)
      simp [StockExec.step, hq]
    · simp at h

/-- info: 'Chain.rust_reserve_is_spec_transition' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms rust_reserve_is_spec_transition

end Chain
