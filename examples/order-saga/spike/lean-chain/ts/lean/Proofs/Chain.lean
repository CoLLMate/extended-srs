import Proofs.Stock
import StockRefine

/-! The whole chain for `reserve` in one theorem: a reservation that the TypeScript function accepts is a
transition of the Quint spec `stock.qnt`, in the semantics of Veil, through `StockExec` and the proof of
`../lean/StockRefine.lean`. -/

namespace Chain

open StockExec

theorem ts_reserve_is_spec_transition {th : stock.Theory} (s : Stock) (q r : Int)
    (h : LeanTsModel.stock.reserve s.onHand s.reserved q = some r) :
    ∃ l, stock.relationalTransitionSystem.tr th (stock.abs s) l (stock.abs { s with reserved := r }) := by
  rw [LeanTsModel.stock.reserve.proof.refines] at h
  apply stock.step_veil (c := .reserve q)
  simp [StockExec.step, LeanTsEmbed.stock.spec.reserveSpec] at h ⊢
  exact h

theorem ts_release_is_spec_transition {th : stock.Theory} (s : Stock) (q r : Int)
    (h : LeanTsModel.stock.release s.reserved q = some r) :
    ∃ l, stock.relationalTransitionSystem.tr th (stock.abs s) l (stock.abs { s with reserved := r }) := by
  rw [LeanTsModel.stock.release.proof.refines] at h
  apply stock.step_veil (c := .release q)
  simp [StockExec.step, LeanTsEmbed.stock.spec.releaseSpec] at h ⊢
  exact h

/-- info: 'Chain.ts_reserve_is_spec_transition' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms ts_reserve_is_spec_transition

end Chain
