// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

use std::collections::{BTreeMap, BTreeSet};

use cucumber::{given, then, when, World};
use order_saga_aggregates::{inventory as inv, order as ord, payment as pay};
use order_saga_shell::{Decision, Msg, MsgKind, Outcome, Shell};

#[derive(World)]
struct SagaWorld {
    shell: Shell,
    stock: BTreeMap<String, i64>,
    sku_of: BTreeMap<String, String>,
    gateway_timeout_orders: BTreeSet<String>,
    gateway_decision_after_timeout: BTreeMap<String, Decision>,
    last_cancel_accepted: bool,
    last_duplicate_order_accepted: bool,
    reservations_count_before_dup: usize,
    void_observed_before_release: bool,
}

impl std::fmt::Debug for SagaWorld {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SagaWorld")
            .field("stock", &self.stock)
            .field("last_cancel_accepted", &self.last_cancel_accepted)
            .finish()
    }
}

impl Default for SagaWorld {
    fn default() -> Self {
        let mut stock = BTreeMap::new();
        stock.insert("SKU-A".to_string(), 3);
        let mut sku_of = BTreeMap::new();
        sku_of.insert("O1".to_string(), "SKU-A".to_string());
        sku_of.insert("O2".to_string(), "SKU-A".to_string());
        let shell = build_shell(&stock, &sku_of);
        Self {
            shell,
            stock,
            sku_of,
            gateway_timeout_orders: BTreeSet::new(),
            gateway_decision_after_timeout: BTreeMap::new(),
            last_cancel_accepted: false,
            last_duplicate_order_accepted: false,
            reservations_count_before_dup: 0,
            void_observed_before_release: false,
        }
    }
}

fn build_shell(stock: &BTreeMap<String, i64>, sku_of: &BTreeMap<String, String>) -> Shell {
    let stock_vec: Vec<(&str, i64)> = stock.iter().map(|(k, v)| (k.as_str(), *v)).collect();
    let sku_vec: Vec<(&str, &str)> = sku_of
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_str()))
        .collect();
    Shell::new(&stock_vec, &sku_vec)
}

impl SagaWorld {
    fn init_shell(&mut self) {
        self.shell = build_shell(&self.stock, &self.sku_of);
    }

    fn reservation_of(&self, order_id: &str) -> Option<&inv::Reservation> {
        let sku = self
            .sku_of
            .get(order_id)
            .map(String::as_str)
            .unwrap_or("SKU-A");
        let inv = self.shell.inventory(sku)?;
        inv.reservations
            .iter()
            .find(|r| r.order_id.as_str() == order_id)
    }

    fn reservation_status(&self, order_id: &str) -> Option<inv::ReservationStatus> {
        self.reservation_of(order_id).map(|r| r.status)
    }

    fn held_total(&self, sku: &str) -> i64 {
        let Some(inv) = self.shell.inventory(sku) else {
            return 0;
        };
        inv.reservations
            .iter()
            .filter(|r| r.status == inv::ReservationStatus::Held)
            .map(|r| r.quantity.value())
            .sum()
    }

    fn drive_until_stable(&mut self, order_id: &str) {
        for _ in 0..16 {
            let Some(o) = self.shell.order(order_id).cloned() else {
                return;
            };
            if o.status == ord::OrderStatus::Confirmed
                && o.authorization_step == ord::AuthorizationStep::Captured
            {
                return;
            }
            if o.status == ord::OrderStatus::Failed || o.status == ord::OrderStatus::Cancelled {
                return;
            }

            let sent: Vec<Msg> = self
                .shell
                .sent()
                .iter()
                .filter(|m| m.order == order_id)
                .cloned()
                .collect();

            let mut progressed = false;
            for m in sent {
                let o_cur = self.shell.order(order_id).cloned().unwrap();
                let pay_status = self.shell.payment(order_id).map(|p| p.status);
                let res_status = self.reservation_status(order_id);

                match m.kind {
                    MsgKind::Reserve if res_status.is_none() => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::ReserveResult if o_cur.status == ord::OrderStatus::Reserving => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Authorize if pay_status.is_none() => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::AuthResult if o_cur.status == ord::OrderStatus::Authorizing => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Confirm if o_cur.status == ord::OrderStatus::Authorized => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Capture if pay_status == Some(pay::PaymentStatus::Authorized) => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Captured
                        if o_cur.authorization_step == ord::AuthorizationStep::CaptureRequested =>
                    {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Void if pay_status == Some(pay::PaymentStatus::Authorized) => {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Voided
                        if o_cur.authorization_step == ord::AuthorizationStep::VoidRequested =>
                    {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Release if res_status == Some(inv::ReservationStatus::Held) => {
                        if pay_status == Some(pay::PaymentStatus::Voided) {
                            self.void_observed_before_release = true;
                        }
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    MsgKind::Released
                        if o_cur.reservation_step == ord::ReservationStep::ReleaseRequested =>
                    {
                        self.shell.deliver(&m);
                        progressed = true;
                    }
                    _ => {}
                }
            }
            if !progressed {
                return;
            }
        }
    }
}

// ============================================================================
// GIVEN
// ============================================================================

#[given(regex = r"^(\S+) の在庫数が (\d+)、引き当て済みの数量が (\d+)$")]
fn given_stock_and_reserved(w: &mut SagaWorld, sku: String, on_hand: i64, reserved: i64) {
    assert_eq!(reserved, 0);
    w.stock.insert(sku, on_hand);
    w.init_shell();
}

#[given(regex = r"^(\S+) の在庫数が (\d+)$")]
fn given_stock(w: &mut SagaWorld, sku: String, on_hand: i64) {
    w.stock.insert(sku, on_hand);
    w.init_shell();
}

#[given(regex = r"^決済代行サービスは (\S+) の与信に成功しているが、応答がタイムアウトする$")]
fn given_gateway_timeout(w: &mut SagaWorld, order_id: String) {
    w.gateway_timeout_orders.insert(order_id.clone());
    w.gateway_decision_after_timeout
        .insert(order_id, Decision::Approve);
}

#[given(regex = r"^注文 (\S+) が CONFIRMED で、決済は CAPTURED$")]
fn given_confirmed_captured(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    assert!(w.shell.gateway.decide(&order_id, Decision::Approve));
    w.shell.gateway_responds(&order_id);
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Confirmed
    );
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::Captured
    );
    w.reservations_count_before_dup = w.shell.inventory("SKU-A").unwrap().reservations.len();
}

#[given(regex = r"^注文 (\S+) が RESERVING で、引き当ての結果はまだ届いていない$")]
fn given_reserving(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Reserving
    );
}

#[given(regex = r"^注文 (\S+) が AUTHORIZING で、与信の結果はまだ届いていない$")]
fn given_authorizing(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Authorizing
    );
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::AuthPending
    );
}

#[given(regex = r"^注文 (\S+) の決済が AUTH_UNKNOWN で、問い合わせ中$")]
fn given_auth_unknown(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    w.shell.gateway_times_out(&order_id);
    w.shell
        .deliver(&Msg::new(MsgKind::AuthResult, &order_id, Outcome::Unknown, 0));
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::AuthUnknown
    );
}

#[given(regex = r"^注文 (\S+) が AUTHORIZED で、確定の操作はまだ行われていない$")]
fn given_authorized(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    assert!(w.shell.gateway.decide(&order_id, Decision::Approve));
    w.shell.gateway_responds(&order_id);
    w.shell.deliver(&Msg::new(
        MsgKind::AuthResult,
        &order_id,
        Outcome::Authorized,
        0,
    ));
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Authorized
    );
}

#[given(regex = r"^注文 (\S+) が CONFIRMED$")]
fn given_confirmed(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    assert!(w.shell.gateway.decide(&order_id, Decision::Approve));
    w.shell.gateway_responds(&order_id);
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Confirmed
    );
}

#[given(regex = r"^注文 (\S+) の cancelRequested が true で、補償中$")]
fn given_compensating(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.place_order(&order_id, 1));
    w.drive_until_stable(&order_id);
    assert!(w.shell.gateway.decide(&order_id, Decision::Approve));
    w.shell.gateway_responds(&order_id);
    w.shell.deliver(&Msg::new(
        MsgKind::AuthResult,
        &order_id,
        Outcome::Authorized,
        0,
    ));
    assert!(w.shell.cancel_order(&order_id));
    let o = w.shell.order(&order_id).unwrap();
    assert_eq!(o.status, ord::OrderStatus::Compensating);
    assert!(o.cancel_requested);
}

// ============================================================================
// WHEN
// ============================================================================

#[when(regex = r"^顧客が注文 (\S+) で (\S+) を (\d+) 個注文する$")]
fn when_place_order(w: &mut SagaWorld, order_id: String, sku: String, qty: i64) {
    w.sku_of.insert(order_id.clone(), sku);
    assert!(w.shell.place_order(&order_id, qty));
    w.drive_until_stable(&order_id);
    if w.gateway_timeout_orders.contains(&order_id) {
        w.shell.gateway_times_out(&order_id);
        w.shell
            .deliver(&Msg::new(MsgKind::AuthResult, &order_id, Outcome::Unknown, 0));
    }
}

#[when(expr = "決済代行サービスが与信に成功する")]
fn when_gateway_approves(w: &mut SagaWorld) {
    assert!(w.shell.gateway.decide("O1", Decision::Approve));
    w.shell.gateway_responds("O1");
    w.drive_until_stable("O1");
}

#[when(expr = "決済代行サービスが与信を断る")]
fn when_gateway_declines(w: &mut SagaWorld) {
    assert!(w.shell.gateway.decide("O1", Decision::Decline));
    w.shell.gateway_responds("O1");
    w.drive_until_stable("O1");
}

#[when(regex = r"^注文 (\S+) と (\S+) が、それぞれ (\S+) を (\d+) 個ずつ同時に注文する$")]
fn when_concurrent_orders(w: &mut SagaWorld, o1: String, o2: String, sku: String, qty: i64) {
    w.sku_of.insert(o1.clone(), sku.clone());
    w.sku_of.insert(o2.clone(), sku);
    assert!(w.shell.place_order(&o1, qty));
    assert!(w.shell.place_order(&o2, qty));
    w.shell
        .deliver(&Msg::new(MsgKind::Reserve, &o1, Outcome::None, qty));
    w.shell
        .deliver(&Msg::new(MsgKind::Reserve, &o2, Outcome::None, qty));
    w.drive_until_stable(&o1);
    w.drive_until_stable(&o2);
}

#[when(regex = r"^注文 (\S+) の注文コマンドが再送される$")]
fn when_duplicate_order(w: &mut SagaWorld, order_id: String) {
    w.last_duplicate_order_accepted = w.shell.place_order(&order_id, 1);
}

#[when(regex = r"^(\S+) の与信成功の通知が重複して届く$")]
fn when_duplicate_auth(w: &mut SagaWorld, order_id: String) {
    w.shell.deliver(&Msg::new(
        MsgKind::AuthResult,
        &order_id,
        Outcome::Authorized,
        0,
    ));
    w.shell
        .deliver(&Msg::new(MsgKind::Capture, &order_id, Outcome::None, 0));
}

#[when(regex = r"^顧客が (\S+) のキャンセルを求める$")]
fn when_cancel_order(w: &mut SagaWorld, order_id: String) {
    w.last_cancel_accepted = w.shell.cancel_order(&order_id);
}

#[when(expr = "その後、引き当ての結果（HELD）が届く")]
fn when_reservation_held_arrives(w: &mut SagaWorld) {
    w.shell
        .deliver(&Msg::new(MsgKind::Reserve, "O1", Outcome::None, 1));
    w.shell
        .deliver(&Msg::new(MsgKind::ReserveResult, "O1", Outcome::Held, 0));
    w.drive_until_stable("O1");
}

#[when(expr = "その後、与信成功の結果が届く")]
fn when_auth_approved_arrives(w: &mut SagaWorld) {
    assert!(w.shell.gateway.decide("O1", Decision::Approve));
    w.shell.gateway_responds("O1");
    w.drive_until_stable("O1");
}

#[when(expr = "その後、与信失敗の結果が届く")]
fn when_auth_declined_arrives(w: &mut SagaWorld) {
    assert!(w.shell.gateway.decide("O1", Decision::Decline));
    w.shell.gateway_responds("O1");
    w.drive_until_stable("O1");
}

#[when(regex = r"^(\S+) のキャンセル要求が再送される$")]
fn when_duplicate_cancel(w: &mut SagaWorld, order_id: String) {
    w.last_cancel_accepted = w.shell.cancel_order(&order_id);
}

// ============================================================================
// THEN
// ============================================================================

#[then(regex = r"^(\S+) は CONFIRMED になる$")]
fn then_confirmed(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Confirmed
    );
}

#[then(regex = r"^(\S+) の引当記録 (\S+) は HELD、数量 (\d+)$")]
fn then_res_held_qty(w: &mut SagaWorld, _sku: String, order_id: String, qty: i64) {
    let r = w.reservation_of(&order_id).expect("reservation expected");
    assert_eq!(r.status, inv::ReservationStatus::Held);
    assert_eq!(r.quantity.value(), qty);
}

#[then(regex = r"^(\S+) の決済は CAPTURED、captureCount は (\d+)$")]
fn then_pay_captured(w: &mut SagaWorld, order_id: String, count: u64) {
    let p = w.shell.payment(&order_id).expect("payment expected");
    assert_eq!(p.status, pay::PaymentStatus::Captured);
    assert_eq!(p.capture_count, count);
}

#[then(regex = r"^(\S+) と (\S+) のうち一方だけが引き当てに成功する$")]
fn then_only_one_held(w: &mut SagaWorld, o1: String, o2: String) {
    let held = [w.reservation_status(&o1), w.reservation_status(&o2)]
        .into_iter()
        .filter(|s| *s == Some(inv::ReservationStatus::Held))
        .count();
    assert_eq!(held, 1);
}

#[then(expr = "もう一方は FAILED（failureReason = OUT_OF_STOCK）になり、決済は作られない")]
fn then_other_failed_oos(w: &mut SagaWorld) {
    let o2 = w.shell.order("O2").unwrap();
    assert_eq!(o2.status, ord::OrderStatus::Failed);
    assert_eq!(o2.failure_reason, ord::FailureReason::OutOfStock);
    assert!(w.shell.payment("O2").is_none());
}

#[then(regex = r"^(\S+) の HELD の数量の合計は (\d+) を超えない（INV-INV-001）$")]
fn then_held_total_le(w: &mut SagaWorld, sku: String, max_held: i64) {
    assert!(w.held_total(&sku) <= max_held);
}

#[then(regex = r"^(\S+) は FAILED（failureReason = AUTHORIZATION_DECLINED）になる$")]
fn then_failed_auth_declined(w: &mut SagaWorld, order_id: String) {
    let o = w.shell.order(&order_id).unwrap();
    assert_eq!(o.status, ord::OrderStatus::Failed);
    assert_eq!(o.failure_reason, ord::FailureReason::AuthorizationDeclined);
}

#[then(regex = r"^(\S+) の引当記録 (\S+) は RELEASED、引き当て済みの数量は (\d+) に戻る$")]
fn then_released_and_held_zero(
    w: &mut SagaWorld,
    sku: String,
    order_id: String,
    expected_held: i64,
) {
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Released)
    );
    assert_eq!(w.held_total(&sku), expected_held);
}

#[then(regex = r"^(\S+) の決済は DECLINED、captureCount は (\d+)$")]
fn then_pay_declined(w: &mut SagaWorld, order_id: String, count: u64) {
    let p = w.shell.payment(&order_id).unwrap();
    assert_eq!(p.status, pay::PaymentStatus::Declined);
    assert_eq!(p.capture_count, count);
}

#[then(regex = r"^(\S+) の決済は AUTH_UNKNOWN になり、システムは決済の状態を問い合わせる$")]
fn then_auth_unknown_and_query(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::AuthUnknown
    );
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Held)
    );
    let dec = w
        .gateway_decision_after_timeout
        .get(&order_id)
        .copied()
        .unwrap_or(Decision::Approve);
    w.shell.gateway.decide(&order_id, dec);
    w.shell.query_gateway(&order_id);
}

#[then(regex = r"^問い合わせで AUTHORIZED に定まり、(\S+) は CONFIRMED になる$")]
fn then_query_resolves_confirmed(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::Authorized
    );
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Confirmed
    );
}

#[then(regex = r"^結果不明の間、(\S+) の引当記録 (\S+) は HELD のまま戻されない（SAF-003）$")]
fn then_held_while_unknown(w: &mut SagaWorld, _sku: String, order_id: String) {
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Held)
    );
}

#[then(expr = "新しい注文・引当記録・決済は作られない")]
fn then_no_new_records(w: &mut SagaWorld) {
    assert!(!w.last_duplicate_order_accepted);
    assert_eq!(
        w.shell.inventory("SKU-A").unwrap().reservations.len(),
        w.reservations_count_before_dup
    );
}

#[then(regex = r"^(\S+) の決済の captureCount は (\d+) のまま（SAF-001）$")]
fn then_capture_count_unchanged(w: &mut SagaWorld, order_id: String, count: u64) {
    assert_eq!(w.shell.payment(&order_id).unwrap().capture_count, count);
}

#[then(regex = r"^キャンセルは受け付けられ、(\S+) の cancelRequested は true になる$")]
fn then_cancel_accepted_flag(w: &mut SagaWorld, order_id: String) {
    assert!(w.last_cancel_accepted);
    assert!(w.shell.order(&order_id).unwrap().cancel_requested);
}

#[then(expr = "与信は依頼されない")]
fn then_no_auth_requested(w: &mut SagaWorld) {
    assert!(w.shell.payment("O1").is_none());
}

#[then(regex = r"^SKU の引当記録 (\S+) は RELEASED になり、(\S+) は CANCELLED になる$")]
fn then_released_and_cancelled(w: &mut SagaWorld, order_id: String, order_id2: String) {
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Released)
    );
    assert_eq!(
        w.shell.order(&order_id2).unwrap().status,
        ord::OrderStatus::Cancelled
    );
}

#[then(regex = r"^(\S+) の決済は VOIDED になり、その後に引当記録 (\S+) が RELEASED になる$")]
fn then_voided_then_released(w: &mut SagaWorld, order_id: String, order_id2: String) {
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::Voided
    );
    assert_eq!(
        w.reservation_status(&order_id2),
        Some(inv::ReservationStatus::Released)
    );
    assert!(w.void_observed_before_release);
}

#[then(regex = r"^(\S+) は CANCELLED になり、決済の captureCount は (\d+)$")]
fn then_cancelled_capture_zero(w: &mut SagaWorld, order_id: String, count: u64) {
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Cancelled
    );
    assert_eq!(w.shell.payment(&order_id).unwrap().capture_count, count);
}

#[then(regex = r"^引当記録 (\S+) が RELEASED になる$")]
fn then_res_released(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Released)
    );
}

#[then(regex = r"^(\S+) は CANCELLED になる（FAILED ではない）$")]
fn then_cancelled_not_failed(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Cancelled
    );
}

#[then(expr = "キャンセルは受け付けられる")]
fn then_cancel_accepted(w: &mut SagaWorld) {
    assert!(w.last_cancel_accepted);
}

#[then(regex = r"^問い合わせで結果が定まるまで、引当記録 (\S+) は HELD のまま$")]
fn then_held_until_resolved(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Held)
    );
}

#[then(regex = r"^結果が定まった後、成功なら与信の取消と引き当ての戻し、失敗なら引き当ての戻しを行い、(\S+) は CANCELLED になる$")]
fn then_resolve_and_compensate(w: &mut SagaWorld, order_id: String) {
    assert!(w.shell.gateway.decide(&order_id, Decision::Approve));
    w.shell.query_gateway(&order_id);
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::Voided
    );
    assert_eq!(
        w.reservation_status(&order_id),
        Some(inv::ReservationStatus::Released)
    );
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Cancelled
    );
}

#[then(regex = r"^(\S+) は記録と同じ操作で COMPENSATING に移り、その後の確定の操作は成功しない$")]
fn then_compensating_and_confirm_fails(w: &mut SagaWorld, order_id: String) {
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Compensating
    );
    w.shell
        .deliver(&Msg::new(MsgKind::Confirm, &order_id, Outcome::None, 0));
    assert_eq!(
        w.shell.order(&order_id).unwrap().status,
        ord::OrderStatus::Compensating
    );
}

#[then(regex = r"^(\S+) の決済は VOIDED、その後に引当記録 (\S+) は RELEASED になり、(\S+) は CANCELLED になる$")]
fn then_voided_released_cancelled(
    w: &mut SagaWorld,
    order_id: String,
    order_id2: String,
    order_id3: String,
) {
    w.drive_until_stable(&order_id);
    assert_eq!(
        w.shell.payment(&order_id).unwrap().status,
        pay::PaymentStatus::Voided
    );
    assert_eq!(
        w.reservation_status(&order_id2),
        Some(inv::ReservationStatus::Released)
    );
    assert!(w.void_observed_before_release);
    assert_eq!(
        w.shell.order(&order_id3).unwrap().status,
        ord::OrderStatus::Cancelled
    );
}

#[then(expr = "キャンセルは拒否される")]
fn then_cancel_rejected(w: &mut SagaWorld) {
    assert!(!w.last_cancel_accepted);
}

#[then(regex = r"^(\S+) は CONFIRMED のままで、cancelRequested は false のまま$")]
fn then_stays_confirmed(w: &mut SagaWorld, order_id: String) {
    let o = w.shell.order(&order_id).unwrap();
    assert_eq!(o.status, ord::OrderStatus::Confirmed);
    assert!(!o.cancel_requested);
}

#[then(expr = "受付済みと応答し、注文の状態は変わらない")]
fn then_dup_cancel_accepted_unchanged(w: &mut SagaWorld) {
    assert!(w.last_cancel_accepted);
    assert_eq!(
        w.shell.order("O1").unwrap().status,
        ord::OrderStatus::Compensating
    );
}

#[then(expr = "与信の取消と引き当ての戻しは、それぞれ 1 回分しか効かない")]
fn then_compensation_idempotent(w: &mut SagaWorld) {
    w.drive_until_stable("O1");
    assert_eq!(
        w.shell.payment("O1").unwrap().status,
        pay::PaymentStatus::Voided
    );
    assert_eq!(
        w.reservation_status("O1"),
        Some(inv::ReservationStatus::Released)
    );
    assert_eq!(
        w.shell.order("O1").unwrap().status,
        ord::OrderStatus::Cancelled
    );
    w.shell
        .deliver(&Msg::new(MsgKind::Void, "O1", Outcome::None, 0));
    w.shell
        .deliver(&Msg::new(MsgKind::Release, "O1", Outcome::None, 0));
    assert_eq!(
        w.shell.payment("O1").unwrap().status,
        pay::PaymentStatus::Voided
    );
    assert_eq!(
        w.reservation_status("O1"),
        Some(inv::ReservationStatus::Released)
    );
}

fn main() {
    futures::executor::block_on(SagaWorld::run("../features"));
}
