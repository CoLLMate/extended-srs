import LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f7061796d656e74
import OrderSaga.PaymentProofs

/-! The Go functions of `payment/payment.go` refine `OrderSaga.Payment` and keep INV-PAY-001 to
INV-PAY-003. Go's `int64` and `uint64` wrap; the conversions of the block wrap the same way, so each
`refines` holds for every input, and each `ensures` uses that the amount stays the one of the input and
the capture count stays at most 1. -/

set_option linter.unusedSimpArgs false

open OrderSaga.Payment LeanGoEmbed.B6578616d706c652e636f6d2f6f72646572736167612f7061796d656e74

namespace LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f7061796d656e74

theorem ofGo_toGo (q : Payment String) (ha1 : -2^63 ≤ q.amount) (ha2 : q.amount < 2^63)
    (hc : q.captureCount < 2^64) : ofGo (toGo q) = q := by
  rcases q with ⟨i, o, a, s, c⟩
  simp only [ofGo, toGo, Int64.toInt_ofInt_of_le ha1 ha2, UInt64.toNat_ofNat_of_lt' hc]

theorem amount_range (p : PaymentGo) : -2^63 ≤ (ofGo p).amount ∧ (ofGo p).amount < 2^63 :=
  ⟨Int64.le_toInt p.amount.value, Int64.toInt_lt p.amount.value⟩

/-- The next state of a behaviour converts back: its amount is the input's and INV-PAY-002 bounds
its capture count. -/
theorem ofGo_lift (f : Payment String → Payment String × Option (PaymentEvent String)) (p : PaymentGo)
    (hf : (f (ofGo p)).1.amount = (ofGo p).amount) (hi : Inv (f (ofGo p)).1 = true) :
    ofGo (lift f p).1 = (f (ofGo p)).1 := by
  have h2 := inv_pay_002_of_Inv hi
  simp only [inv_pay_002, decide_eq_true_eq] at h2
  apply ofGo_toGo
  · rw [hf]; exact (amount_range p).1
  · rw [hf]; exact (amount_range p).2
  · omega

macro "go_refines" p:ident : tactic =>
  `(tactic| (
    rcases $p:ident with ⟨i, o, a, s, c⟩
    cases s <;> (try cases ‹AuthorizationResult›) <;> (try cases ‹QueryResult›) <;>
      simp [Capture, Void, RecordTimeout, RecordAuthorizationResult, RecordQueryResult,
        captureSpec, voidSpec, recordTimeoutSpec, recordAuthorizationResultSpec, recordQueryResultSpec,
        lift, ofGo, toGo, eventToGo, OrderSaga.Payment.capture, OrderSaga.Payment.void,
        OrderSaga.Payment.recordTimeout, OrderSaga.Payment.recordAuthorizationResult,
        OrderSaga.Payment.recordQueryResult, settle, Id.run] <;> rfl))

theorem NewOrderId.proof.refines : NewOrderId.obligation.refines := by
  intro s
  simp only [NewOrderId, newOrderIdSpec, OrderSaga.OrderId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewOrderId.proof.valid : NewOrderId.obligation.valid := by
  intro s
  rw [NewOrderId.proof.refines]
  simp only [newOrderIdValid, newOrderIdSpec]
  cases h : OrderSaga.OrderId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.OrderId.mk?_isValid h]

theorem NewPaymentId.proof.refines : NewPaymentId.obligation.refines := by
  intro s
  simp only [NewPaymentId, newPaymentIdSpec, OrderSaga.PaymentId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewPaymentId.proof.valid : NewPaymentId.obligation.valid := by
  intro s
  rw [NewPaymentId.proof.refines]
  simp only [newPaymentIdValid, newPaymentIdSpec]
  cases h : OrderSaga.PaymentId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.PaymentId.mk?_isValid h]

theorem NewMoney.proof.refines : NewMoney.obligation.refines := by
  intro n
  simp only [NewMoney, newMoneySpec, OrderSaga.Money.mk?, Id.run]
  by_cases h : n < 0
  · have : n.toInt < 0 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this]; rfl
  · have : ¬ n.toInt < 0 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this, Int64.ofInt_toInt]; rfl

theorem NewMoney.proof.valid : NewMoney.obligation.valid := by
  intro n
  rw [NewMoney.proof.refines]
  simp only [newMoneyValid, newMoneySpec]
  cases h : OrderSaga.Money.mk? n.toInt with
  | none => rfl
  | some m =>
    have hv := OrderSaga.Money.mk?_valid h
    have hm : m.value = n.toInt := by
      have := (OrderSaga.Money.mk?_some_iff.1 h).2
      cases this; rfl
    simp only [OrderSaga.Money.valid, hm] at hv
    simp [hm, Int64.toInt_ofInt_of_le (Int64.le_toInt n) (Int64.toInt_lt n),
      OrderSaga.Money.isValid, hv]

theorem RequestAuthorization.proof.refines : RequestAuthorization.obligation.refines := by
  intro i o a
  simp only [RequestAuthorization, requestAuthorizationSpec, OrderSaga.Payment.requestAuthorization, Id.run]
  by_cases h : a.value < 1
  · have : ¬ 1 ≤ a.value.toInt := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this, zero, eventToGo]; rfl
  · have : 1 ≤ a.value.toInt := by rw [Int64.lt_iff_toInt_lt] at h; simp at h; omega
    simp [h, this, toGo, eventToGo]; rfl

theorem RecordAuthorizationResult.proof.refines : RecordAuthorizationResult.obligation.refines := by
  intro p r; go_refines p
theorem RecordTimeout.proof.refines : RecordTimeout.obligation.refines := by
  intro p; go_refines p
theorem RecordQueryResult.proof.refines : RecordQueryResult.obligation.refines := by
  intro p r; go_refines p
theorem Capture.proof.refines : Capture.obligation.refines := by
  intro p; go_refines p
theorem Void.proof.refines : Void.obligation.refines := by
  intro p; go_refines p

theorem RequestAuthorization.proof.inv_pay_001 : RequestAuthorization.obligation.inv_pay_001 := by
  intro i o a
  rw [RequestAuthorization.proof.refines]
  simp only [requestInvPay001, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.toInt with
  | none => rfl
  | some pe =>
    have hi := requestAuthorization_inv h
    have hp : pe.1.amount = a.value.toInt ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt a.value) (by rw [hp.1]; exact Int64.toInt_lt a.value) (by omega)]
    simp [inv_pay_001_of_Inv hi]

theorem RequestAuthorization.proof.inv_pay_002 : RequestAuthorization.obligation.inv_pay_002 := by
  intro i o a
  rw [RequestAuthorization.proof.refines]
  simp only [requestInvPay002, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.toInt with
  | none => rfl
  | some pe =>
    have hi := requestAuthorization_inv h
    have hp : pe.1.amount = a.value.toInt ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt a.value) (by rw [hp.1]; exact Int64.toInt_lt a.value) (by omega)]
    simp [inv_pay_002_of_Inv hi]

theorem RequestAuthorization.proof.inv_pay_003 : RequestAuthorization.obligation.inv_pay_003 := by
  intro i o a
  rw [RequestAuthorization.proof.refines]
  simp only [requestInvPay003, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.toInt with
  | none => rfl
  | some pe =>
    have hi := requestAuthorization_inv h
    have hp : pe.1.amount = a.value.toInt ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt a.value) (by rw [hp.1]; exact Int64.toInt_lt a.value) (by omega)]
    simp [inv_pay_003_of_Inv hi]

theorem RecordAuthorizationResult.proof.inv_pay_001 : RecordAuthorizationResult.obligation.inv_pay_001 := by
  intro p r
  simp only [resultInvPay001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordAuthorizationResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec]
    rw [ofGo_lift (recordAuthorizationResult · r) p (by unfold OrderSaga.Payment.recordAuthorizationResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordAuthorizationResult_inv _ r hq)]
    exact inv_pay_001_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_pay_002 : RecordAuthorizationResult.obligation.inv_pay_002 := by
  intro p r
  simp only [resultInvPay002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordAuthorizationResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec]
    rw [ofGo_lift (recordAuthorizationResult · r) p (by unfold OrderSaga.Payment.recordAuthorizationResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordAuthorizationResult_inv _ r hq)]
    exact inv_pay_002_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_pay_003 : RecordAuthorizationResult.obligation.inv_pay_003 := by
  intro p r
  simp only [resultInvPay003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordAuthorizationResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec]
    rw [ofGo_lift (recordAuthorizationResult · r) p (by unfold OrderSaga.Payment.recordAuthorizationResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordAuthorizationResult_inv _ r hq)]
    exact inv_pay_003_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordTimeout.proof.inv_pay_001 : RecordTimeout.obligation.inv_pay_001 := by
  intro p
  simp only [invPay001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordTimeout.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordTimeoutSpec]
    rw [ofGo_lift (recordTimeout ·) p (by unfold OrderSaga.Payment.recordTimeout; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordTimeout_inv _ hq)]
    exact inv_pay_001_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using h

theorem RecordTimeout.proof.inv_pay_002 : RecordTimeout.obligation.inv_pay_002 := by
  intro p
  simp only [invPay002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordTimeout.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordTimeoutSpec]
    rw [ofGo_lift (recordTimeout ·) p (by unfold OrderSaga.Payment.recordTimeout; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordTimeout_inv _ hq)]
    exact inv_pay_002_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using h

theorem RecordTimeout.proof.inv_pay_003 : RecordTimeout.obligation.inv_pay_003 := by
  intro p
  simp only [invPay003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordTimeout.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordTimeoutSpec]
    rw [ofGo_lift (recordTimeout ·) p (by unfold OrderSaga.Payment.recordTimeout; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordTimeout_inv _ hq)]
    exact inv_pay_003_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using h

theorem RecordQueryResult.proof.inv_pay_001 : RecordQueryResult.obligation.inv_pay_001 := by
  intro p r
  simp only [queryInvPay001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordQueryResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordQueryResultSpec]
    rw [ofGo_lift (recordQueryResult · r) p (by unfold OrderSaga.Payment.recordQueryResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordQueryResult_inv _ r hq)]
    exact inv_pay_001_of_Inv (recordQueryResult_inv _ r hq)
  · left; simpa using h

theorem RecordQueryResult.proof.inv_pay_002 : RecordQueryResult.obligation.inv_pay_002 := by
  intro p r
  simp only [queryInvPay002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordQueryResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordQueryResultSpec]
    rw [ofGo_lift (recordQueryResult · r) p (by unfold OrderSaga.Payment.recordQueryResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordQueryResult_inv _ r hq)]
    exact inv_pay_002_of_Inv (recordQueryResult_inv _ r hq)
  · left; simpa using h

theorem RecordQueryResult.proof.inv_pay_003 : RecordQueryResult.obligation.inv_pay_003 := by
  intro p r
  simp only [queryInvPay003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [RecordQueryResult.proof.refines p r]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [recordQueryResultSpec]
    rw [ofGo_lift (recordQueryResult · r) p (by unfold OrderSaga.Payment.recordQueryResult; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (recordQueryResult_inv _ r hq)]
    exact inv_pay_003_of_Inv (recordQueryResult_inv _ r hq)
  · left; simpa using h

theorem Capture.proof.inv_pay_001 : Capture.obligation.inv_pay_001 := by
  intro p
  simp only [invPay001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Capture.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [captureSpec]
    rw [ofGo_lift (capture ·) p (by unfold OrderSaga.Payment.capture; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (capture_inv _ hq)]
    exact inv_pay_001_of_Inv (capture_inv _ hq)
  · left; simpa using h

theorem Capture.proof.inv_pay_002 : Capture.obligation.inv_pay_002 := by
  intro p
  simp only [invPay002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Capture.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [captureSpec]
    rw [ofGo_lift (capture ·) p (by unfold OrderSaga.Payment.capture; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (capture_inv _ hq)]
    exact inv_pay_002_of_Inv (capture_inv _ hq)
  · left; simpa using h

theorem Capture.proof.inv_pay_003 : Capture.obligation.inv_pay_003 := by
  intro p
  simp only [invPay003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Capture.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [captureSpec]
    rw [ofGo_lift (capture ·) p (by unfold OrderSaga.Payment.capture; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (capture_inv _ hq)]
    exact inv_pay_003_of_Inv (capture_inv _ hq)
  · left; simpa using h

theorem Void.proof.inv_pay_001 : Void.obligation.inv_pay_001 := by
  intro p
  simp only [invPay001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Void.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [voidSpec]
    rw [ofGo_lift (void ·) p (by unfold OrderSaga.Payment.void; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (void_inv _ hq)]
    exact inv_pay_001_of_Inv (void_inv _ hq)
  · left; simpa using h

theorem Void.proof.inv_pay_002 : Void.obligation.inv_pay_002 := by
  intro p
  simp only [invPay002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Void.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [voidSpec]
    rw [ofGo_lift (void ·) p (by unfold OrderSaga.Payment.void; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (void_inv _ hq)]
    exact inv_pay_002_of_Inv (void_inv _ hq)
  · left; simpa using h

theorem Void.proof.inv_pay_003 : Void.obligation.inv_pay_003 := by
  intro p
  simp only [invPay003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid p = true
  · right
    rw [Void.proof.refines p]
    have hq : Inv (ofGo p) = true := by simpa only [valid] using h
    simp only [voidSpec]
    rw [ofGo_lift (void ·) p (by unfold OrderSaga.Payment.void; (try unfold settle); split <;> (try split) <;> (try split) <;> rfl) (void_inv _ hq)]
    exact inv_pay_003_of_Inv (void_inv _ hq)
  · left; simpa using h

end LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f7061796d656e74
