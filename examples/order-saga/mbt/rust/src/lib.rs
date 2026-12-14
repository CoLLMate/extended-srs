// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

//! The effectful shell of the order saga around the proven pure cores of `../../impl/rust`.
//!
//! The shell owns what the cores leave out: storage of the aggregates, the saga that turns an
//! order's state into commands (a transactional outbox), at-least-once message delivery, and the
//! payment gateway. Every state change goes through a core function; the shell only loads, calls
//! and stores.
//!
//! The shell does not run by itself. Each entry point is one step that a dispatcher, a timer or a
//! customer would trigger, so that a test can replay a trace of the Quint model step by step.

use order_saga_aggregates::{inventory as inv, order as ord, payment as pay};
use std::collections::{BTreeMap, BTreeSet};

/// The kinds of messages between the aggregates, as in the Quint model.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum MsgKind {
    Reserve,
    ReserveResult,
    Authorize,
    AuthResult,
    Confirm,
    Capture,
    Captured,
    Void,
    Voided,
    Release,
    Released,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Outcome {
    None,
    Held,
    Rejected,
    Authorized,
    Declined,
    Unknown,
}

/// A message on the bus. A command carries the quantity only for a reservation.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Msg {
    pub kind: MsgKind,
    pub order: String,
    pub outcome: Outcome,
    pub quantity: i64,
}

impl Msg {
    pub fn new(kind: MsgKind, order: &str, outcome: Outcome, quantity: i64) -> Self {
        Msg {
            kind,
            order: order.to_string(),
            outcome,
            quantity,
        }
    }

    fn command(kind: MsgKind, order: &str) -> Self {
        Msg::new(kind, order, Outcome::None, 0)
    }
}

/// The decision of the payment gateway for one idempotency key (the order ID).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    Approve,
    Decline,
}

/// A fake payment gateway. It decides once per idempotency key and answers with that decision
/// from then on (ASM-003). The answer to an authorization may come back in time or be lost to a
/// timeout; a status query returns the decision, or unknown while there is none.
#[derive(Default)]
pub struct FakeGateway {
    requested: BTreeSet<String>,
    decisions: BTreeMap<String, Decision>,
}

impl FakeGateway {
    fn submit(&mut self, key: &str) {
        self.requested.insert(key.to_string());
    }

    /// The request reaches the gateway, which decides. A second decision for the same key, or a
    /// decision without a request, is ignored. Returns whether it decided now.
    pub fn decide(&mut self, key: &str, d: Decision) -> bool {
        if !self.requested.contains(key) || self.decisions.contains_key(key) {
            return false;
        }
        self.decisions.insert(key.to_string(), d);
        true
    }

    pub fn decision(&self, key: &str) -> Option<Decision> {
        self.decisions.get(key).copied()
    }

    fn status(&self, key: &str) -> pay::QueryResult {
        match self.decision(key) {
            Some(Decision::Approve) => pay::QueryResult::Authorized,
            Some(Decision::Decline) => pay::QueryResult::Declined,
            None => pay::QueryResult::Unknown,
        }
    }
}

/// The price of one unit. The model has no amounts; the shell needs one for the cores.
const UNIT_PRICE: i64 = 100;

/// The saga: the command an order's state asks for. It is published in the same step as the
/// order change (transactional outbox).
pub fn command_for(o: &ord::Order) -> Option<Msg> {
    use ord::{AuthorizationStep as A, OrderStatus as S, ReservationStep as R};
    let id = o.order_id.as_str();
    match (o.status, o.authorization_step, o.reservation_step) {
        (S::Reserving, _, _) => Some(Msg::new(MsgKind::Reserve, id, Outcome::None, o.quantity.value())),
        (S::Authorizing, A::Requested, _) => Some(Msg::command(MsgKind::Authorize, id)),
        (S::Authorized, _, _) => Some(Msg::command(MsgKind::Confirm, id)),
        (_, A::CaptureRequested, _) => Some(Msg::command(MsgKind::Capture, id)),
        (_, A::VoidRequested, _) => Some(Msg::command(MsgKind::Void, id)),
        (_, _, R::ReleaseRequested) => Some(Msg::command(MsgKind::Release, id)),
        _ => None,
    }
}

pub struct Shell {
    sku_of: BTreeMap<String, String>,
    orders: BTreeMap<String, ord::Order>,
    inventories: BTreeMap<String, inv::Inventory>,
    payments: BTreeMap<String, pay::Payment>,
    pub gateway: FakeGateway,
    /// Every message sent so far. Delivery is at least once: a sent message can be delivered
    /// again at any later time.
    sent: BTreeSet<Msg>,
}

impl Shell {
    pub fn new(stock: &[(&str, i64)], sku_of: &[(&str, &str)]) -> Self {
        Shell {
            sku_of: sku_of
                .iter()
                .map(|(o, s)| (o.to_string(), s.to_string()))
                .collect(),
            orders: BTreeMap::new(),
            inventories: stock
                .iter()
                .map(|(s, n)| {
                    let i = inv::Inventory {
                        sku: order_saga_aggregates::new_sku(s.to_string())
                            .expect("non-empty sku"),
                        on_hand: *n,
                        reservations: Vec::new(),
                    };
                    (s.to_string(), i)
                })
                .collect(),
            payments: BTreeMap::new(),
            gateway: FakeGateway::default(),
            sent: BTreeSet::new(),
        }
    }

    pub fn order(&self, id: &str) -> Option<&ord::Order> {
        self.orders.get(id)
    }

    pub fn inventory(&self, sku: &str) -> Option<&inv::Inventory> {
        self.inventories.get(sku)
    }

    pub fn payment(&self, id: &str) -> Option<&pay::Payment> {
        self.payments.get(id)
    }

    pub fn sent(&self) -> &BTreeSet<Msg> {
        &self.sent
    }

    fn publish(&mut self, m: Msg) {
        self.sent.insert(m);
    }

    fn save_order(&mut self, o: ord::Order) {
        if let Some(c) = command_for(&o) {
            self.publish(c);
        }
        self.orders.insert(o.order_id.as_str().to_string(), o);
    }

    // --- Customer API -------------------------------------------------------------------------

    /// Places an order. A second order with the same ID is ignored. Returns whether it was placed.
    pub fn place_order(&mut self, id: &str, quantity: i64) -> bool {
        if self.orders.contains_key(id) {
            return false;
        }
        let Some(sku) = self.sku_of.get(id).cloned() else {
            return false;
        };
        let customer = format!("c-{id}");
        let Some(oid) = order_saga_aggregates::new_order_id(id.to_string()) else {
            return false;
        };
        let Some(cid) = order_saga_aggregates::new_customer_id(customer) else {
            return false;
        };
        let Some(sku_dp) = order_saga_aggregates::new_sku(sku) else {
            return false;
        };
        let Some(qty) = order_saga_aggregates::new_quantity(quantity) else {
            return false;
        };
        let Some(amt) = order_saga_aggregates::new_money(quantity * UNIT_PRICE) else {
            return false;
        };
        match ord::place(oid, cid, sku_dp, qty, amt) {
            Some((o, _)) => {
                self.save_order(o);
                true
            }
            None => false,
        }
    }

    /// Asks to cancel. Returns whether the order took the request; an unknown order, a confirmed
    /// or failing one rejects it, and a repeated request is taken again without a change.
    pub fn cancel_order(&mut self, id: &str) -> bool {
        let Some(o) = self.orders.get(id).cloned() else {
            return false;
        };
        let (o, e) = ord::request_cancel(o);
        self.save_order(o);
        matches!(e, ord::OrderEvent::CancellationRequested { .. })
    }

    // --- Message delivery ---------------------------------------------------------------------

    /// Delivers a message to the aggregate that handles it. Every handler is idempotent: a
    /// duplicate, or a message that arrives after its stage, changes nothing.
    pub fn deliver(&mut self, m: &Msg) {
        let id = m.order.as_str();
        match m.kind {
            MsgKind::Reserve => self.on_reserve(id, m.quantity),
            MsgKind::Release => self.on_release(id),
            MsgKind::Authorize => self.on_authorize(id),
            MsgKind::Capture => self.with_payment(id, pay::capture),
            MsgKind::Void => self.with_payment(id, pay::void),
            MsgKind::ReserveResult => {
                let r = if m.outcome == Outcome::Held {
                    ord::ReservationResult::Held
                } else {
                    ord::ReservationResult::Rejected
                };
                self.with_order(id, |o| ord::record_reservation_result(o, r))
            }
            MsgKind::AuthResult => {
                let r = match m.outcome {
                    Outcome::Authorized => ord::AuthorizationOutcome::Authorized,
                    Outcome::Declined => ord::AuthorizationOutcome::Declined,
                    _ => ord::AuthorizationOutcome::Unknown,
                };
                self.with_order(id, |o| ord::record_authorization_result(o, r))
            }
            MsgKind::Confirm => self.with_order(id, ord::confirm),
            MsgKind::Captured => self.with_order(id, ord::record_captured),
            MsgKind::Voided => self.with_order(id, ord::record_voided),
            MsgKind::Released => self.with_order(id, ord::record_released),
        }
    }

    fn with_order(
        &mut self,
        id: &str,
        f: impl FnOnce(ord::Order) -> (ord::Order, Option<ord::OrderEvent>),
    ) {
        if let Some(o) = self.orders.get(id).cloned() {
            let (o, _) = f(o);
            self.save_order(o);
        }
    }

    fn sku(&self, id: &str) -> Option<String> {
        self.sku_of.get(id).cloned()
    }

    fn on_reserve(&mut self, id: &str, quantity: i64) {
        let Some(sku) = self.sku(id) else { return };
        let Some(i) = self.inventories.get(&sku).cloned() else {
            return;
        };
        let Some(oid) = order_saga_aggregates::new_order_id(id.to_string()) else {
            return;
        };
        let Some(qty) = order_saga_aggregates::new_quantity(quantity) else {
            return;
        };
        let (i, e) = inv::reserve(i, oid, qty);
        self.inventories.insert(sku, i);
        match e {
            Some(inv::InventoryEvent::StockReserved { .. }) => {
                self.publish(Msg::new(MsgKind::ReserveResult, id, Outcome::Held, 0))
            }
            Some(inv::InventoryEvent::StockReservationRejected { .. }) => {
                self.publish(Msg::new(MsgKind::ReserveResult, id, Outcome::Rejected, 0))
            }
            _ => {}
        }
    }

    fn on_release(&mut self, id: &str) {
        let Some(sku) = self.sku(id) else { return };
        let Some(i) = self.inventories.get(&sku).cloned() else {
            return;
        };
        let Some(oid) = order_saga_aggregates::new_order_id(id.to_string()) else {
            return;
        };
        let (i, e) = inv::release(i, oid);
        self.inventories.insert(sku, i);
        if let Some(inv::InventoryEvent::StockReleased { .. }) = e {
            self.publish(Msg::command(MsgKind::Released, id));
        }
    }

    /// One payment per order: a second authorize command for the same order is ignored. The
    /// command carries the amount of the order; the model's messages leave amounts out.
    fn on_authorize(&mut self, id: &str) {
        if self.payments.contains_key(id) {
            return;
        }
        let Some(amount) = self.orders.get(id).map(|o| o.amount) else {
            return;
        };
        let Some(pid) = order_saga_aggregates::new_payment_id(format!("pay-{id}")) else {
            return;
        };
        let Some(oid) = order_saga_aggregates::new_order_id(id.to_string()) else {
            return;
        };
        if let Some((p, _)) = pay::request_authorization(pid, oid, amount) {
            self.payments.insert(id.to_string(), p);
            self.gateway.submit(id);
        }
    }

    fn with_payment(
        &mut self,
        id: &str,
        f: impl FnOnce(pay::Payment) -> (pay::Payment, Option<pay::PaymentEvent>),
    ) {
        let Some(p) = self.payments.get(id).cloned() else {
            return;
        };
        let (p, e) = f(p);
        self.payments.insert(id.to_string(), p);
        let reply = match e {
            Some(pay::PaymentEvent::PaymentAuthorized { .. }) => {
                Some(Msg::new(MsgKind::AuthResult, id, Outcome::Authorized, 0))
            }
            Some(pay::PaymentEvent::AuthorizationDeclined { .. }) => {
                Some(Msg::new(MsgKind::AuthResult, id, Outcome::Declined, 0))
            }
            Some(pay::PaymentEvent::AuthorizationTimedOut { .. }) => {
                Some(Msg::new(MsgKind::AuthResult, id, Outcome::Unknown, 0))
            }
            Some(pay::PaymentEvent::PaymentCaptured { .. }) => {
                Some(Msg::command(MsgKind::Captured, id))
            }
            Some(pay::PaymentEvent::AuthorizationVoided { .. }) => {
                Some(Msg::command(MsgKind::Voided, id))
            }
            Some(pay::PaymentEvent::AuthorizationRequested { .. }) | None => None,
        };
        if let Some(m) = reply {
            self.publish(m);
        }
    }

    // --- Payment gateway ----------------------------------------------------------------------

    /// The gateway's answer to the authorization comes back in time.
    pub fn gateway_responds(&mut self, id: &str) {
        let r = match self.gateway.decision(id) {
            Some(Decision::Approve) => pay::AuthorizationResult::Authorized,
            Some(Decision::Decline) => pay::AuthorizationResult::Declined,
            None => return,
        };
        self.with_payment(id, |p| pay::record_authorization_result(p, r));
    }

    /// The authorization call times out: the result is unknown.
    pub fn gateway_times_out(&mut self, id: &str) {
        self.with_payment(id, pay::record_timeout);
    }

    /// Asks the gateway for the status of the authorization.
    pub fn query_gateway(&mut self, id: &str) {
        let r = self.gateway.status(id);
        self.with_payment(id, |p| pay::record_query_result(p, r));
    }

    // --- Outbox relay -------------------------------------------------------------------------

    /// Sends the pending command of an order again (at least once).
    pub fn retry(&mut self, id: &str) {
        if let Some(c) = self.orders.get(id).and_then(command_for) {
            self.publish(c);
        }
    }
}
