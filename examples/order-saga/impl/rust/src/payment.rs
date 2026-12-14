//! The Payment aggregate: one payment per order.

use crate::{Money, OrderId};

/// The `PaymentId` Domain Primitive of `srs.md`: a non-empty payment identifier.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct PaymentId {
    pub(crate) value: String,
}

impl PaymentId {
    /// Returns the underlying string slice.
    pub fn as_str(&self) -> &str {
        &self.value
    }

    /// Returns a reference to the underlying `String`.
    pub fn value(&self) -> &String {
        &self.value
    }
}

/// `PaymentStatus` of srs.md.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum PaymentStatus {
    AuthPending,
    AuthUnknown,
    Authorized,
    Declined,
    Voided,
    Captured,
}

/// A definite answer of the gateway.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum AuthorizationResult {
    Authorized,
    Declined,
}

/// The answer to a status query.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum QueryResult {
    Authorized,
    Declined,
    Unknown,
}

/// The root entity `Payment`.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Payment {
    pub payment_id: PaymentId,
    pub order_id: OrderId,
    pub amount: Money,
    pub status: PaymentStatus,
    pub capture_count: u64,
}

/// The domain events EV-PAY-001 to EV-PAY-006.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub enum PaymentEvent {
    AuthorizationRequested { order_id: OrderId, amount: Money },
    PaymentAuthorized { order_id: OrderId },
    AuthorizationDeclined { order_id: OrderId },
    AuthorizationTimedOut { order_id: OrderId },
    AuthorizationVoided { order_id: OrderId },
    PaymentCaptured { order_id: OrderId, amount: Money },
}

leanfran::lean! {
    #[lean(imports = ["Aeneas", "OrderSaga.PaymentId", "OrderSaga.Payment", "LeanRustGen.Model.order_saga_aggregates.Types"])]
    pub mod payment_spec;
    r#"
    open Aeneas Aeneas.Std OrderSaga.Payment

    abbrev ROrderId := order_saga_aggregates.order.OrderId
    abbrev RPaymentId := order_saga_aggregates.payment.PaymentId
    abbrev RMoney := order_saga_aggregates.order.Money
    abbrev RPayment := order_saga_aggregates.payment.Payment
    abbrev REvent := order_saga_aggregates.payment.PaymentEvent

    def new_payment_id (s : String) : Option RPaymentId :=
      (OrderSaga.PaymentId.mk? s).map fun id => ⟨id.value⟩

    def new_payment_id_valid (_ : String) (r : Option RPaymentId) : Bool :=
      r.all fun id => OrderSaga.PaymentId.isValid ⟨id.value⟩

    /-- An `Int` as Rust's `i64` and a `Nat` as `u64`, wrapping as a release build does. -/
    def i64 (x : Int) : Std.I64 := ⟨BitVec.ofInt 64 x⟩
    def u64 (x : Nat) : Std.U64 := ⟨BitVec.ofNat 64 x⟩

    def statusOf : order_saga_aggregates.payment.PaymentStatus → PaymentStatus
      | .AuthPending => .authPending
      | .AuthUnknown => .authUnknown
      | .Authorized => .authorized
      | .Declined => .declined
      | .Voided => .voided
      | .Captured => .captured

    def statusTo : PaymentStatus → order_saga_aggregates.payment.PaymentStatus
      | .authPending => .AuthPending
      | .authUnknown => .AuthUnknown
      | .authorized => .Authorized
      | .declined => .Declined
      | .voided => .Voided
      | .captured => .Captured

    def resultOf : order_saga_aggregates.payment.AuthorizationResult → AuthorizationResult
      | .Authorized => .authorized
      | .Declined => .declined

    def queryOf : order_saga_aggregates.payment.QueryResult → QueryResult
      | .Authorized => .authorized
      | .Declined => .declined
      | .Unknown => .unknown

    def ofRust (p : RPayment) : Payment String :=
      { paymentId := p.payment_id.value, orderId := p.order_id.value, amount := p.amount.value.val,
        status := statusOf p.status, captureCount := p.capture_count.val }

    def toRust (p : Payment String) : RPayment :=
      { payment_id := ⟨p.paymentId⟩, order_id := ⟨p.orderId⟩, amount := ⟨i64 p.amount⟩,
        status := statusTo p.status, capture_count := u64 p.captureCount }

    def eventTo : PaymentEvent String → REvent
      | .authorizationRequested o a => .AuthorizationRequested ⟨o⟩ ⟨i64 a⟩
      | .paymentAuthorized o => .PaymentAuthorized ⟨o⟩
      | .authorizationDeclined o => .AuthorizationDeclined ⟨o⟩
      | .authorizationTimedOut o => .AuthorizationTimedOut ⟨o⟩
      | .authorizationVoided o => .AuthorizationVoided ⟨o⟩
      | .paymentCaptured o a => .PaymentCaptured ⟨o⟩ ⟨i64 a⟩

    def lift (f : Payment String → Payment String × Option (PaymentEvent String)) (p : RPayment) :
        RPayment × Option REvent :=
      let r := f (ofRust p)
      (toRust r.1, r.2.map eventTo)

    /-- INV-PAY-001 to INV-PAY-003 of a payment. Every ensures assumes them of the input state, and
    capture requires them: they keep the capture count from overflowing. -/
    def valid (p : RPayment) : Bool := Inv (ofRust p)

    def request_authorization (payment_id : RPaymentId) (order_id : ROrderId) (amount : RMoney) : Option (RPayment × REvent) :=
      (requestAuthorization payment_id.value order_id.value amount.value.val).map fun (p, e) => (toRust p, eventTo e)
    def record_authorization_result (p : RPayment) (r : order_saga_aggregates.payment.AuthorizationResult) :
        RPayment × Option REvent := lift (recordAuthorizationResult · (resultOf r)) p
    def record_timeout (p : RPayment) : RPayment × Option REvent := lift (recordTimeout ·) p
    def record_query_result (p : RPayment) (r : order_saga_aggregates.payment.QueryResult) :
        RPayment × Option REvent := lift (recordQueryResult · (queryOf r)) p
    def capture (p : RPayment) : RPayment × Option REvent := lift (OrderSaga.Payment.capture ·) p
    def void (p : RPayment) : RPayment × Option REvent := lift (OrderSaga.Payment.void ·) p

    -- The postconditions: each INV-PAY-* of the next state when the input state meets them all.
    def placed_001 (_ : RPaymentId) (_ : ROrderId) (_ : RMoney) (r : Option (RPayment × REvent)) : Bool := r.all fun x => inv_pay_001 (ofRust x.1)
    def placed_002 (_ : RPaymentId) (_ : ROrderId) (_ : RMoney) (r : Option (RPayment × REvent)) : Bool := r.all fun x => inv_pay_002 (ofRust x.1)
    def placed_003 (_ : RPaymentId) (_ : ROrderId) (_ : RMoney) (r : Option (RPayment × REvent)) : Bool := r.all fun x => inv_pay_003 (ofRust x.1)
    def keeps_001 (s : RPayment) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_001 (ofRust r.1)
    def keeps_002 (s : RPayment) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_002 (ofRust r.1)
    def keeps_003 (s : RPayment) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_003 (ofRust r.1)
    def result_keeps_001 (s : RPayment) (_ : order_saga_aggregates.payment.AuthorizationResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_001 (ofRust r.1)
    def result_keeps_002 (s : RPayment) (_ : order_saga_aggregates.payment.AuthorizationResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_002 (ofRust r.1)
    def result_keeps_003 (s : RPayment) (_ : order_saga_aggregates.payment.AuthorizationResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_003 (ofRust r.1)
    def query_keeps_001 (s : RPayment) (_ : order_saga_aggregates.payment.QueryResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_001 (ofRust r.1)
    def query_keeps_002 (s : RPayment) (_ : order_saga_aggregates.payment.QueryResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_002 (ofRust r.1)
    def query_keeps_003 (s : RPayment) (_ : order_saga_aggregates.payment.QueryResult) (r : RPayment × Option REvent) : Bool := !valid s || inv_pay_003 (ofRust r.1)
    "#
}

/// Smart constructor for `PaymentId` Domain Primitive; rejects the empty string with `None`.
#[leanfran::model(refines = payment_spec::new_payment_id, ensures(valid = payment_spec::new_payment_id_valid))]
pub fn new_payment_id(value: String) -> Option<PaymentId> {
    if value == String::new() {
        None
    } else {
        Some(PaymentId { value })
    }
}

/// `requestAuthorization(orderId, amount)`: a new payment waiting for the gateway, or `None` when the
/// amount is below 1.
#[leanfran::model(refines = payment_spec::request_authorization, strategy = crate::payment::strategies::request_input, ensures(inv_pay_001 = payment_spec::placed_001, inv_pay_002 = payment_spec::placed_002, inv_pay_003 = payment_spec::placed_003))]
pub fn request_authorization(
    payment_id: PaymentId,
    order_id: OrderId,
    amount: Money,
) -> Option<(Payment, PaymentEvent)> {
    if amount.value < 1 {
        return None;
    }
    let e = PaymentEvent::AuthorizationRequested {
        order_id: order_id.clone(),
        amount,
    };
    Some((
        Payment {
            payment_id,
            order_id,
            amount,
            status: PaymentStatus::AuthPending,
            capture_count: 0,
        },
        e,
    ))
}

/// `recordAuthorizationResult(result)`: counts only while the result is not known yet.
#[leanfran::model(refines = payment_spec::record_authorization_result, strategy = crate::payment::strategies::with_result, ensures(inv_pay_001 = payment_spec::result_keeps_001, inv_pay_002 = payment_spec::result_keeps_002, inv_pay_003 = payment_spec::result_keeps_003))]
pub fn record_authorization_result(
    p: Payment,
    r: AuthorizationResult,
) -> (Payment, Option<PaymentEvent>) {
    match p.status {
        PaymentStatus::AuthPending | PaymentStatus::AuthUnknown => match r {
            AuthorizationResult::Authorized => {
                let e = PaymentEvent::PaymentAuthorized {
                    order_id: p.order_id.clone(),
                };
                (
                    Payment {
                        status: PaymentStatus::Authorized,
                        ..p
                    },
                    Some(e),
                )
            }
            AuthorizationResult::Declined => {
                let e = PaymentEvent::AuthorizationDeclined {
                    order_id: p.order_id.clone(),
                };
                (
                    Payment {
                        status: PaymentStatus::Declined,
                        ..p
                    },
                    Some(e),
                )
            }
        },
        _ => (p, None),
    }
}

/// `recordTimeout()`: AUTH_PENDING → AUTH_UNKNOWN.
#[leanfran::model(refines = payment_spec::record_timeout, strategy = crate::payment::strategies::payment, ensures(inv_pay_001 = payment_spec::keeps_001, inv_pay_002 = payment_spec::keeps_002, inv_pay_003 = payment_spec::keeps_003))]
pub fn record_timeout(p: Payment) -> (Payment, Option<PaymentEvent>) {
    match p.status {
        PaymentStatus::AuthPending => {
            let e = PaymentEvent::AuthorizationTimedOut {
                order_id: p.order_id.clone(),
            };
            (
                Payment {
                    status: PaymentStatus::AuthUnknown,
                    ..p
                },
                Some(e),
            )
        }
        _ => (p, None),
    }
}

/// `recordQueryResult(result)`: a definite answer settles a payment whose result is not known yet.
#[leanfran::model(refines = payment_spec::record_query_result, strategy = crate::payment::strategies::with_query, ensures(inv_pay_001 = payment_spec::query_keeps_001, inv_pay_002 = payment_spec::query_keeps_002, inv_pay_003 = payment_spec::query_keeps_003))]
pub fn record_query_result(p: Payment, r: QueryResult) -> (Payment, Option<PaymentEvent>) {
    match p.status {
        PaymentStatus::AuthPending | PaymentStatus::AuthUnknown => match r {
            QueryResult::Authorized => {
                let e = PaymentEvent::PaymentAuthorized {
                    order_id: p.order_id.clone(),
                };
                (
                    Payment {
                        status: PaymentStatus::Authorized,
                        ..p
                    },
                    Some(e),
                )
            }
            QueryResult::Declined => {
                let e = PaymentEvent::AuthorizationDeclined {
                    order_id: p.order_id.clone(),
                };
                (
                    Payment {
                        status: PaymentStatus::Declined,
                        ..p
                    },
                    Some(e),
                )
            }
            QueryResult::Unknown => (p, None),
        },
        _ => (p, None),
    }
}

/// `capture()`: AUTHORIZED → CAPTURED once; a repeated capture answers with the same event.
#[leanfran::model(refines = payment_spec::capture, strategy = crate::payment::strategies::payment, requires = payment_spec::valid, ensures(inv_pay_001 = payment_spec::keeps_001, inv_pay_002 = payment_spec::keeps_002, inv_pay_003 = payment_spec::keeps_003))]
pub fn capture(p: Payment) -> (Payment, Option<PaymentEvent>) {
    match p.status {
        PaymentStatus::Authorized => {
            let e = PaymentEvent::PaymentCaptured {
                order_id: p.order_id.clone(),
                amount: p.amount,
            };
            (
                Payment {
                    status: PaymentStatus::Captured,
                    capture_count: p.capture_count + 1,
                    ..p
                },
                Some(e),
            )
        }
        PaymentStatus::Captured => {
            let e = PaymentEvent::PaymentCaptured {
                order_id: p.order_id.clone(),
                amount: p.amount,
            };
            (p, Some(e))
        }
        _ => (p, None),
    }
}

/// `void()`: AUTHORIZED → VOIDED; a repeated void answers with the same event.
#[leanfran::model(refines = payment_spec::void, strategy = crate::payment::strategies::payment, ensures(inv_pay_001 = payment_spec::keeps_001, inv_pay_002 = payment_spec::keeps_002, inv_pay_003 = payment_spec::keeps_003))]
pub fn void(p: Payment) -> (Payment, Option<PaymentEvent>) {
    match p.status {
        PaymentStatus::Authorized => {
            let e = PaymentEvent::AuthorizationVoided {
                order_id: p.order_id.clone(),
            };
            (
                Payment {
                    status: PaymentStatus::Voided,
                    ..p
                },
                Some(e),
            )
        }
        PaymentStatus::Voided => {
            let e = PaymentEvent::AuthorizationVoided {
                order_id: p.order_id.clone(),
            };
            (p, Some(e))
        }
        _ => (p, None),
    }
}

/// The inputs of the random tests that `cargo test` runs against the Lean specs.
#[cfg(test)]
pub(crate) mod strategies {
    use super::*;
    use leanfran::check::proptest::prelude::*;

    fn status() -> impl Strategy<Value = PaymentStatus> {
        prop_oneof![
            Just(PaymentStatus::AuthPending),
            Just(PaymentStatus::AuthUnknown),
            Just(PaymentStatus::Authorized),
            Just(PaymentStatus::Declined),
            Just(PaymentStatus::Voided),
            Just(PaymentStatus::Captured),
        ]
    }

    pub fn payment() -> impl Strategy<Value = Payment> {
        (0u8..3, status(), -2i64..1000, 0u64..3).prop_map(|(id, status, amount, capture_count)| {
            Payment {
                payment_id: PaymentId {
                    value: format!("p-{id}"),
                },
                order_id: OrderId {
                    value: format!("o-{id}"),
                },
                amount: Money { value: amount },
                status,
                capture_count,
            }
        })
    }

    pub fn request_input() -> impl Strategy<Value = (PaymentId, OrderId, Money)> {
        (0u8..3, -2i64..1000).prop_map(|(id, amount)| {
            (
                PaymentId {
                    value: format!("p-{id}"),
                },
                OrderId {
                    value: format!("o-{id}"),
                },
                Money { value: amount },
            )
        })
    }

    pub fn with_result() -> impl Strategy<Value = (Payment, AuthorizationResult)> {
        (
            payment(),
            prop_oneof![
                Just(AuthorizationResult::Authorized),
                Just(AuthorizationResult::Declined)
            ],
        )
    }

    pub fn with_query() -> impl Strategy<Value = (Payment, QueryResult)> {
        (
            payment(),
            prop_oneof![
                Just(QueryResult::Authorized),
                Just(QueryResult::Declined),
                Just(QueryResult::Unknown)
            ],
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_payment_id_rejects_empty() {
        assert!(new_payment_id(String::new()).is_none());
        assert_eq!(new_payment_id("p-1".into()).unwrap().as_str(), "p-1");
    }

    #[test]
    fn a_payment_is_captured_at_most_once() {
        let p1 = new_payment_id("p-1".into()).unwrap();
        let o1 = crate::new_order_id("o-1".into()).unwrap();
        let m500 = crate::new_money(500).unwrap();
        let (p, _) = request_authorization(p1, o1.clone(), m500).unwrap();
        let (p, e) = record_timeout(p);
        assert_eq!(p.status, PaymentStatus::AuthUnknown);
        assert_eq!(
            e,
            Some(PaymentEvent::AuthorizationTimedOut {
                order_id: o1.clone()
            })
        );
        let (p, _) = record_query_result(p, QueryResult::Authorized);
        let (p, _) = capture(p);
        let (again, e) = capture(p);
        assert_eq!(again.capture_count, 1);
        assert_eq!(
            e,
            Some(PaymentEvent::PaymentCaptured {
                order_id: o1,
                amount: m500
            })
        );
        assert!(request_authorization(
            new_payment_id("p-2".into()).unwrap(),
            crate::new_order_id("o-2".into()).unwrap(),
            crate::new_money(0).unwrap()
        )
        .is_none());
    }
}
