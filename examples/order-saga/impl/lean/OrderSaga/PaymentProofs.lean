import OrderSaga.Payment

/-! Every behaviour of the Payment aggregate keeps INV-PAY-001 to INV-PAY-003, and
`requestAuthorization` establishes them. -/

namespace OrderSaga.Payment

variable {Id : Type}

theorem Inv_iff (p : Payment Id) :
    Inv p = true ↔ 1 ≤ p.amount ∧ p.captureCount ≤ 1 ∧ (p.status = .captured ↔ p.captureCount = 1) := by
  simp [Inv, inv_pay_001, inv_pay_002, inv_pay_003, and_assoc]

theorem requestAuthorization_inv {i o : Id} {a : Int} {p : Payment Id} {e : PaymentEvent Id}
    (h : requestAuthorization i o a = some (p, e)) : Inv p = true := by
  unfold requestAuthorization at h
  split at h
  · cases h; simp_all [Inv_iff]
  · cases h

theorem settle_inv (p : Payment Id) (r : AuthorizationResult) (hs : p.status ≠ .captured)
    (h : Inv p = true) : Inv (settle p r).1 = true := by
  rw [Inv_iff] at h ⊢
  cases r <;> simp [settle] <;> simp_all <;> omega

theorem recordAuthorizationResult_inv (p : Payment Id) (r : AuthorizationResult) (h : Inv p = true) :
    Inv (recordAuthorizationResult p r).1 = true := by
  unfold recordAuthorizationResult
  split
  · exact settle_inv p r (by simp_all) h
  · exact settle_inv p r (by simp_all) h
  · exact h

theorem recordTimeout_inv (p : Payment Id) (h : Inv p = true) : Inv (recordTimeout p).1 = true := by
  unfold recordTimeout
  split
  · rw [Inv_iff] at h ⊢; simp_all
  · exact h

theorem recordQueryResult_inv (p : Payment Id) (r : QueryResult) (h : Inv p = true) :
    Inv (recordQueryResult p r).1 = true := by
  unfold recordQueryResult
  split <;> first | exact h | exact settle_inv p _ (by simp_all) h

theorem capture_inv (p : Payment Id) (h : Inv p = true) : Inv (capture p).1 = true := by
  unfold capture
  split
  · rw [Inv_iff] at h ⊢; simp_all; omega
  · exact h
  · exact h

theorem void_inv (p : Payment Id) (h : Inv p = true) : Inv (void p).1 = true := by
  unfold void
  split
  · rw [Inv_iff] at h ⊢; simp_all
  · exact h
  · exact h

/-! The behaviours keep the amount, which the fixed-width hosts rely on. -/

theorem recordAuthorizationResult_frame (p : Payment Id) (r : AuthorizationResult) :
    (recordAuthorizationResult p r).1.amount = p.amount := by
  unfold recordAuthorizationResult settle; split <;> (try cases r) <;> rfl

theorem recordTimeout_frame (p : Payment Id) : (recordTimeout p).1.amount = p.amount := by
  unfold recordTimeout; split <;> rfl

theorem recordQueryResult_frame (p : Payment Id) (r : QueryResult) :
    (recordQueryResult p r).1.amount = p.amount := by
  unfold recordQueryResult settle; split <;> rfl

theorem capture_frame (p : Payment Id) : (capture p).1.amount = p.amount := by
  unfold capture; split <;> rfl

theorem void_frame (p : Payment Id) : (void p).1.amount = p.amount := by
  unfold void; split <;> rfl

/-! Each invariant on its own, the form the `ensures` of the host languages take. -/

theorem inv_pay_001_of_Inv {p : Payment Id} (h : Inv p = true) : inv_pay_001 p = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.1.1

theorem inv_pay_002_of_Inv {p : Payment Id} (h : Inv p = true) : inv_pay_002 p = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.1.2

theorem inv_pay_003_of_Inv {p : Payment Id} (h : Inv p = true) : inv_pay_003 p = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.2

end OrderSaga.Payment
