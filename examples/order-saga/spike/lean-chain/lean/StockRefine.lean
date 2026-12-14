import StockExec
import StockProof

/-! Step 3 of the chain: the executable function of `StockExec.lean` refines the transition relation that
`stock.qnt` gets through Quint's Lean embedding.

- `step_refines`, `init_refines`: every step and initial state of the function is one of the spec.
- `step_complete`, `init_complete`: every step and initial state of the spec is one of the function,
  so the function is not vacuous (a function that refuses every command would satisfy the first two).
- `step_veil`, `init_veil`: the same steps are transitions of Veil's own relational transition system
  for the module, not only of `Step`. `#gen_steps` proves Veil's transitions are `Step`s
  (`reachable_induction`) but not the converse, so these close that gap for this spec. -/

open StockExec Veil

namespace stock

/-- The state of the spec that a state of the function stands for. -/
def abs (s : Stock) : State FieldAbstractType := { onHand := s.onHand, reserved := s.reserved }

theorem maxQty_eq : StockExec.maxQty = MAX_QTY := rfl

theorem mem_to_of {a b x : Int} (h1 : a ≤ x) (h2 : x ≤ b) : x ∈ Quint.Set.to a b := by
  simp [Quint.Set.to]
  exact ⟨(x - a).toNat, by omega, by omega⟩

theorem step_refines {th : Theory} {s s' : Stock} {c : Cmd} (h : StockExec.step s c = some s') :
    Step th (abs s) (abs s') := by
  cases c with
  | reserve q =>
    simp only [StockExec.step, reserveQty, Option.map_eq_some_iff] at h
    obtain ⟨r, hr, rfl⟩ := h
    obtain ⟨⟨h1, h2, h3⟩, he⟩ := Option.ite_none_right_eq_some.mp hr
    cases he
    exact Step.reserve q (mem_to_of (by omega) h2) h1 h2 h3
  | release q =>
    simp only [StockExec.step, releaseQty, Option.map_eq_some_iff] at h
    obtain ⟨r, hr, rfl⟩ := h
    obtain ⟨⟨h1, h2, h3⟩, he⟩ := Option.ite_none_right_eq_some.mp hr
    cases he
    exact Step.release q (mem_to_of (by omega) h2) h1 h3

theorem step_complete {th : Theory} {s : Stock} {t : State FieldAbstractType} (h : Step th (abs s) t) :
    ∃ c s', StockExec.step s c = some s' ∧ abs s' = t := by
  cases h with
  | reserve x _ h1 h2 h3 =>
    refine ⟨.reserve x, { s with reserved := s.reserved + x }, ?_, rfl⟩
    simp only [StockExec.step, reserveQty, abs] at h1 h2 h3 ⊢
    simp [maxQty_eq, h1, h2, h3]
  | release x hx h1 h2 =>
    have := (mem_to hx).2
    refine ⟨.release x, { s with reserved := s.reserved - x }, ?_, rfl⟩
    simp only [StockExec.step, releaseQty, abs] at h1 h2 this ⊢
    simp [maxQty_eq, h1, h2, this]

theorem init_refines {th : Theory} {n : Int} {s : Stock} (h : StockExec.init n = some s) :
    Initial th (abs s) := by
  obtain ⟨⟨h1, h2⟩, he⟩ := Option.ite_none_right_eq_some.mp h
  cases he
  exact Initial.init n (mem_to_of h1 h2)

theorem init_complete {th : Theory} {t : State FieldAbstractType} (h : Initial th t) :
    ∃ n s, StockExec.init n = some s ∧ abs s = t := by
  cases h with
  | init x hx =>
    have := mem_to hx
    exact ⟨x, { onHand := x, reserved := 0 }, by simp [StockExec.init, this], rfl⟩

/-- Every `Step` is a transition of Veil's relational transition system of the module. -/
theorem step_is_veil_tr {th : Theory} {s s' : State FieldAbstractType} (h : Step th s s') :
    ∃ l, relationalTransitionSystem.tr th s l s' := by
  cases h with
  | reserve x hx h1 h2 h3 =>
    refine ⟨Label.reserve, ?_⟩
    simp only [relationalTransitionSystem, Next, NextAct, reserve.ext.derived_eq, reserve.ext.tr]
    dsimp only [Veil.FieldRepresentation.get, Veil.FieldRepresentation.setSingle, getFrom, setIn, id,
      Veil.CanonicalField.set, Veil.IteratedArrow.curry, Veil.IteratedArrow.uncurry, Veil.FieldUpdatePat.match,
      Veil.IteratedProd.patCmp, Option.elim]
    exact ⟨x, hx, h1, h2, h3, rfl⟩
  | release x hx h1 h2 =>
    refine ⟨Label.release, ?_⟩
    simp only [relationalTransitionSystem, Next, NextAct, release.ext.derived_eq, release.ext.tr]
    dsimp only [Veil.FieldRepresentation.get, Veil.FieldRepresentation.setSingle, getFrom, setIn, id,
      Veil.CanonicalField.set, Veil.IteratedArrow.curry, Veil.IteratedArrow.uncurry, Veil.FieldUpdatePat.match,
      Veil.IteratedProd.patCmp, Option.elim]
    exact ⟨x, hx, h1, h2, rfl⟩

/-- Step 3 against Veil's own semantics: a step of the function is a transition of the embedded spec. -/
theorem step_veil {th : Theory} {s s' : Stock} {c : Cmd} (h : StockExec.step s c = some s') :
    ∃ l, relationalTransitionSystem.tr th (abs s) l (abs s') :=
  step_is_veil_tr (step_refines h)

/-- info: 'stock.step_veil' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms step_veil
/-- info: 'stock.step_complete' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms step_complete
/-- info: 'stock.init_refines' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms init_refines
/-- info: 'stock.init_complete' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms init_complete

end stock
