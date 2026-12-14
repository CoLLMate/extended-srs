import Proofs.Stock
import StockRefine

/-! The whole chain for `Reserve` in one theorem: when the Go function changes the reservation, the change is
a transition of the Quint spec `stock.qnt` in the semantics of Veil, through `StockExec` and the proof of
`../lean/StockRefine.lean`. -/

namespace Chain

open LeanGoEmbed.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b LeanGoModel.B6578616d706c652e636f6d2f73746f636b636861696e2f73746f636b

theorem go_reserve_is_spec_transition {th : stock.Theory} (onHand reserved q : Int64)
    (hinv : withinStock onHand reserved q = true) (hchg : Reserve onHand reserved q ≠ reserved) :
    ∃ r l, StockExec.reserveQty onHand.toInt reserved.toInt q.toInt = some r ∧
      stock.relationalTransitionSystem.tr th (stock.abs ⟨onHand.toInt, reserved.toInt⟩) l
        (stock.abs ⟨onHand.toInt, r⟩) := by
  rw [Reserve.proof.refines onHand reserved q hinv] at hchg
  cases hq : StockExec.reserveQty onHand.toInt reserved.toInt q.toInt with
  | none => simp [reserveSpec, hq, Int64.ofInt_toInt] at hchg
  | some r =>
    refine ⟨r, ?_⟩
    have hs : StockExec.step ⟨onHand.toInt, reserved.toInt⟩ (.reserve q.toInt) = some ⟨onHand.toInt, r⟩ := by
      simp [StockExec.step, hq]
    obtain ⟨l, hl⟩ := stock.step_veil (th := th) hs
    exact ⟨l, rfl, hl⟩

/-- info: 'Chain.go_reserve_is_spec_transition' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms go_reserve_is_spec_transition

end Chain
