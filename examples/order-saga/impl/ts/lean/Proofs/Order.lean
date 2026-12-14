import LeanTsModel.order
import OrderSaga.OrderProofs

/-! The TypeScript functions of `src/order.ts` refine `OrderSaga.Order` and keep INV-ORD-001 to
INV-ORD-009. Each `refines` is shown on the values of the fields the behaviour reads; each `ensures`
follows from the `refines` and the invariant proofs of `OrderSaga/OrderProofs.lean`. -/

set_option linter.unusedSimpArgs false

namespace LeanTsModel.order

open OrderSaga.Order LeanTsEmbed.order.spec

theorem statusOf?_name (s : OrderStatus) : statusOf? (statusName s) = some s := by cases s <;> rfl
theorem reservationStepOf?_name (s : ReservationStep) : reservationStepOf? (reservationStepName s) = some s := by
  cases s <;> rfl
theorem authorizationStepOf?_name (s : AuthorizationStep) :
    authorizationStepOf? (authorizationStepName s) = some s := by cases s <;> rfl
theorem failureReasonOf?_name (s : FailureReason) : failureReasonOf? (failureReasonName s) = some s := by
  cases s <;> rfl

theorem ofTs_toTs (q : Order String) : ofTs (toTs q) = some q := by
  simp [ofTs, toTs, statusOf?_name, reservationStepOf?_name, authorizationStepOf?_name, failureReasonOf?_name]

theorem eq_toTs_of_valid {o : OrderTs} (h : valid o = true) : ∃ q, o = toTs q ∧ Inv q = true := by
  unfold valid at h
  cases hq : ofTs o with
  | none => simp [hq] at h
  | some q =>
    simp only [hq, Option.any_some] at h
    refine ⟨q, ?_, h⟩
    simp only [ofTs, Option.bind_eq_bind, Option.bind_eq_some_iff, Option.pure_def, Option.some.injEq] at hq
    obtain ⟨s, hs, r, hr, a, ha, f, hf, rfl⟩ := hq
    simp only [toTs, (by simpa using List.find?_some hs : statusName s = o.status),
      (by simpa using List.find?_some hr : reservationStepName r = o.reservationStep),
      (by simpa using List.find?_some ha : authorizationStepName a = o.authorizationStep),
      (by simpa using List.find?_some hf : failureReasonName f = o.failureReason)]

theorem lift_toTs (f : Order String → Order String × Option (OrderEvent String)) (q : Order String) :
    lift f (toTs q) = (toTs (f q).1, (f q).2.map eventToTs) := by
  simp [lift, ofTs_toTs]

theorem holds_toTs (inv : Order String → Bool) (q : Order String) : holds inv (toTs q) = inv q := by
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

theorem newCustomerId.proof.refines : newCustomerId.obligation.refines := by
  intro s
  simp only [newCustomerId, newCustomerIdSpec, OrderSaga.CustomerId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newCustomerId.proof.valid : newCustomerId.obligation.valid := by
  intro s
  rw [newCustomerId.proof.refines]
  simp only [newCustomerIdValid, newCustomerIdSpec]
  cases h : OrderSaga.CustomerId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.CustomerId.mk?_isValid h]

theorem newSku.proof.refines : newSku.obligation.refines := by
  intro s
  simp only [newSku, newSkuSpec, OrderSaga.Sku.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newSku.proof.valid : newSku.obligation.valid := by
  intro s
  rw [newSku.proof.refines]
  simp only [newSkuValid, newSkuSpec]
  cases h : OrderSaga.Sku.mk? s with
  | none => rfl
  | some sku =>
    simp [OrderSaga.Sku.mk?_isValid h]

theorem newQuantity.proof.refines : newQuantity.obligation.refines := by
  intro n
  simp only [newQuantity, newQuantitySpec, OrderSaga.Quantity.mk?, Id.run]
  by_cases h : n < 1
  · simp [h]; rfl
  · simp [h]; rfl

theorem newQuantity.proof.valid : newQuantity.obligation.valid := by
  intro n
  rw [newQuantity.proof.refines]
  simp only [newQuantityValid, newQuantitySpec]
  cases h : OrderSaga.Quantity.mk? n with
  | none => rfl
  | some q =>
    simp [OrderSaga.Quantity.mk?_isValid h]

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

theorem place.proof.refines : place.obligation.refines := by
  intro i c k q a
  simp only [place, placeSpec, OrderSaga.Order.place, Id.run]
  by_cases h : q.value < 1 ∨ a.value < 1
  · have : ¬ (1 ≤ q.value ∧ 1 ≤ a.value) := by omega
    simp [h, this]; rfl
  · have : 1 ≤ q.value ∧ 1 ≤ a.value := by omega
    simp [h, this, toTs, statusName, reservationStepName, authorizationStepName, failureReasonName, eventToTs]
    rfl

theorem requestCancel.proof.refines : requestCancel.obligation.refines := by
  intro o h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid h
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  simp only [requestCancelSpec, ofTs_toTs]
  cases cr <;> cases fr <;> cases st <;>
    simp [requestCancel, OrderSaga.Order.requestCancel, toTs, eventToTs, statusName, reservationStepName,
      authorizationStepName, failureReasonName, rejectionReasonName, Id.run] <;> rfl

theorem recordReservationResult.proof.refines : recordReservationResult.obligation.refines := by
  intro o r h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWithReservation] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [recordReservationResultSpec, lift_toTs]
  cases st <;> cases r <;> cases cr <;>
    simp [recordReservationResult, OrderSaga.Order.recordReservationResult, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem recordAuthorizationResult.proof.refines : recordAuthorizationResult.obligation.refines := by
  intro o r h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [validWithAuthorization] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [recordAuthorizationResultSpec, lift_toTs]
  cases st <;> cases r <;> cases cr <;>
    simp [recordAuthorizationResult, OrderSaga.Order.recordAuthorizationResult, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem confirm.proof.refines : confirm.obligation.refines := by
  intro o h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [valid] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [confirmSpec, lift_toTs]
  cases st <;>
    simp [confirm, OrderSaga.Order.confirm, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem recordCaptured.proof.refines : recordCaptured.obligation.refines := by
  intro o h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [valid] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [recordCapturedSpec, lift_toTs]
  cases az <;>
    simp [recordCaptured, OrderSaga.Order.recordCaptured, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem recordVoided.proof.refines : recordVoided.obligation.refines := by
  intro o h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [valid] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [recordVoidedSpec, lift_toTs]
  cases az <;>
    simp [recordVoided, OrderSaga.Order.recordVoided, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem recordReleased.proof.refines : recordReleased.obligation.refines := by
  intro o h
  obtain ⟨q, rfl, -⟩ := eq_toTs_of_valid (by simpa only [valid] using h)
  rcases q with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  rw [recordReleasedSpec, lift_toTs]
  cases rs <;> cases cr <;>
    simp [recordReleased, OrderSaga.Order.recordReleased, toTs, eventToTs, statusName, reservationStepName, authorizationStepName, failureReasonName, Id.run] <;> rfl

theorem place.proof.inv_ord_001 : place.obligation.inv_ord_001 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd001, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_001_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_001 : requestCancel.obligation.inv_ord_001 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd001, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_002 : place.obligation.inv_ord_002 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd002, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_002_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_002 : requestCancel.obligation.inv_ord_002 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd002, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_003 : place.obligation.inv_ord_003 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd003, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_003_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_003 : requestCancel.obligation.inv_ord_003 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd003, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_004 : place.obligation.inv_ord_004 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd004, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_004_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_004 : requestCancel.obligation.inv_ord_004 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd004, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_005 : place.obligation.inv_ord_005 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd005, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_005_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_005 : requestCancel.obligation.inv_ord_005 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd005, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_006 : place.obligation.inv_ord_006 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd006, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_006_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_006 : requestCancel.obligation.inv_ord_006 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd006, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_007 : place.obligation.inv_ord_007 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd007, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_007_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_007 : requestCancel.obligation.inv_ord_007 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd007, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_008 : place.obligation.inv_ord_008 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd008, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_008_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_008 : requestCancel.obligation.inv_ord_008 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd008, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (requestCancel_inv q hq)

theorem place.proof.inv_ord_009 : place.obligation.inv_ord_009 := by
  intro i c k q a
  rw [place.proof.refines]
  simp only [placeInvOrd009, placed, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k.value q.value a.value with
  | none => rfl
  | some oe => simp [holds_toTs, inv_ord_009_of_Inv (place_inv h)]

theorem requestCancel.proof.inv_ord_009 : requestCancel.obligation.inv_ord_009 := by
  intro o h
  rw [requestCancel.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [cancelInvOrd009, requestCancelSpec, ofTs_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (requestCancel_inv q hq)

theorem recordReservationResult.proof.inv_ord_001 : recordReservationResult.obligation.inv_ord_001 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd001, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_002 : recordReservationResult.obligation.inv_ord_002 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd002, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_003 : recordReservationResult.obligation.inv_ord_003 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd003, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_004 : recordReservationResult.obligation.inv_ord_004 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd004, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_005 : recordReservationResult.obligation.inv_ord_005 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd005, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_006 : recordReservationResult.obligation.inv_ord_006 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd006, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_007 : recordReservationResult.obligation.inv_ord_007 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd007, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_008 : recordReservationResult.obligation.inv_ord_008 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd008, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (recordReservationResult_inv q r hq)

theorem recordReservationResult.proof.inv_ord_009 : recordReservationResult.obligation.inv_ord_009 := by
  intro o r h
  rw [recordReservationResult.proof.refines o r h]
  simp only [validWithReservation] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [reservationInvOrd009, recordReservationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (recordReservationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_001 : recordAuthorizationResult.obligation.inv_ord_001 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd001, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_002 : recordAuthorizationResult.obligation.inv_ord_002 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd002, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_003 : recordAuthorizationResult.obligation.inv_ord_003 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd003, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_004 : recordAuthorizationResult.obligation.inv_ord_004 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd004, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_005 : recordAuthorizationResult.obligation.inv_ord_005 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd005, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_006 : recordAuthorizationResult.obligation.inv_ord_006 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd006, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_007 : recordAuthorizationResult.obligation.inv_ord_007 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd007, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_008 : recordAuthorizationResult.obligation.inv_ord_008 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd008, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (recordAuthorizationResult_inv q r hq)

theorem recordAuthorizationResult.proof.inv_ord_009 : recordAuthorizationResult.obligation.inv_ord_009 := by
  intro o r h
  rw [recordAuthorizationResult.proof.refines o r h]
  simp only [validWithAuthorization] at h; obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [authorizationInvOrd009, recordAuthorizationResultSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (recordAuthorizationResult_inv q r hq)

theorem confirm.proof.inv_ord_001 : confirm.obligation.inv_ord_001 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd001, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_002 : confirm.obligation.inv_ord_002 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd002, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_003 : confirm.obligation.inv_ord_003 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd003, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_004 : confirm.obligation.inv_ord_004 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd004, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_005 : confirm.obligation.inv_ord_005 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd005, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_006 : confirm.obligation.inv_ord_006 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd006, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_007 : confirm.obligation.inv_ord_007 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd007, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_008 : confirm.obligation.inv_ord_008 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd008, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (confirm_inv q hq)

theorem confirm.proof.inv_ord_009 : confirm.obligation.inv_ord_009 := by
  intro o h
  rw [confirm.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd009, confirmSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (confirm_inv q hq)

theorem recordCaptured.proof.inv_ord_001 : recordCaptured.obligation.inv_ord_001 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd001, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_002 : recordCaptured.obligation.inv_ord_002 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd002, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_003 : recordCaptured.obligation.inv_ord_003 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd003, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_004 : recordCaptured.obligation.inv_ord_004 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd004, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_005 : recordCaptured.obligation.inv_ord_005 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd005, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_006 : recordCaptured.obligation.inv_ord_006 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd006, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_007 : recordCaptured.obligation.inv_ord_007 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd007, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_008 : recordCaptured.obligation.inv_ord_008 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd008, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (recordCaptured_inv q hq)

theorem recordCaptured.proof.inv_ord_009 : recordCaptured.obligation.inv_ord_009 := by
  intro o h
  rw [recordCaptured.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd009, recordCapturedSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (recordCaptured_inv q hq)

theorem recordVoided.proof.inv_ord_001 : recordVoided.obligation.inv_ord_001 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd001, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_002 : recordVoided.obligation.inv_ord_002 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd002, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_003 : recordVoided.obligation.inv_ord_003 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd003, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_004 : recordVoided.obligation.inv_ord_004 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd004, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_005 : recordVoided.obligation.inv_ord_005 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd005, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_006 : recordVoided.obligation.inv_ord_006 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd006, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_007 : recordVoided.obligation.inv_ord_007 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd007, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_008 : recordVoided.obligation.inv_ord_008 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd008, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (recordVoided_inv q hq)

theorem recordVoided.proof.inv_ord_009 : recordVoided.obligation.inv_ord_009 := by
  intro o h
  rw [recordVoided.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd009, recordVoidedSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (recordVoided_inv q hq)

theorem recordReleased.proof.inv_ord_001 : recordReleased.obligation.inv_ord_001 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd001, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_001_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_002 : recordReleased.obligation.inv_ord_002 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd002, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_002_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_003 : recordReleased.obligation.inv_ord_003 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd003, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_003_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_004 : recordReleased.obligation.inv_ord_004 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd004, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_004_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_005 : recordReleased.obligation.inv_ord_005 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd005, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_005_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_006 : recordReleased.obligation.inv_ord_006 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd006, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_006_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_007 : recordReleased.obligation.inv_ord_007 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd007, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_007_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_008 : recordReleased.obligation.inv_ord_008 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd008, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_008_of_Inv (recordReleased_inv q hq)

theorem recordReleased.proof.inv_ord_009 : recordReleased.obligation.inv_ord_009 := by
  intro o h
  rw [recordReleased.proof.refines o h]
  obtain ⟨q, rfl, hq⟩ := eq_toTs_of_valid h
  simp only [invOrd009, recordReleasedSpec, lift_toTs, holds_toTs]
  exact inv_ord_009_of_Inv (recordReleased_inv q hq)

end LeanTsModel.order
