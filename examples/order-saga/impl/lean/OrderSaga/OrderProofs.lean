import OrderSaga.Order

/-! Every behaviour of the Order aggregate keeps INV-ORD-001 to INV-ORD-009 (with the strengthening
`aux_ord_compensating_declined`), and `place` establishes them. -/

namespace OrderSaga.Order

variable {Id : Type}

/-- The unfolding the proofs work with. -/
macro "inv_simp" : tactic =>
  `(tactic| simp only [Inv, Invariants, inv_ord_001, inv_ord_002, inv_ord_003, inv_ord_004, inv_ord_005,
      inv_ord_006, inv_ord_007, inv_ord_008, inv_ord_009, aux_ord_compensating_declined,
      Bool.and_eq_true, decide_eq_true_eq] at *)

theorem place_inv {i c s : Id} {q a : Int} {o : Order Id} {e : OrderEvent Id}
    (h : place i c s q a = some (o, e)) : Inv o = true := by
  unfold place at h
  split at h
  · cases h; inv_simp; simp_all
  · cases h

theorem requestCancel_inv (o : Order Id) (h : Inv o = true) : Inv (requestCancel o).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold requestCancel
  cases st <;> cases cr <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem recordReservationResult_inv (o : Order Id) (r : ReservationResult) (h : Inv o = true) :
    Inv (recordReservationResult o r).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold recordReservationResult
  cases st <;> cases r <;> cases cr <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem recordAuthorizationResult_inv (o : Order Id) (r : AuthorizationOutcome) (h : Inv o = true) :
    Inv (recordAuthorizationResult o r).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold recordAuthorizationResult
  cases st <;> cases r <;> cases cr <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem confirm_inv (o : Order Id) (h : Inv o = true) : Inv (confirm o).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold confirm
  cases st <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem recordCaptured_inv (o : Order Id) (h : Inv o = true) : Inv (recordCaptured o).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold recordCaptured
  cases az <;> cases st <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem recordVoided_inv (o : Order Id) (h : Inv o = true) : Inv (recordVoided o).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold recordVoided
  cases az <;> cases st <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

theorem recordReleased_inv (o : Order Id) (h : Inv o = true) : Inv (recordReleased o).1 = true := by
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  unfold recordReleased
  cases rs <;> cases st <;> cases cr <;> inv_simp <;> simp_all
  all_goals ((try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp_all)

/-! The behaviours keep the quantity and the amount, which the fixed-width hosts rely on. -/

theorem requestCancel_frame (o : Order Id) :
    (requestCancel o).1.quantity = o.quantity ∧ (requestCancel o).1.amount = o.amount := by
  unfold requestCancel; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem recordReservationResult_frame (o : Order Id) (r : ReservationResult) :
    (recordReservationResult o r).1.quantity = o.quantity ∧ (recordReservationResult o r).1.amount = o.amount := by
  unfold recordReservationResult; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem recordAuthorizationResult_frame (o : Order Id) (r : AuthorizationOutcome) :
    (recordAuthorizationResult o r).1.quantity = o.quantity ∧ (recordAuthorizationResult o r).1.amount = o.amount := by
  unfold recordAuthorizationResult; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem confirm_frame (o : Order Id) :
    (confirm o).1.quantity = o.quantity ∧ (confirm o).1.amount = o.amount := by
  unfold confirm; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem recordCaptured_frame (o : Order Id) :
    (recordCaptured o).1.quantity = o.quantity ∧ (recordCaptured o).1.amount = o.amount := by
  unfold recordCaptured; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem recordVoided_frame (o : Order Id) :
    (recordVoided o).1.quantity = o.quantity ∧ (recordVoided o).1.amount = o.amount := by
  unfold recordVoided; repeat' split
  all_goals exact ⟨rfl, rfl⟩

theorem recordReleased_frame (o : Order Id) :
    (recordReleased o).1.quantity = o.quantity ∧ (recordReleased o).1.amount = o.amount := by
  unfold recordReleased; repeat' split
  all_goals exact ⟨rfl, rfl⟩

/-! Each invariant on its own, the form the `ensures` of the host languages take. -/

theorem inv_ord_001_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_001 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.1.1.1.1.1

theorem inv_ord_002_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_002 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.1.1.1.1.2

theorem inv_ord_003_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_003 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.1.1.1.2

theorem inv_ord_004_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_004 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.1.1.2

theorem inv_ord_005_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_005 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.1.2

theorem inv_ord_006_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_006 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.1.2

theorem inv_ord_007_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_007 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.1.2

theorem inv_ord_008_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_008 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.1.2

theorem inv_ord_009_of_Inv {o : Order Id} (h : Inv o = true) : inv_ord_009 o = true := by
  simp only [Inv, Invariants, Bool.and_eq_true] at h; exact h.1.2

/-- The strengthening is needed: INV-ORD-001 to INV-ORD-009 alone are not kept by `recordReleased`.
The witness is a COMPENSATING order with OUT_OF_STOCK whose stock is being released; it meets the nine
invariants and becomes a FAILED order that breaks INV-ORD-008. -/
theorem invariants_alone_not_inductive :
    ∃ o : Order Unit, Invariants o = true ∧ inv_ord_008 (recordReleased o).1 = false :=
  ⟨{ orderId := (), customerId := (), sku := (), quantity := 1, amount := 1, status := .compensating,
     cancelRequested := false, reservationStep := .releaseRequested,
     authorizationStep := .notRequested, failureReason := .outOfStock }, by decide, by decide⟩

end OrderSaga.Order
