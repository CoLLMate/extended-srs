import LeanRustGen.Obligation.order_saga_aggregates.payment
import OrderSaga.PaymentProofs

/-! The Rust functions of `src/payment.rs`, as Charon and Aeneas translate them, refine
`OrderSaga.Payment` and keep INV-PAY-001 to INV-PAY-003. -/

set_option linter.unusedSimpArgs false

open Aeneas Aeneas.Std Result OrderSaga.Payment payment_spec

namespace RustPayment

theorem statusOf_statusTo (s : OrderSaga.Payment.PaymentStatus) : statusOf (statusTo s) = s := by cases s <;> rfl

theorem i64_val (x : Std.I64) : i64 x.val = x := by
  simp only [i64, IScalar.val]
  cases x; simp

theorem u64_val (x : Std.U64) : u64 x.val = x := by
  simp only [u64, UScalar.val]
  cases x; simp

theorem val_i64 {a : Int} (h1 : -2^63 ≤ a) (h2 : a < 2^63) : (i64 a).val = a := by
  simp only [i64, IScalar.val]
  exact BitVec.toInt_ofInt_eq_self (w := 64) (by decide) (by simpa using h1) (by simpa using h2)

theorem val_u64 {n : Nat} (h : n < 2^64) : (u64 n).val = n := by
  simp only [u64, UScalar.val]
  show (BitVec.ofNat 64 n).toNat = n
  simp only [BitVec.toNat_ofNat]; exact Nat.mod_eq_of_lt h

theorem toRust_ofRust (p : RPayment) : toRust (ofRust p) = p := by
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> simp [toRust, ofRust, statusTo, statusOf, i64_val, u64_val]

theorem add_one_ok (c : Std.U64) (h : c.val + 1 < 2^64) : c + 1#u64 = ok (u64 (c.val + 1)) := by
  have hs := UScalar.add_equiv c 1#u64
  split at hs
  · rename_i z hz
    rw [Result.match.isOk.mp hz]
    congr 1
    apply UScalar.eq_of_val_eq
    rw [val_u64 h, hs.2.1]; rfl
  all_goals simp_all [UScalar.inBounds]

/-- A valid payment has a capture count of at most 1. -/
theorem count_of_valid {p : RPayment} (h : valid p = true) : p.capture_count.val ≤ 1 := by
  have := inv_pay_002_of_Inv (by simpa only [valid] using h)
  simp only [inv_pay_002, ofRust] at this
  exact of_decide_eq_true this

theorem amount_range (x : Std.I64) : -2^63 ≤ x.val ∧ x.val < 2^63 := by
  have := x.hBounds
  have hn : IScalarTy.I64.numBits = 64 := rfl
  simp only [hn] at this
  exact this

theorem ofRust_toRust (q : OrderSaga.Payment.Payment String) (h1 : -2^63 ≤ q.amount) (h2 : q.amount < 2^63)
    (hc : q.captureCount < 2^64) : ofRust (toRust q) = q := by
  rcases q with ⟨i, o, a, s, c⟩
  simp only [ofRust, toRust, statusOf_statusTo, val_i64 h1 h2, val_u64 hc]

/-- The next state of a behaviour converts back: its amount is the input's and INV-PAY-002 bounds
its capture count. -/
theorem ofRust_lift (f : OrderSaga.Payment.Payment String → OrderSaga.Payment.Payment String ×
    Option (OrderSaga.Payment.PaymentEvent String)) (p : RPayment)
    (hf : (f (ofRust p)).1.amount = (ofRust p).amount) (hi : Inv (f (ofRust p)).1 = true) :
    ofRust (payment_spec.lift f p).1 = (f (ofRust p)).1 := by
  have h2 := inv_pay_002_of_Inv hi
  simp only [inv_pay_002] at h2
  have h2 := of_decide_eq_true h2
  have ha := amount_range p.amount.value
  apply ofRust_toRust
  · rw [hf]; exact ha.1
  · rw [hf]; exact ha.2
  · omega

@[simp] theorem clone_order_id (o : order_saga_aggregates.order.OrderId) :
    order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone o = ok o := by
  rcases o with ⟨v⟩
  simp [order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone,
    alloc.string.String.Insts.CoreCloneClone.clone]

end RustPayment

open RustPayment

theorem order_saga_aggregates.payment.record_timeout.proof.refines :
    order_saga_aggregates.payment.record_timeout.obligation.refines := by
  intro p
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> simp [order_saga_aggregates.payment.record_timeout, payment_spec.record_timeout, payment_spec.lift, ofRust, toRust,
    statusOf, statusTo, eventTo, alloc.string.String.Insts.CoreCloneClone.clone, OrderSaga.Payment.recordTimeout,
    i64_val, u64_val]

theorem order_saga_aggregates.payment.capture.proof.refines :
    order_saga_aggregates.payment.capture.obligation.refines := by
  intro p h
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> simp [order_saga_aggregates.payment.capture, payment_spec.capture, payment_spec.lift, ofRust, toRust,
    statusOf, statusTo, eventTo, alloc.string.String.Insts.CoreCloneClone.clone, OrderSaga.Payment.capture,
    i64_val, u64_val]
  have := count_of_valid h
  simp only at this
  rw [add_one_ok c (by omega)]
  simp only [bind_ok]

theorem order_saga_aggregates.payment.record_authorization_result.proof.refines :
    order_saga_aggregates.payment.record_authorization_result.obligation.refines := by
  intro p r
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> cases r <;> simp [order_saga_aggregates.payment.record_authorization_result, payment_spec.record_authorization_result, OrderSaga.Payment.recordAuthorizationResult, payment_spec.lift, ofRust, toRust, statusOf, statusTo, resultOf, queryOf, eventTo, alloc.string.String.Insts.CoreCloneClone.clone, settle, i64_val, u64_val]

theorem order_saga_aggregates.payment.record_query_result.proof.refines :
    order_saga_aggregates.payment.record_query_result.obligation.refines := by
  intro p r
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> cases r <;> simp [order_saga_aggregates.payment.record_query_result, payment_spec.record_query_result, OrderSaga.Payment.recordQueryResult, payment_spec.lift, ofRust, toRust, statusOf, statusTo, resultOf, queryOf, eventTo, alloc.string.String.Insts.CoreCloneClone.clone, settle, i64_val, u64_val]

theorem order_saga_aggregates.payment.void.proof.refines :
    order_saga_aggregates.payment.void.obligation.refines := by
  intro p
  rcases p with ⟨i, o, a, s, c⟩
  cases s <;> simp [order_saga_aggregates.payment.void, payment_spec.void, OrderSaga.Payment.void, payment_spec.lift, ofRust, toRust, statusOf, statusTo, resultOf, queryOf, eventTo, alloc.string.String.Insts.CoreCloneClone.clone, settle, i64_val, u64_val]

theorem order_saga_aggregates.payment.new_payment_id.proof.refines :
    order_saga_aggregates.payment.new_payment_id.obligation.refines := by
  intro s
  simp only [order_saga_aggregates.payment.new_payment_id, payment_spec.new_payment_id, OrderSaga.PaymentId.mk?,
    alloc.string.String.new, alloc.string.String.Insts.CoreCmpPartialEqString.eq, bind_tc_ok]
  by_cases h : s = ""
  · simp [h]
  · simp [h]

theorem order_saga_aggregates.payment.new_payment_id.proof.valid :
    order_saga_aggregates.payment.new_payment_id.obligation.valid := by
  intro s
  rw [order_saga_aggregates.payment.new_payment_id.proof.refines, WP.spec_ok]
  simp only [payment_spec.new_payment_id_valid, payment_spec.new_payment_id]
  cases h : OrderSaga.PaymentId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.PaymentId.mk?_isValid h]

theorem order_saga_aggregates.payment.request_authorization.proof.refines :
    order_saga_aggregates.payment.request_authorization.obligation.refines := by
  intro i o a
  simp only [order_saga_aggregates.payment.request_authorization, payment_spec.request_authorization,
    OrderSaga.Payment.requestAuthorization, alloc.string.String.Insts.CoreCloneClone.clone, IScalar.lt_equiv]
  have h1 : (1#i64 : Std.I64).val = 1 := by simp
  rw [h1]
  by_cases h : a.value.val < 1
  · have : ¬ 1 ≤ a.value.val := by omega
    simp [h, this]
  · have : 1 ≤ a.value.val := by omega
    simp [h, this, toRust, eventTo, statusTo, i64_val, u64]
    rfl

theorem order_saga_aggregates.payment.request_authorization.proof.inv_pay_001 :
    order_saga_aggregates.payment.request_authorization.obligation.inv_pay_001 := by
  intro i o a
  rw [order_saga_aggregates.payment.request_authorization.proof.refines, WP.spec_ok]
  simp only [payment_spec.placed_001, payment_spec.request_authorization]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.val with
  | none => rfl
  | some pe =>
    have hp : pe.1.amount = a.value.val ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    have ha := amount_range a.value
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact ha.1) (by rw [hp.1]; exact ha.2)
      (by omega)]
    exact inv_pay_001_of_Inv (requestAuthorization_inv h)

theorem order_saga_aggregates.payment.request_authorization.proof.inv_pay_002 :
    order_saga_aggregates.payment.request_authorization.obligation.inv_pay_002 := by
  intro i o a
  rw [order_saga_aggregates.payment.request_authorization.proof.refines, WP.spec_ok]
  simp only [payment_spec.placed_002, payment_spec.request_authorization]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.val with
  | none => rfl
  | some pe =>
    have hp : pe.1.amount = a.value.val ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    have ha := amount_range a.value
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact ha.1) (by rw [hp.1]; exact ha.2)
      (by omega)]
    exact inv_pay_002_of_Inv (requestAuthorization_inv h)

theorem order_saga_aggregates.payment.request_authorization.proof.inv_pay_003 :
    order_saga_aggregates.payment.request_authorization.obligation.inv_pay_003 := by
  intro i o a
  rw [order_saga_aggregates.payment.request_authorization.proof.refines, WP.spec_ok]
  simp only [payment_spec.placed_003, payment_spec.request_authorization]
  cases h : OrderSaga.Payment.requestAuthorization i.value o.value a.value.val with
  | none => rfl
  | some pe =>
    have hp : pe.1.amount = a.value.val ∧ pe.1.captureCount = 0 := by
      unfold OrderSaga.Payment.requestAuthorization at h; split at h <;> cases h; simp
    have ha := amount_range a.value
    rw [Option.map_some, Option.all_some, ofRust_toRust _ (by rw [hp.1]; exact ha.1) (by rw [hp.1]; exact ha.2)
      (by omega)]
    exact inv_pay_003_of_Inv (requestAuthorization_inv h)

theorem order_saga_aggregates.payment.record_authorization_result.proof.inv_pay_001 :
    order_saga_aggregates.payment.record_authorization_result.obligation.inv_pay_001 := by
  intro p r
  rw [order_saga_aggregates.payment.record_authorization_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.result_keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_authorization_result]
    rw [ofRust_lift (OrderSaga.Payment.recordAuthorizationResult · (resultOf r)) p (recordAuthorizationResult_frame _ _) (recordAuthorizationResult_inv _ _ hq)]
    exact inv_pay_001_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_authorization_result.proof.inv_pay_002 :
    order_saga_aggregates.payment.record_authorization_result.obligation.inv_pay_002 := by
  intro p r
  rw [order_saga_aggregates.payment.record_authorization_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.result_keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_authorization_result]
    rw [ofRust_lift (OrderSaga.Payment.recordAuthorizationResult · (resultOf r)) p (recordAuthorizationResult_frame _ _) (recordAuthorizationResult_inv _ _ hq)]
    exact inv_pay_002_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_authorization_result.proof.inv_pay_003 :
    order_saga_aggregates.payment.record_authorization_result.obligation.inv_pay_003 := by
  intro p r
  rw [order_saga_aggregates.payment.record_authorization_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.result_keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_authorization_result]
    rw [ofRust_lift (OrderSaga.Payment.recordAuthorizationResult · (resultOf r)) p (recordAuthorizationResult_frame _ _) (recordAuthorizationResult_inv _ _ hq)]
    exact inv_pay_003_of_Inv (recordAuthorizationResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_timeout.proof.inv_pay_001 :
    order_saga_aggregates.payment.record_timeout.obligation.inv_pay_001 := by
  intro p
  rw [order_saga_aggregates.payment.record_timeout.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_timeout]
    rw [ofRust_lift (OrderSaga.Payment.recordTimeout ·) p (recordTimeout_frame _) (recordTimeout_inv _ hq)]
    exact inv_pay_001_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_timeout.proof.inv_pay_002 :
    order_saga_aggregates.payment.record_timeout.obligation.inv_pay_002 := by
  intro p
  rw [order_saga_aggregates.payment.record_timeout.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_timeout]
    rw [ofRust_lift (OrderSaga.Payment.recordTimeout ·) p (recordTimeout_frame _) (recordTimeout_inv _ hq)]
    exact inv_pay_002_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_timeout.proof.inv_pay_003 :
    order_saga_aggregates.payment.record_timeout.obligation.inv_pay_003 := by
  intro p
  rw [order_saga_aggregates.payment.record_timeout.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_timeout]
    rw [ofRust_lift (OrderSaga.Payment.recordTimeout ·) p (recordTimeout_frame _) (recordTimeout_inv _ hq)]
    exact inv_pay_003_of_Inv (recordTimeout_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_query_result.proof.inv_pay_001 :
    order_saga_aggregates.payment.record_query_result.obligation.inv_pay_001 := by
  intro p r
  rw [order_saga_aggregates.payment.record_query_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.query_keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_query_result]
    rw [ofRust_lift (OrderSaga.Payment.recordQueryResult · (queryOf r)) p (recordQueryResult_frame _ _) (recordQueryResult_inv _ _ hq)]
    exact inv_pay_001_of_Inv (recordQueryResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_query_result.proof.inv_pay_002 :
    order_saga_aggregates.payment.record_query_result.obligation.inv_pay_002 := by
  intro p r
  rw [order_saga_aggregates.payment.record_query_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.query_keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_query_result]
    rw [ofRust_lift (OrderSaga.Payment.recordQueryResult · (queryOf r)) p (recordQueryResult_frame _ _) (recordQueryResult_inv _ _ hq)]
    exact inv_pay_002_of_Inv (recordQueryResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.record_query_result.proof.inv_pay_003 :
    order_saga_aggregates.payment.record_query_result.obligation.inv_pay_003 := by
  intro p r
  rw [order_saga_aggregates.payment.record_query_result.proof.refines p r, WP.spec_ok]
  simp only [payment_spec.query_keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.record_query_result]
    rw [ofRust_lift (OrderSaga.Payment.recordQueryResult · (queryOf r)) p (recordQueryResult_frame _ _) (recordQueryResult_inv _ _ hq)]
    exact inv_pay_003_of_Inv (recordQueryResult_inv _ _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.capture.proof.inv_pay_001 :
    order_saga_aggregates.payment.capture.obligation.inv_pay_001 := by
  intro p hv0
  rw [order_saga_aggregates.payment.capture.proof.refines p hv0, WP.spec_ok]
  simp only [payment_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.capture]
    rw [ofRust_lift (OrderSaga.Payment.capture ·) p (capture_frame _) (capture_inv _ hq)]
    exact inv_pay_001_of_Inv (capture_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.capture.proof.inv_pay_002 :
    order_saga_aggregates.payment.capture.obligation.inv_pay_002 := by
  intro p hv0
  rw [order_saga_aggregates.payment.capture.proof.refines p hv0, WP.spec_ok]
  simp only [payment_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.capture]
    rw [ofRust_lift (OrderSaga.Payment.capture ·) p (capture_frame _) (capture_inv _ hq)]
    exact inv_pay_002_of_Inv (capture_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.capture.proof.inv_pay_003 :
    order_saga_aggregates.payment.capture.obligation.inv_pay_003 := by
  intro p hv0
  rw [order_saga_aggregates.payment.capture.proof.refines p hv0, WP.spec_ok]
  simp only [payment_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.capture]
    rw [ofRust_lift (OrderSaga.Payment.capture ·) p (capture_frame _) (capture_inv _ hq)]
    exact inv_pay_003_of_Inv (capture_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.void.proof.inv_pay_001 :
    order_saga_aggregates.payment.void.obligation.inv_pay_001 := by
  intro p
  rw [order_saga_aggregates.payment.void.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_001, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.void]
    rw [ofRust_lift (OrderSaga.Payment.void ·) p (void_frame _) (void_inv _ hq)]
    exact inv_pay_001_of_Inv (void_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.void.proof.inv_pay_002 :
    order_saga_aggregates.payment.void.obligation.inv_pay_002 := by
  intro p
  rw [order_saga_aggregates.payment.void.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_002, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.void]
    rw [ofRust_lift (OrderSaga.Payment.void ·) p (void_frame _) (void_inv _ hq)]
    exact inv_pay_002_of_Inv (void_inv _ hq)
  · left; simpa using hv

theorem order_saga_aggregates.payment.void.proof.inv_pay_003 :
    order_saga_aggregates.payment.void.obligation.inv_pay_003 := by
  intro p
  rw [order_saga_aggregates.payment.void.proof.refines p, WP.spec_ok]
  simp only [payment_spec.keeps_003, Bool.or_eq_true, Bool.not_eq_true']
  by_cases hv : valid p = true
  · right
    have hq : Inv (ofRust p) = true := by simpa only [valid] using hv
    simp only [payment_spec.void]
    rw [ofRust_lift (OrderSaga.Payment.void ·) p (void_frame _) (void_inv _ hq)]
    exact inv_pay_003_of_Inv (void_inv _ hq)
  · left; simpa using hv
