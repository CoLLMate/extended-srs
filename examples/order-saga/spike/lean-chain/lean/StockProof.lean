import Quint

/-! `reservedWithinStock` of `stock.qnt`, proved over the steps that `#gen_steps` states.
`quint verify --backend veil --proofs StockProof.lean --invariants reservedWithinStock` checks it. -/

quint_module "stock.qnt" (main := stock) (invariants := [reservedWithinStock])

#gen_steps

theorem mem_to {a b x : Int} (h : x ∈ Quint.Set.to a b) : a ≤ x ∧ x ≤ b := by
  simp [Quint.Set.to] at h
  obtain ⟨k, hk, he⟩ := h
  omega

theorem reservedWithinStock_holds : holds% reservedWithinStock := by
  intro th st hr
  refine reachable_induction (P := fun _ s => 0 ≤ s.reserved ∧ s.reserved ≤ s.onHand) ?_ ?_ th st hr
  · intro _ _ _ h
    cases h with
    | init x hx => have := mem_to hx; grind
  · intro _ _ _ _ ⟨h1, h2⟩ h
    cases h <;> grind

end stock
