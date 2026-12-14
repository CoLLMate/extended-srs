// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

use order_saga_aggregates::{
    inventory as inv, new_customer_id, new_money, new_order_id, new_payment_id, new_quantity,
    new_sku, order as ord, payment as pay,
};
use order_saga_shell::{Decision, Msg, MsgKind, Outcome, Shell};
use proptest::prelude::*;

const UNIT_PRICE: i64 = 100;

fn decision_strategy() -> impl Strategy<Value = Decision> {
    prop_oneof![Just(Decision::Approve), Just(Decision::Decline)]
}

#[derive(Clone, Debug)]
enum Step {
    Place(usize, i64),
    Cancel(usize),
    Deliver(usize),
    Decide(usize, Decision),
    Respond(usize),
    Timeout(usize),
    Query(usize),
    Retry(usize),
}

fn step_strategy() -> impl Strategy<Value = Step> {
    prop_oneof![
        (0usize..2, 1i64..=4).prop_map(|(o, q)| Step::Place(o, q)),
        (0usize..2).prop_map(Step::Cancel),
        (0usize..20).prop_map(Step::Deliver),
        (0usize..2, decision_strategy()).prop_map(|(o, d)| Step::Decide(o, d)),
        (0usize..2).prop_map(Step::Respond),
        (0usize..2).prop_map(Step::Timeout),
        (0usize..2).prop_map(Step::Query),
        (0usize..2).prop_map(Step::Retry),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    #[test]
    fn pbt_domain_primitives_boundary(
        non_empty in ".+",
        bad_qty in -1000i64..=0,
        good_qty in 1i64..=500,
    ) {
        prop_assert!(new_order_id(String::new()).is_none());
        prop_assert!(new_customer_id(String::new()).is_none());
        prop_assert!(new_sku(String::new()).is_none());
        prop_assert!(new_payment_id(String::new()).is_none());

        let oid = new_order_id(non_empty.clone()).unwrap();
        let cid = new_customer_id(non_empty.clone()).unwrap();
        let sku = new_sku(non_empty.clone()).unwrap();
        let pid = new_payment_id(non_empty.clone()).unwrap();
        prop_assert_eq!(oid.as_str(), non_empty.as_str());
        prop_assert_eq!(cid.as_str(), non_empty.as_str());
        prop_assert_eq!(sku.as_str(), non_empty.as_str());
        prop_assert_eq!(pid.as_str(), non_empty.as_str());

        prop_assert!(new_quantity(bad_qty).is_none());
        if bad_qty < 0 {
            prop_assert!(new_money(bad_qty).is_none());
        } else {
            prop_assert_eq!(new_money(0).unwrap().value(), 0);
        }
        prop_assert_eq!(new_quantity(good_qty).unwrap().value(), good_qty);
        prop_assert_eq!(new_money(good_qty).unwrap().value(), good_qty);
    }

    #[test]
    fn pbt_fake_gateway_out_of_order_and_duplicate_guards(
        d1 in decision_strategy(),
        d2 in decision_strategy(),
    ) {
        let mut s = Shell::new(&[("s1", 10)], &[("o1", "s1")]);
        // Decision before submit must be rejected
        prop_assert!(!s.gateway.decide("o1", d1));
        prop_assert_eq!(s.gateway.decision("o1"), None);

        // Trigger submit via Place -> Reserve -> ReserveResult(Held) -> Authorize
        prop_assert!(s.place_order("o1", 1));
        s.deliver(&Msg::new(MsgKind::Reserve, "o1", Outcome::None, 1));
        s.deliver(&Msg::new(MsgKind::ReserveResult, "o1", Outcome::Held, 0));
        s.deliver(&Msg::new(MsgKind::Authorize, "o1", Outcome::None, 0));

        // First decision succeeds; second decision is rejected and never overwrites
        prop_assert!(s.gateway.decide("o1", d1));
        prop_assert_eq!(s.gateway.decision("o1"), Some(d1));
        prop_assert!(!s.gateway.decide("o1", d2));
        prop_assert_eq!(s.gateway.decision("o1"), Some(d1));
    }

    #[test]
    fn pbt_shell_boundary_invalid_dp_and_unknown_entities(
        unknown_id in "[a-z0-9_-]{1,12}".prop_filter("not known", |s| s != "o1" && s != "badSku"),
        bad_qty in -1000i64..=0,
        good_qty in 1i64..=100,
    ) {
        let mut s = Shell::new(
            &[("s1", 10)],
            &[("o1", "s1"), ("", "s1"), ("badSku", ""), ("ghost", "missing-sku")],
        );

        prop_assert!(!s.place_order(&unknown_id, good_qty));
        prop_assert!(!s.place_order("", good_qty));
        prop_assert!(!s.place_order("badSku", good_qty));
        prop_assert!(!s.place_order("o1", bad_qty));
        prop_assert!(!s.cancel_order(&unknown_id));

        s.deliver(&Msg::new(MsgKind::Reserve, "", Outcome::None, 1));
        s.deliver(&Msg::new(MsgKind::Reserve, "o1", Outcome::None, bad_qty));
        s.deliver(&Msg::new(MsgKind::Reserve, "ghost", Outcome::None, 1));
        s.deliver(&Msg::new(MsgKind::Release, "", Outcome::None, 0));
        s.deliver(&Msg::new(MsgKind::Release, "ghost", Outcome::None, 0));
        s.deliver(&Msg::new(MsgKind::Authorize, "unknown", Outcome::None, 0));
        s.deliver(&Msg::new(MsgKind::Capture, "unknown", Outcome::None, 0));
        s.deliver(&Msg::new(MsgKind::Void, "unknown", Outcome::None, 0));
        s.gateway_responds("unknown");
        s.gateway_times_out("unknown");
        s.query_gateway("unknown");
        s.retry("unknown");

        prop_assert!(s.sent().is_empty());

        prop_assert!(s.place_order("o1", good_qty));
        prop_assert!(!s.place_order("o1", good_qty));
        prop_assert!(s.cancel_order("o1"));
    }

    #[test]
    fn pbt_monetary_calculation_and_invariants(qty in 1i64..=500) {
        let mut s = Shell::new(&[("s1", qty + 10)], &[("o1", "s1")]);
        prop_assert!(s.place_order("o1", qty));
        let expected = qty * UNIT_PRICE;
        {
            let o = s.order("o1").expect("order o1");
            prop_assert_eq!(o.quantity.value(), qty);
            prop_assert_eq!(o.amount.value(), expected);
        }

        s.deliver(&Msg::new(MsgKind::Reserve, "o1", Outcome::None, qty));
        s.deliver(&Msg::new(MsgKind::ReserveResult, "o1", Outcome::Held, 0));
        s.deliver(&Msg::new(MsgKind::Authorize, "o1", Outcome::None, 0));
        let p = s.payment("o1").expect("payment o1");
        prop_assert_eq!(p.amount.value(), expected);
    }

    #[test]
    fn pbt_stateful_safety_invariants(
        stock in 0i64..=5,
        steps in prop::collection::vec(step_strategy(), 1..=35),
    ) {
        let order_ids = ["o1", "o2"];
        let mut s = Shell::new(&[("s1", stock)], &[("o1", "s1"), ("o2", "s1")]);

        for step in steps {
            match step {
                Step::Place(i, q) => {
                    s.place_order(order_ids[i], q);
                }
                Step::Cancel(i) => {
                    s.cancel_order(order_ids[i]);
                }
                Step::Deliver(idx) => {
                    let sent: Vec<Msg> = s.sent().iter().cloned().collect();
                    if !sent.is_empty() {
                        s.deliver(&sent[idx % sent.len()]);
                    }
                }
                Step::Decide(i, d) => {
                    s.gateway.decide(order_ids[i], d);
                }
                Step::Respond(i) => s.gateway_responds(order_ids[i]),
                Step::Timeout(i) => s.gateway_times_out(order_ids[i]),
                Step::Query(i) => s.query_gateway(order_ids[i]),
                Step::Retry(i) => s.retry(order_ids[i]),
            }

            // INV-INV-001 & SAF-001
            let inv = s.inventory("s1").expect("s1");
            let reserved: i64 = inv
                .reservations
                .iter()
                .filter(|r| r.status == inv::ReservationStatus::Held)
                .map(|r| r.quantity.value())
                .sum();
            prop_assert!(inv.on_hand >= 0);
            prop_assert!(reserved <= inv.on_hand);

            for id in order_ids {
                let o = s.order(id);
                let p = s.payment(id);
                if let Some(o) = o {
                    prop_assert!(o.quantity.value() > 0);
                    prop_assert_eq!(o.amount.value(), o.quantity.value() * UNIT_PRICE);
                    if o.status == ord::OrderStatus::Confirmed {
                        prop_assert_eq!(o.reservation_step, ord::ReservationStep::Held);
                        let p = p.expect("confirmed order must have payment");
                        prop_assert!(matches!(
                            p.status,
                            pay::PaymentStatus::Authorized | pay::PaymentStatus::Captured
                        ));
                    }
                    if matches!(o.status, ord::OrderStatus::Failed | ord::OrderStatus::Cancelled) {
                        if let Some(p) = p {
                            prop_assert_ne!(p.status, pay::PaymentStatus::Captured);
                        }
                    }
                }
                if let Some(p) = p {
                    let o = o.expect("payment must belong to an order");
                    prop_assert_eq!(p.amount.value(), o.amount.value());
                    if matches!(
                        p.status,
                        pay::PaymentStatus::Authorized | pay::PaymentStatus::Captured
                    ) {
                        prop_assert_eq!(s.gateway.decision(id), Some(Decision::Approve));
                    }
                    if p.status == pay::PaymentStatus::Declined {
                        prop_assert_eq!(s.gateway.decision(id), Some(Decision::Decline));
                    }
                }
            }
        }
    }
}
