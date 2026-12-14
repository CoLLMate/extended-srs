import LeanTsModel.payment
import OrderSaga.PaymentProofs

/-! The TypeScript functions of `src/payment.ts` refine `OrderSaga.Payment` and keep INV-PAY-001 to
INV-PAY-003. Each `refines` is shown on every status of the spec; each `ensures` follows from the
`refines` and the invariant proofs of `OrderSaga/PaymentProofs.lean`. -/

set_option linter.unusedSimpArgs false

namespace LeanTsModel.payment

open OrderSaga.Payment LeanTsEmbed.payment.spec

theorem statusOf?_statusName (s : PaymentStatus) : statusOf? (statusName s) = some s := by
  cases s <;> rfl

theorem statusName_of_statusOf? {x : String} {s : PaymentStatus} (h : statusOf? x = some s) :
    statusName s = x := by
  simpa using List.find?_some h

theorem ofTs_toTs (q : Payment String) : ofTs (toTs q) = some q := by
  simp [ofTs, toTs, statusOf?_statusName]

theorem eq_toTs_of_valid {p : PaymentTs} (h : valid p = true) : ∃ q, p = toTs q ∧ Inv q = true := by
  unfold valid ofTs at h
  cases hs : statusOf? p.status with
  | none => simp [hs] at h
  | some s =>
    simp only [hs, Option.map_some, Option.any_some] at h
    exact ⟨_, by simp [toTs, statusName_of_statusOf? hs], h⟩

theorem lift_toTs (f : Payment String → Payment String × Option (PaymentEvent String)) (q : Payment String) :
    lift f (toTs q) = (toTs (f q).1, (f q).2.map eventToTs) := by
  simp [lift, ofTs_toTs]

theorem holds_toTs (inv : Payment String → Bool) (q : Payment String) : holds inv (toTs q) = inv q := by
  simp [holds, ofTs_toTs]

theorem newOrderId.proof.refines : newOrderId.obligation.refines := by
  intro s
  simp only [newOrderId, newOrderIdSpec, OrderSaga.OrderId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newOrderId.proof.valid : newOrderId.obligation.valid := by
  intro s
  rw [newOrderId.proof.refines]
  simp only [newOrderIdValid, newOrderIdSpec]
  cases h : OrderSaga.OrderId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.OrderId.mk?_isValid h]

theorem newPaymentId.proof.refines : newPaymentId.obligation.refines := by
  intro s
  simp only [newPaymentId, newPaymentIdSpec, OrderSaga.PaymentId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newPaymentId.proof.valid : newPaymentId.obligation.valid := by
  intro s
  rw [newPaymentId.proof.refines]
  simp only [newPaymentIdValid, newPaymentIdSpec]
  cases h : OrderSaga.PaymentId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.PaymentId.mk?_isValid h]

theorem newMoney.proof.refines : newMoney.obligation.refines := by
  intro n
  simp only [newMoney, newMoneySpec, OrderSaga.Money.mk?, Id.run]
  by_cases h : n < 0
  · simp [h]; rfl
  · simp [h]; rfl

theorem newMoney.proof.valid : newMoney.obligation.valid := by
  intro n
  rw [newMoney.proof.refines]
  simp only [newMoneyValid, newMoneySpec]
  cases h : OrderSaga.Money.mk? n with
  | none => rfl
  | some m =>
    simp [OrderSaga.Money.mk?_isValid h]

theorem requestAuthorization.proof.refines : requestAuthorization.obligation.refines := by
  intro i o a
  simp only [requestAuthorization, requestAuthorizationSpec, OrderSaga.Payment.requestAuthorization, Id.run]
  by_cases h : a.value < 1
  · have : ¬ 1 ≤ a.value := by omega
    simp [h, this]; rfl
  · have : 1 ≤ a.value := by omega
    simp [h, this, toTs, statusName, eventToTs]; rfl

theorem recordAuthorizationResult.proof.refines : recordAuthorizationResult.obligation.refines := by
  intro p r h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWith, validWithQuery] using h)
  rcases q with ⟨i, o, a, s, c⟩
  cases s <;> cases r <;>
    simp [recordAuthorizationResult, recordAuthorizationResultSpec, OrderSaga.Payment.recordAuthorizationResult, lift_toTs, OrderSaga.Payment.settle, toTs, statusName, eventToTs, Id.run] <;> rfl

theorem recordTimeout.proof.refines : recordTimeout.obligation.refines := by
  intro p h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWith, validWithQuery] using h)
  rcases q with ⟨i, o, a, s, c⟩
  cases s <;>
    simp [recordTimeout, recordTimeoutSpec, OrderSaga.Payment.recordTimeout, lift_toTs, OrderSaga.Payment.settle, toTs, statusName, eventToTs, Id.run] <;> rfl

theorem recordQueryResult.proof.refines : recordQueryResult.obligation.refines := by
  intro p r h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWith, validWithQuery] using h)
  rcases q with ⟨i, o, a, s, c⟩
  cases s <;> cases r <;>
    simp [recordQueryResult, recordQueryResultSpec, OrderSaga.Payment.recordQueryResult, lift_toTs, OrderSaga.Payment.settle, toTs, statusName, eventToTs, Id.run] <;> rfl

theorem capture.proof.refines : capture.obligation.refines := by
  intro p h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWith, validWithQuery] using h)
  rcases q with ⟨i, o, a, s, c⟩
  cases s <;>
    simp [capture, captureSpec, OrderSaga.Payment.capture, lift_toTs, OrderSaga.Payment.settle, toTs, statusName, eventToTs, Id.run] <;> rfl

theorem voidAuthorization.proof.refines : voidAuthorization.obligation.refines := by
  intro p h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWith, validWithQuery] using h)
  rcases q with ⟨i, o, a, s, c⟩
  cases s <;>
    simp [voidAuthorization, voidSpec, OrderSaga.Payment.void, lift_toTs, OrderSaga.Payment.settle, toTs, statusName, eventToTs, Id.run] <;> rfl

theorem requestAuthorization.proof.inv_pay_001 : requestAuthorization.obligation.inv_pay_001 := by
  intro i o a
  rw [requestAuthorization.proof.refines]
  simp only [requestInvPay001, placed, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value with
  | none => rfl
  | some pe => simp [holds_toTs, inv_pay_001_of_Inv (requestAuthorization_inv h)]

theorem requestAuthorization.proof.inv_pay_002 : requestAuthorization.obligation.inv_pay_002 := by
  intro i o a
  rw [requestAuthorization.proof.refines]
  simp only [requestInvPay002, placed, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value with
  | none => rfl
  | some pe => simp [holds_toTs, inv_pay_002_of_Inv (requestAuthorization_inv h)]

theorem requestAuthorization.proof.inv_pay_003 : requestAuthorization.obligation.inv_pay_003 := by
  intro i o a
  rw [requestAuthorization.proof.refines]
  simp only [requestInvPay003, placed, requestAuthorizationSpec]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value with
  | none => rfl
  | some pe => simp [holds_toTs, inv_pay_003_of_Inv (requestAuthorization_inv h)]

theorem recordAuthorizationResult.proof.inv_pay_001 : recordAuthorizationResult.obligation.inv_pay_001 := by
  intro p r h
  rw [recordAuthorizationResult.proof.refines p r h]
  simp only [validWith] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [resultInvPay001, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_001_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_pay_002 : recordAuthorizationResult.obligation.inv_pay_002 := by
  intro p r h
  rw [recordAuthorizationResult.proof.refines p r h]
  simp only [validWith] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [resultInvPay002, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_002_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_pay_003 : recordAuthorizationResult.obligation.inv_pay_003 := by
  intro p r h
  rw [recordAuthorizationResult.proof.refines p r h]
  simp only [validWith] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [resultInvPay003, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_003_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordTimeout.proof.inv_pay_001 : recordTimeout.obligation.inv_pay_001 := by
  intro p h
  rw [recordTimeout.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay001, recordTimeoutSpec, lift_toTs, holds_toTs]
  exact inv_pay_001_of_Inv (recordTimeout_inv q hq)

theorem recordTimeout.proof.inv_pay_002 : recordTimeout.obligation.inv_pay_002 := by
  intro p h
  rw [recordTimeout.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay002, recordTimeoutSpec, lift_toTs, holds_toTs]
  exact inv_pay_002_of_Inv (recordTimeout_inv q hq)

theorem recordTimeout.proof.inv_pay_003 : recordTimeout.obligation.inv_pay_003 := by
  intro p h
  rw [recordTimeout.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay003, recordTimeoutSpec, lift_toTs, holds_toTs]
  exact inv_pay_003_of_Inv (recordTimeout_inv q hq)

theorem recordQueryResult.proof.inv_pay_001 : recordQueryResult.obligation.inv_pay_001 := by
  intro p r h
  rw [recordQueryResult.proof.refines p r h]
  simp only [validWithQuery] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [queryInvPay001, recordQueryResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_001_of_Inv (recordQueryResult_inv q r hq)

theorem recordQueryResult.proof.inv_pay_002 : recordQueryResult.obligation.inv_pay_002 := by
  intro p r h
  rw [recordQueryResult.proof.refines p r h]
  simp only [validWithQuery] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [queryInvPay002, recordQueryResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_002_of_Inv (recordQueryResult_inv q r hq)

theorem recordQueryResult.proof.inv_pay_003 : recordQueryResult.obligation.inv_pay_003 := by
  intro p r h
  rw [recordQueryResult.proof.refines p r h]
  simp only [validWithQuery] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [queryInvPay003, recordQueryResultSpec, lift_toTs, holds_toTs]
  exact inv_pay_003_of_Inv (recordQueryResult_inv q r hq)

theorem capture.proof.inv_pay_001 : capture.obligation.inv_pay_001 := by
  intro p h
  rw [capture.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay001, captureSpec, lift_toTs, holds_toTs]
  exact inv_pay_001_of_Inv (capture_inv q hq)

theorem capture.proof.inv_pay_002 : capture.obligation.inv_pay_002 := by
  intro p h
  rw [capture.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay002, captureSpec, lift_toTs, holds_toTs]
  exact inv_pay_002_of_Inv (capture_inv q hq)

theorem capture.proof.inv_pay_003 : capture.obligation.inv_pay_003 := by
  intro p h
  rw [capture.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay003, captureSpec, lift_toTs, holds_toTs]
  exact inv_pay_003_of_Inv (capture_inv q hq)

theorem voidAuthorization.proof.inv_pay_001 : voidAuthorization.obligation.inv_pay_001 := by
  intro p h
  rw [voidAuthorization.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay001, voidSpec, lift_toTs, holds_toTs]
  exact inv_pay_001_of_Inv (void_inv q hq)

theorem voidAuthorization.proof.inv_pay_002 : voidAuthorization.obligation.inv_pay_002 := by
  intro p h
  rw [voidAuthorization.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay002, voidSpec, lift_toTs, holds_toTs]
  exact inv_pay_002_of_Inv (void_inv q hq)

theorem voidAuthorization.proof.inv_pay_003 : voidAuthorization.obligation.inv_pay_003 := by
  intro p h
  rw [voidAuthorization.proof.refines p h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invPay003, voidSpec, lift_toTs, holds_toTs]
  exact inv_pay_003_of_Inv (void_inv q hq)

end LeanTsModel.payment
