import LeanRustGen.Obligation.order_saga_aggregates.order
import OrderSaga.OrderProofs

/-! The Rust functions of `src/order.rs`, as Charon and Aeneas translate them, refine `OrderSaga.Order`
and keep INV-ORD-001 to INV-ORD-009. -/

set_option linter.unusedSimpArgs false
set_option linter.unusedTactic false
set_option linter.unnecessarySeqFocus false

open Aeneas Aeneas.Std Result OrderSaga.Order

namespace RustOrder

theorem i64_val (x : Std.I64) : order_spec.i64 x.val = x := by
  simp only [order_spec.i64, IScalar.val]
  cases x; simp

theorem val_i64 {a : Int} (h1 : -2^63 ≤ a) (h2 : a < 2^63) : (order_spec.i64 a).val = a := by
  simp only [order_spec.i64, IScalar.val]
  exact BitVec.toInt_ofInt_eq_self (w := 64) (by decide) (by simpa using h1) (by simpa using h2)

theorem range (x : Std.I64) : -2^63 ≤ x.val ∧ x.val < 2^63 := by
  have := x.hBounds
  have hn : IScalarTy.I64.numBits = 64 := rfl
  simp only [hn] at this
  exact this

theorem ofRust_toRust (q : Order String) (h1 : -2^63 ≤ q.quantity) (h2 : q.quantity < 2^63)
    (h3 : -2^63 ≤ q.amount) (h4 : q.amount < 2^63) : order_spec.ofRust (order_spec.toRust q) = q := by
  rcases q with ⟨_, _, _, _, _, st, _, rs, az, fr⟩
  simp only [order_spec.ofRust, order_spec.toRust, val_i64 h1 h2, val_i64 h3 h4]
  cases st <;> cases rs <;> cases az <;> cases fr <;> rfl

/-- A next state with the quantity and the amount of the input converts back. -/
theorem ofRust_of_frame (o : order_spec.ROrder) (q : Order String) (hq : q.quantity = (order_spec.ofRust o).quantity)
    (ha : q.amount = (order_spec.ofRust o).amount) : order_spec.ofRust (order_spec.toRust q) = q :=
  ofRust_toRust q (by rw [hq]; exact (range _).1) (by rw [hq]; exact (range _).2)
    (by rw [ha]; exact (range _).1) (by rw [ha]; exact (range _).2)

@[simp] theorem statusTo_statusOf (s : order_saga_aggregates.order.OrderStatus) :
    order_spec.statusTo (order_spec.statusOf s) = s := by cases s <;> rfl
@[simp] theorem reservationStepTo_of (s : order_saga_aggregates.order.ReservationStep) :
    order_spec.reservationStepTo (order_spec.reservationStepOf s) = s := by cases s <;> rfl
@[simp] theorem authorizationStepTo_of (s : order_saga_aggregates.order.AuthorizationStep) :
    order_spec.authorizationStepTo (order_spec.authorizationStepOf s) = s := by cases s <;> rfl
@[simp] theorem failureReasonTo_of (s : order_saga_aggregates.order.FailureReason) :
    order_spec.failureReasonTo (order_spec.failureReasonOf s) = s := by cases s <;> rfl

@[simp] theorem clone_order_id (o : order_saga_aggregates.order.OrderId) :
    order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone o = ok o := by
  rcases o with ⟨v⟩
  simp [order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone,
    alloc.string.String.Insts.CoreCloneClone.clone]

@[simp] theorem clone_sku (s : order_saga_aggregates.order.Sku) :
    order_saga_aggregates.order.Sku.Insts.CoreCloneClone.clone s = ok s := by
  rcases s with ⟨v⟩
  simp [order_saga_aggregates.order.Sku.Insts.CoreCloneClone.clone,
    alloc.string.String.Insts.CoreCloneClone.clone]

end RustOrder

open RustOrder

theorem order_saga_aggregates.order.new_order_id.proof.refines :
    order_saga_aggregates.order.new_order_id.obligation.refines := by
  intro s
  simp only [order_saga_aggregates.order.new_order_id, order_spec.new_order_id, OrderSaga.OrderId.mk?,
    alloc.string.String.new, alloc.string.String.Insts.CoreCmpPartialEqString.eq, bind_tc_ok]
  by_cases h : s = ""
  · simp [h]
  · simp [h]

theorem order_saga_aggregates.order.new_order_id.proof.valid :
    order_saga_aggregates.order.new_order_id.obligation.valid := by
  intro s
  rw [order_saga_aggregates.order.new_order_id.proof.refines, WP.spec_ok]
  simp only [order_spec.new_order_id_valid, order_spec.new_order_id]
  cases h : OrderSaga.OrderId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.OrderId.mk?_isValid h]

theorem order_saga_aggregates.order.new_customer_id.proof.refines :
    order_saga_aggregates.order.new_customer_id.obligation.refines := by
  intro s
  simp only [order_saga_aggregates.order.new_customer_id, order_spec.new_customer_id, OrderSaga.CustomerId.mk?,
    alloc.string.String.new, alloc.string.String.Insts.CoreCmpPartialEqString.eq, bind_tc_ok]
  by_cases h : s = ""
  · simp [h]
  · simp [h]

theorem order_saga_aggregates.order.new_customer_id.proof.valid :
    order_saga_aggregates.order.new_customer_id.obligation.valid := by
  intro s
  rw [order_saga_aggregates.order.new_customer_id.proof.refines, WP.spec_ok]
  simp only [order_spec.new_customer_id_valid, order_spec.new_customer_id]
  cases h : OrderSaga.CustomerId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.CustomerId.mk?_isValid h]

theorem order_saga_aggregates.order.new_sku.proof.refines :
    order_saga_aggregates.order.new_sku.obligation.refines := by
  intro s
  simp only [order_saga_aggregates.order.new_sku, order_spec.new_sku, OrderSaga.Sku.mk?,
    alloc.string.String.new, alloc.string.String.Insts.CoreCmpPartialEqString.eq, bind_tc_ok]
  by_cases h : s = ""
  · simp [h]
  · simp [h]

theorem order_saga_aggregates.order.new_sku.proof.valid :
    order_saga_aggregates.order.new_sku.obligation.valid := by
  intro s
  rw [order_saga_aggregates.order.new_sku.proof.refines, WP.spec_ok]
  simp only [order_spec.new_sku_valid, order_spec.new_sku]
  cases h : OrderSaga.Sku.mk? s with
  | none => rfl
  | some sku =>
    simp [OrderSaga.Sku.mk?_isValid h]

theorem order_saga_aggregates.order.new_quantity.proof.refines :
    order_saga_aggregates.order.new_quantity.obligation.refines := by
  intro n
  simp only [order_saga_aggregates.order.new_quantity, order_spec.new_quantity, OrderSaga.Quantity.mk?,
    IScalar.lt_equiv]
  have h1 : (1#i64 : Std.I64).val = 1 := by simp
  rw [h1]
  by_cases h : n.val < 1
  · simp [h]
  · simp [h, i64_val]

theorem order_saga_aggregates.order.new_quantity.proof.valid :
    order_saga_aggregates.order.new_quantity.obligation.valid := by
  intro n
  rw [order_saga_aggregates.order.new_quantity.proof.refines, WP.spec_ok]
  simp only [order_spec.new_quantity_valid, order_spec.new_quantity]
  cases h : OrderSaga.Quantity.mk? n.val with
  | none => rfl
  | some q =>
    have hv := OrderSaga.Quantity.mk?_valid h
    have hq : q.value = n.val := by
      have := (OrderSaga.Quantity.mk?_some_iff.1 h).2
      cases this; rfl
    simp only [OrderSaga.Quantity.valid, hq] at hv
    simp [hq, val_i64 (range n).1 (range n).2, OrderSaga.Quantity.isValid, hv]

theorem order_saga_aggregates.order.new_money.proof.refines :
    order_saga_aggregates.order.new_money.obligation.refines := by
  intro n
  simp only [order_saga_aggregates.order.new_money, order_spec.new_money, OrderSaga.Money.mk?,
    IScalar.lt_equiv]
  have h0 : (0#i64 : Std.I64).val = 0 := by simp
  rw [h0]
  by_cases h : n.val < 0
  · simp [h]
  · simp [h, i64_val]

theorem order_saga_aggregates.order.new_money.proof.valid :
    order_saga_aggregates.order.new_money.obligation.valid := by
  intro n
  rw [order_saga_aggregates.order.new_money.proof.refines, WP.spec_ok]
  simp only [order_spec.new_money_valid, order_spec.new_money]
  cases h : OrderSaga.Money.mk? n.val with
  | none => rfl
  | some m =>
    have hv := OrderSaga.Money.mk?_valid h
    have hm : m.value = n.val := by
      have := (OrderSaga.Money.mk?_some_iff.1 h).2
      cases this; rfl
    simp only [OrderSaga.Money.valid, hm] at hv
    simp [hm, val_i64 (range n).1 (range n).2, OrderSaga.Money.isValid, hv]

theorem order_saga_aggregates.order.place.proof.refines : order_saga_aggregates.order.place.obligation.refines := by
  intro i c k q a
  simp only [order_saga_aggregates.order.place, order_spec.place, OrderSaga.Order.place,
    alloc.string.String.Insts.CoreCloneClone.clone, IScalar.lt_equiv]
  have h1 : (1#i64 : Std.I64).val = 1 := by simp
  rw [h1]
  by_cases hq : q.value.val < 1
  · have : ¬ (1 ≤ q.value.val ∧ 1 ≤ a.value.val) := by omega
    simp [hq, this]
  · by_cases ha : a.value.val < 1
    · have : ¬ (1 ≤ q.value.val ∧ 1 ≤ a.value.val) := by omega
      simp [hq, ha, this]
    · have : 1 ≤ q.value.val ∧ 1 ≤ a.value.val := by omega
      simp [hq, ha, this, order_spec.toRust, order_spec.eventTo, order_spec.statusTo, order_spec.reservationStepTo,
        order_spec.authorizationStepTo, order_spec.failureReasonTo, i64_val]

theorem order_saga_aggregates.order.request_cancel.proof.refines :
    order_saga_aggregates.order.request_cancel.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases cr <;> cases fr <;> cases st <;>
    simp [order_saga_aggregates.order.request_cancel, order_spec.request_cancel, OrderSaga.Order.requestCancel, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases rs) <;> (try cases az) <;> simp)

theorem order_saga_aggregates.order.record_reservation_result.proof.refines :
    order_saga_aggregates.order.record_reservation_result.obligation.refines := by
  intro o r
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;> cases r <;> cases cr <;>
    simp [order_saga_aggregates.order.record_reservation_result, order_spec.record_reservation_result, OrderSaga.Order.recordReservationResult, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.record_authorization_result.proof.refines :
    order_saga_aggregates.order.record_authorization_result.obligation.refines := by
  intro o r
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;> cases r <;> cases cr <;>
    simp [order_saga_aggregates.order.record_authorization_result, order_spec.record_authorization_result, OrderSaga.Order.recordAuthorizationResult, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.confirm.proof.refines :
    order_saga_aggregates.order.confirm.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases st <;>
    simp [order_saga_aggregates.order.confirm, order_spec.confirm, OrderSaga.Order.confirm, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.record_captured.proof.refines :
    order_saga_aggregates.order.record_captured.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases az <;>
    simp [order_saga_aggregates.order.record_captured, order_spec.record_captured, OrderSaga.Order.recordCaptured, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.record_voided.proof.refines :
    order_saga_aggregates.order.record_voided.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases az <;>
    simp [order_saga_aggregates.order.record_voided, order_spec.record_voided, OrderSaga.Order.recordVoided, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.record_released.proof.refines :
    order_saga_aggregates.order.record_released.obligation.refines := by
  intro o
  rcases o with ⟨_, _, _, _, _, st, cr, rs, az, fr⟩
  cases rs <;> cases cr <;>
    simp [order_saga_aggregates.order.record_released, order_spec.record_released, OrderSaga.Order.recordReleased, order_spec.lift, order_spec.ofRust, order_spec.toRust, order_spec.statusOf, order_spec.statusTo, order_spec.reservationStepOf, order_spec.reservationStepTo, order_spec.authorizationStepOf, order_spec.authorizationStepTo, order_spec.failureReasonOf, order_spec.failureReasonTo, order_spec.rejectionReasonTo, order_spec.reservationResultOf, order_spec.authorizationOutcomeOf, order_spec.eventTo, alloc.string.String.Insts.CoreCloneClone.clone, i64_val]
  all_goals ((try cases st) <;> (try cases rs) <;> (try cases az) <;> (try cases fr) <;> simp)

theorem order_saga_aggregates.order.place.proof.inv_ord_001 :
    order_saga_aggregates.order.place.obligation.inv_ord_001 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_001, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_001_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_001 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_001 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_001_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_002 :
    order_saga_aggregates.order.place.obligation.inv_ord_002 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_002, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_002_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_002 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_002 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_002_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_003 :
    order_saga_aggregates.order.place.obligation.inv_ord_003 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_003, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_003_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_003 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_003 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_003_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_004 :
    order_saga_aggregates.order.place.obligation.inv_ord_004 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_004, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_004_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_004 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_004 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_004_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_005 :
    order_saga_aggregates.order.place.obligation.inv_ord_005 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_005, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_005_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_005 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_005 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_005_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_006 :
    order_saga_aggregates.order.place.obligation.inv_ord_006 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_006, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_006_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_006 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_006 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_006_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_007 :
    order_saga_aggregates.order.place.obligation.inv_ord_007 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_007, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_007_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_007 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_007 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_007_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_008 :
    order_saga_aggregates.order.place.obligation.inv_ord_008 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_008, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_008_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_008 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_008 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_008_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.place.proof.inv_ord_009 :
    order_saga_aggregates.order.place.obligation.inv_ord_009 := by
  intro i c k' q a
  rw [order_saga_aggregates.order.place.proof.refines, WP.spec_ok]
  simp only [order_spec.placed_009, order_spec.place]
  cases h : OrderSaga.Order.place i.value c.value k'.value q.value.val a.value.val with
  | none => rfl
  | some oe =>
    have hp : oe.1.quantity = q.value.val ∧ oe.1.amount = a.value.val := by
      unfold OrderSaga.Order.place at h; split at h <;> cases h; simp
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact (range q.value).1)
      (by rw [hp.1]; exact (range q.value).2) (by rw [hp.2]; exact (range a.value).1) (by rw [hp.2]; exact (range a.value).2)]
    exact inv_ord_009_of_Inv (place_inv h)

theorem order_saga_aggregates.order.request_cancel.proof.inv_ord_009 :
    order_saga_aggregates.order.request_cancel.obligation.inv_ord_009 := by
  intro o
  rw [order_saga_aggregates.order.request_cancel.proof.refines, WP.spec_ok]
  simp only [order_spec.cancel_keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.request_cancel]
    rw [ofRust_of_frame o _ (requestCancel_frame _).1 (requestCancel_frame _).2]
    exact inv_ord_009_of_Inv (requestCancel_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_001 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_001 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_001_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_002 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_002 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_002_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_003 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_003 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_003_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_004 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_004 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_004_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_005 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_005 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_005_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_006 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_006 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_006_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_007 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_007 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_007_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_008 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_008 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_008_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_reservation_result.proof.inv_ord_009 :
    order_saga_aggregates.order.record_reservation_result.obligation.inv_ord_009 := by
  intro o r
  rw [order_saga_aggregates.order.record_reservation_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.reservation_keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_reservation_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReservationResult_frame _ _ ).1 (recordReservationResult_frame _ _ ).2]
    exact inv_ord_009_of_Inv (recordReservationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_001 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_001 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_001_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_002 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_002 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_002_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_003 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_003 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_003_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_004 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_004 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_004_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_005 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_005 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_005_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_006 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_006 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_006_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_007 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_007 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_007_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_008 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_008 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_008_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_authorization_result.proof.inv_ord_009 :
    order_saga_aggregates.order.record_authorization_result.obligation.inv_ord_009 := by
  intro o r
  rw [order_saga_aggregates.order.record_authorization_result.proof.refines o r, WP.spec_ok]
  simp only [order_spec.authorization_keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_authorization_result, order_spec.lift]
    rw [ofRust_of_frame o _ (recordAuthorizationResult_frame _ _ ).1 (recordAuthorizationResult_frame _ _ ).2]
    exact inv_ord_009_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_001 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_001 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_001_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_002 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_002 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_002_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_003 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_003 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_003_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_004 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_004 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_004_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_005 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_005 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_005_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_006 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_006 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_006_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_007 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_007 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_007_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_008 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_008 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_008_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.confirm.proof.inv_ord_009 :
    order_saga_aggregates.order.confirm.obligation.inv_ord_009 := by
  intro o
  rw [order_saga_aggregates.order.confirm.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.confirm, order_spec.lift]
    rw [ofRust_of_frame o _ (confirm_frame _).1 (confirm_frame _).2]
    exact inv_ord_009_of_Inv (confirm_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_001 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_001 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_001_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_002 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_002 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_002_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_003 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_003 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_003_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_004 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_004 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_004_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_005 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_005 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_005_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_006 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_006 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_006_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_007 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_007 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_007_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_008 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_008 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_008_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_captured.proof.inv_ord_009 :
    order_saga_aggregates.order.record_captured.obligation.inv_ord_009 := by
  intro o
  rw [order_saga_aggregates.order.record_captured.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_captured, order_spec.lift]
    rw [ofRust_of_frame o _ (recordCaptured_frame _).1 (recordCaptured_frame _).2]
    exact inv_ord_009_of_Inv (recordCaptured_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_001 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_001 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_001_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_002 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_002 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_002_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_003 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_003 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_003_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_004 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_004 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_004_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_005 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_005 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_005_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_006 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_006 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_006_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_007 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_007 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_007_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_008 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_008 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_008_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_voided.proof.inv_ord_009 :
    order_saga_aggregates.order.record_voided.obligation.inv_ord_009 := by
  intro o
  rw [order_saga_aggregates.order.record_voided.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_voided, order_spec.lift]
    rw [ofRust_of_frame o _ (recordVoided_frame _).1 (recordVoided_frame _).2]
    exact inv_ord_009_of_Inv (recordVoided_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_001 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_001 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_001_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_002 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_002 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_002_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_003 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_003 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_003_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_004 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_004 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_004, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_004_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_005 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_005 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_005, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_005_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_006 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_006 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_006, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_006_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_007 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_007 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_007, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_007_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_008 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_008 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_008, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_008_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.order.record_released.proof.inv_ord_009 :
    order_saga_aggregates.order.record_released.obligation.inv_ord_009 := by
  intro o
  rw [order_saga_aggregates.order.record_released.proof.refines o, WP.spec_ok]
  simp only [order_spec.keeps_009, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : order_spec.valid o = true
  · right
    have hq : Inv (order_spec.ofRust o) = true := by simpa only [order_spec.valid] using hv
    simp only [order_spec.record_released, order_spec.lift]
    rw [ofRust_of_frame o _ (recordReleased_frame _).1 (recordReleased_frame _).2]
    exact inv_ord_009_of_Inv (recordReleased_inv _ hq)
  · left; simpa using hv

