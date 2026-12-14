import LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f6f72646572
import OrderSaga.OrderProofs

/-! The Go functions of `order/order.go` refine `OrderSaga.Order` and keep INV-ORD-001 to INV-ORD-009.
As in `Payment.lean`, the conversions wrap as Go does, so each `refines` holds on the values of the
fields the behaviour reads, and each `ensures` uses that the quantity and the amount stay the input's. -/

set_option linter.unusedSimpArgs false

open OrderSaga.Order LeanGoEmbed.B6578616d706c652e636f6d2f6f72646572736167612f6f72646572

namespace LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f6f72646572

theorem ofGo_toGo (q : Order String) (h1 : -2^63 ≤ q.quantity) (h2 : q.quantity < 2^63) (h3 : -2^63 ≤ q.amount)
    (h4 : q.amount < 2^63) : ofGo (toGo q) = q := by
  rcases q with ⟨_, _, _, _, _, _, _, _, _, _⟩
  simp only [ofGo, toGo, Int64.toInt_ofInt_of_le h1 h2, Int64.toInt_ofInt_of_le h3 h4]

/-- A next state with the quantity and the amount of the input converts back. -/
theorem ofGo_of_frame (o : OrderGo) (q : Order String) (hq : q.quantity = (ofGo o).quantity)
    (ha : q.amount = (ofGo o).amount) : ofGo (toGo q) = q :=
  ofGo_toGo q (by rw [hq]; exact Int64.le_toInt _) (by rw [hq]; exact Int64.toInt_lt _)
    (by rw [ha]; exact Int64.le_toInt _) (by rw [ha]; exact Int64.toInt_lt _)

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

theorem NewCustomerId.proof.refines : NewCustomerId.obligation.refines := by
  intro s
  simp only [NewCustomerId, newCustomerIdSpec, OrderSaga.CustomerId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewCustomerId.proof.valid : NewCustomerId.obligation.valid := by
  intro s
  rw [NewCustomerId.proof.refines]
  simp only [newCustomerIdValid, newCustomerIdSpec]
  cases h : OrderSaga.CustomerId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.CustomerId.mk?_isValid h]

theorem NewSku.proof.refines : NewSku.obligation.refines := by
  intro s
  simp only [NewSku, newSkuSpec, OrderSaga.Sku.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewSku.proof.valid : NewSku.obligation.valid := by
  intro s
  rw [NewSku.proof.refines]
  simp only [newSkuValid, newSkuSpec]
  cases h : OrderSaga.Sku.mk? s with
  | none => rfl
  | some sku =>
    simp [OrderSaga.Sku.mk?_isValid h]

theorem NewQuantity.proof.refines : NewQuantity.obligation.refines := by
  intro n
  simp only [NewQuantity, newQuantitySpec, OrderSaga.Quantity.mk?, Id.run]
  by_cases h : n < 1
  · have : n.toInt < 1 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this]; rfl
  · have : ¬ n.toInt < 1 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this, Int64.ofInt_toInt]; rfl

theorem NewQuantity.proof.valid : NewQuantity.obligation.valid := by
  intro n
  rw [NewQuantity.proof.refines]
  simp only [newQuantityValid, newQuantitySpec]
  cases h : OrderSaga.Quantity.mk? n.toInt with
  | none => rfl
  | some q =>
    have hv := OrderSaga.Quantity.mk?_valid h
    have hq : q.value = n.toInt := by
      have := (OrderSaga.Quantity.mk?_some_iff.1 h).2
      cases this; rfl
    simp only [OrderSaga.Quantity.valid, hq] at hv
    simp [hq, Int64.toInt_ofInt_of_le (Int64.le_toInt n) (Int64.toInt_lt n),
      OrderSaga.Quantity.isValid, hv]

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

theorem Place.proof.refines : Place.obligation.refines := by
  intro i c k q a
  simp only [Place, placeSpec, OrderSaga.Order.place, Id.run]
  by_cases h : q.value < 1 ∨ a.value < 1
  · have : ¬ (1 ≤ q.value.toInt ∧ 1 ≤ a.value.toInt) := by
      simp only [Int64.lt_iff_toInt_lt] at h; simp at h; omega
    simp [h, this, zero, noEvent]; rfl
  · have : 1 ≤ q.value.toInt ∧ 1 ≤ a.value.toInt := by
      simp only [Int64.lt_iff_toInt_lt] at h; simp at h; omega
    simp [h, this, toGo, eventToGo]; rfl

theorem RequestCancel.proof.refines : RequestCancel.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases cr <;> cases fr <;> cases st <;>
    simp [RequestCancel, requestCancelSpec, OrderSaga.Order.requestCancel, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem RecordReservationResult.proof.refines : RecordReservationResult.obligation.refines := by
  intro o r
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;> cases r <;> cases cr <;>
    simp [RecordReservationResult, recordReservationResultSpec, OrderSaga.Order.recordReservationResult, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem RecordAuthorizationResult.proof.refines : RecordAuthorizationResult.obligation.refines := by
  intro o r
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;> cases r <;> cases cr <;>
    simp [RecordAuthorizationResult, recordAuthorizationResultSpec, OrderSaga.Order.recordAuthorizationResult, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem Confirm.proof.refines : Confirm.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;>
    simp [Confirm, confirmSpec, OrderSaga.Order.confirm, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem RecordCaptured.proof.refines : RecordCaptured.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases az <;>
    simp [RecordCaptured, recordCapturedSpec, OrderSaga.Order.recordCaptured, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem RecordVoided.proof.refines : RecordVoided.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases az <;>
    simp [RecordVoided, recordVoidedSpec, OrderSaga.Order.recordVoided, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem RecordReleased.proof.refines : RecordReleased.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases rs <;> cases cr <;>
    simp [RecordReleased, recordReleasedSpec, OrderSaga.Order.recordReleased, lift, ofGo, toGo, eventToGo, noEvent, Id.run] <;> rfl

theorem Place.proof.inv_ord_001 : Place.obligation.inv_ord_001 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd001, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_001_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_001 : RequestCancel.obligation.inv_ord_001 := by
  intro o
  simp only [cancelInvOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_001_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_002 : Place.obligation.inv_ord_002 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd002, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_002_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_002 : RequestCancel.obligation.inv_ord_002 := by
  intro o
  simp only [cancelInvOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_002_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_003 : Place.obligation.inv_ord_003 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd003, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_003_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_003 : RequestCancel.obligation.inv_ord_003 := by
  intro o
  simp only [cancelInvOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_003_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_004 : Place.obligation.inv_ord_004 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd004, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_004_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_004 : RequestCancel.obligation.inv_ord_004 := by
  intro o
  simp only [cancelInvOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_004_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_005 : Place.obligation.inv_ord_005 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd005, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_005_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_005 : RequestCancel.obligation.inv_ord_005 := by
  intro o
  simp only [cancelInvOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_005_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_006 : Place.obligation.inv_ord_006 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd006, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_006_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_006 : RequestCancel.obligation.inv_ord_006 := by
  intro o
  simp only [cancelInvOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_006_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_007 : Place.obligation.inv_ord_007 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd007, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_007_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_007 : RequestCancel.obligation.inv_ord_007 := by
  intro o
  simp only [cancelInvOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_007_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_008 : Place.obligation.inv_ord_008 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd008, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_008_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_008 : RequestCancel.obligation.inv_ord_008 := by
  intro o
  simp only [cancelInvOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_008_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem Place.proof.inv_ord_009 : Place.obligation.inv_ord_009 := by
  intro i c k' q a
  rw [Place.proof.refines]
  simp only [placeInvOrd009, placeSpec]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.toInt a.value.toInt with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.toInt ∧ oe.1.amount = a.value.toInt := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [ofGo_toGo _ (by rw [hp.1]; exact Int64.le_toInt _) (by rw [hp.1]; exact Int64.toInt_lt _)
      (by rw [hp.2]; exact Int64.le_toInt _) (by rw [hp.2]; exact Int64.toInt_lt _)]
    simp [inv_ord_009_of_Inv (place_inv h)]

theorem RequestCancel.proof.inv_ord_009 : RequestCancel.obligation.inv_ord_009 := by
  intro o
  simp only [cancelInvOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RequestCancel.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [requestCancelSpec]
    rw [ofGo_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_009_of_Inv (requestCancel_inv _ hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_001 : RecordReservationResult.obligation.inv_ord_001 := by
  intro o r
  simp only [reservationInvOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_001_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_002 : RecordReservationResult.obligation.inv_ord_002 := by
  intro o r
  simp only [reservationInvOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_002_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_003 : RecordReservationResult.obligation.inv_ord_003 := by
  intro o r
  simp only [reservationInvOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_003_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_004 : RecordReservationResult.obligation.inv_ord_004 := by
  intro o r
  simp only [reservationInvOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_004_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_005 : RecordReservationResult.obligation.inv_ord_005 := by
  intro o r
  simp only [reservationInvOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_005_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_006 : RecordReservationResult.obligation.inv_ord_006 := by
  intro o r
  simp only [reservationInvOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_006_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_007 : RecordReservationResult.obligation.inv_ord_007 := by
  intro o r
  simp only [reservationInvOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_007_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_008 : RecordReservationResult.obligation.inv_ord_008 := by
  intro o r
  simp only [reservationInvOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_008_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordReservationResult.proof.inv_ord_009 : RecordReservationResult.obligation.inv_ord_009 := by
  intro o r
  simp only [reservationInvOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReservationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReservationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordReservationResult_frame _ r ).1 (recordReservationResult_frame _ r ).2]
    exact inv_ord_009_of_Inv (recordReservationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_001 : RecordAuthorizationResult.obligation.inv_ord_001 := by
  intro o r
  simp only [authorizationInvOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_001_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_002 : RecordAuthorizationResult.obligation.inv_ord_002 := by
  intro o r
  simp only [authorizationInvOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_002_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_003 : RecordAuthorizationResult.obligation.inv_ord_003 := by
  intro o r
  simp only [authorizationInvOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_003_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_004 : RecordAuthorizationResult.obligation.inv_ord_004 := by
  intro o r
  simp only [authorizationInvOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_004_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_005 : RecordAuthorizationResult.obligation.inv_ord_005 := by
  intro o r
  simp only [authorizationInvOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_005_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_006 : RecordAuthorizationResult.obligation.inv_ord_006 := by
  intro o r
  simp only [authorizationInvOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_006_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_007 : RecordAuthorizationResult.obligation.inv_ord_007 := by
  intro o r
  simp only [authorizationInvOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_007_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_008 : RecordAuthorizationResult.obligation.inv_ord_008 := by
  intro o r
  simp only [authorizationInvOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_008_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem RecordAuthorizationResult.proof.inv_ord_009 : RecordAuthorizationResult.obligation.inv_ord_009 := by
  intro o r
  simp only [authorizationInvOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordAuthorizationResult.proof.refines o r]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordAuthorizationResultSpec, lift]
    rw [ofGo_of_frame o _ (recordAuthorizationResult_frame _ r ).1 (recordAuthorizationResult_frame _ r ).2]
    exact inv_ord_009_of_Inv (recordAuthorizationResult_inv _ r hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_001 : Confirm.obligation.inv_ord_001 := by
  intro o
  simp only [invOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_001_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_002 : Confirm.obligation.inv_ord_002 := by
  intro o
  simp only [invOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_002_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_003 : Confirm.obligation.inv_ord_003 := by
  intro o
  simp only [invOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_003_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_004 : Confirm.obligation.inv_ord_004 := by
  intro o
  simp only [invOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_004_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_005 : Confirm.obligation.inv_ord_005 := by
  intro o
  simp only [invOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_005_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_006 : Confirm.obligation.inv_ord_006 := by
  intro o
  simp only [invOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_006_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_007 : Confirm.obligation.inv_ord_007 := by
  intro o
  simp only [invOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_007_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_008 : Confirm.obligation.inv_ord_008 := by
  intro o
  simp only [invOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_008_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem Confirm.proof.inv_ord_009 : Confirm.obligation.inv_ord_009 := by
  intro o
  simp only [invOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [Confirm.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [confirmSpec, lift]
    rw [ofGo_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_009_of_Inv (confirm_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_001 : RecordCaptured.obligation.inv_ord_001 := by
  intro o
  simp only [invOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_001_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_002 : RecordCaptured.obligation.inv_ord_002 := by
  intro o
  simp only [invOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_002_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_003 : RecordCaptured.obligation.inv_ord_003 := by
  intro o
  simp only [invOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_003_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_004 : RecordCaptured.obligation.inv_ord_004 := by
  intro o
  simp only [invOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_004_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_005 : RecordCaptured.obligation.inv_ord_005 := by
  intro o
  simp only [invOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_005_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_006 : RecordCaptured.obligation.inv_ord_006 := by
  intro o
  simp only [invOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_006_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_007 : RecordCaptured.obligation.inv_ord_007 := by
  intro o
  simp only [invOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_007_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_008 : RecordCaptured.obligation.inv_ord_008 := by
  intro o
  simp only [invOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_008_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordCaptured.proof.inv_ord_009 : RecordCaptured.obligation.inv_ord_009 := by
  intro o
  simp only [invOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordCaptured.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordCapturedSpec, lift]
    rw [ofGo_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_009_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_001 : RecordVoided.obligation.inv_ord_001 := by
  intro o
  simp only [invOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_001_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_002 : RecordVoided.obligation.inv_ord_002 := by
  intro o
  simp only [invOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_002_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_003 : RecordVoided.obligation.inv_ord_003 := by
  intro o
  simp only [invOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_003_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_004 : RecordVoided.obligation.inv_ord_004 := by
  intro o
  simp only [invOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_004_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_005 : RecordVoided.obligation.inv_ord_005 := by
  intro o
  simp only [invOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_005_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_006 : RecordVoided.obligation.inv_ord_006 := by
  intro o
  simp only [invOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_006_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_007 : RecordVoided.obligation.inv_ord_007 := by
  intro o
  simp only [invOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_007_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_008 : RecordVoided.obligation.inv_ord_008 := by
  intro o
  simp only [invOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_008_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordVoided.proof.inv_ord_009 : RecordVoided.obligation.inv_ord_009 := by
  intro o
  simp only [invOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordVoided.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordVoidedSpec, lift]
    rw [ofGo_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_009_of_Inv (recordVoided_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_001 : RecordReleased.obligation.inv_ord_001 := by
  intro o
  simp only [invOrd001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_001_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_002 : RecordReleased.obligation.inv_ord_002 := by
  intro o
  simp only [invOrd002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_002_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_003 : RecordReleased.obligation.inv_ord_003 := by
  intro o
  simp only [invOrd003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_003_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_004 : RecordReleased.obligation.inv_ord_004 := by
  intro o
  simp only [invOrd004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_004_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_005 : RecordReleased.obligation.inv_ord_005 := by
  intro o
  simp only [invOrd005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_005_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_006 : RecordReleased.obligation.inv_ord_006 := by
  intro o
  simp only [invOrd006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_006_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_007 : RecordReleased.obligation.inv_ord_007 := by
  intro o
  simp only [invOrd007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_007_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_008 : RecordReleased.obligation.inv_ord_008 := by
  intro o
  simp only [invOrd008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_008_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

theorem RecordReleased.proof.inv_ord_009 : RecordReleased.obligation.inv_ord_009 := by
  intro o
  simp only [invOrd009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases h : valid o = true
  · right
    rw [RecordReleased.proof.refines o]
    have hq : Inv (ofGo o) = true := by simpa only [valid] using h
    simp only [recordReleasedSpec, lift]
    rw [ofGo_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_009_of_Inv (recordReleased_inv _ hq)
  · left; simpa using h

end LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f6f72646572
