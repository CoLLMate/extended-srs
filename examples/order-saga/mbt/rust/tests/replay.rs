// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

//! Replays the trace set of `../trace-set.json` against the Rust shell with quint-connect.
//!
//! quint-connect 0.1.2 cannot read stored traces: it runs `quint run` itself. Each row of the
//! trace set is passed to it as a `RunConfig` with the same arguments that `../scripts/gen-traces.ts`
//! uses for the TypeScript and Go drivers, and the replayed action counts are checked against
//! `../trace-manifest.json`, so that all three languages replay the same traces.
// The enums mirror the Quint variant names, and the nondet picks keep their Quint names.
#![allow(non_snake_case, clippy::enum_variant_names)]

use order_saga_aggregates::{inventory as inv, order as ord, payment as pay};
use order_saga_shell::{Decision, Msg, MsgKind, Outcome, Shell};
use quint_connect::runner::{run_test, Config as RunnerConfig, RunConfig};
use quint_connect::{switch, Config, Driver, Result, State, Step};
use serde::Deserialize;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

// --- The instance of the model (module order_saga_mbt) -------------------------------------

const ORDERS: [&str; 3] = ["o1", "o2", "o3"];
const SKU_OF: [(&str, &str); 3] = [("o1", "A"), ("o2", "A"), ("o3", "A")];
const STOCK: [(&str, i64); 1] = [("A", 2)];

// --- The abstract state: the model's `world` -----------------------------------------------

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum OrderStatus {
    Unplaced,
    Reserving,
    Authorizing,
    Authorized,
    Confirmed,
    Compensating,
    Cancelled,
    Failed,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum ReservationStep {
    RsNone,
    RsRequested,
    RsHeld,
    RsRejected,
    RsReleaseRequested,
    RsReleased,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum AuthorizationStep {
    AzNotRequested,
    AzRequested,
    AzUnknown,
    AzAuthorized,
    AzDeclined,
    AzVoidRequested,
    AzVoided,
    AzCaptureRequested,
    AzCaptured,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum FailureReason {
    NoFailure,
    OutOfStock,
    AuthorizationDeclined,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct MOrder {
    status: OrderStatus,
    cancel_requested: bool,
    reservation_step: ReservationStep,
    authorization_step: AuthorizationStep,
    failure_reason: FailureReason,
    quantity: i64,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum ReservationStatus {
    NoRecord,
    Held,
    Rejected,
    Released,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
struct MReservation {
    status: ReservationStatus,
    quantity: i64,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct MInventory {
    on_hand: i64,
    reservations: BTreeMap<String, MReservation>,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum PaymentStatus {
    NoPayment,
    AuthPending,
    AuthUnknown,
    PayAuthorized,
    PayDeclined,
    PayVoided,
    PayCaptured,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct MPayment {
    status: PaymentStatus,
    capture_count: i64,
}

#[derive(Deserialize, Debug, PartialEq, Eq, Clone, Copy)]
#[serde(tag = "tag")]
enum GatewayDecision {
    Undecided,
    Approve,
    Decline,
}

#[derive(Deserialize, Debug, PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
#[serde(tag = "tag")]
enum MMsgKind {
    MReserve,
    MReserveResult,
    MAuthorize,
    MAuthResult,
    MConfirm,
    MCapture,
    MCaptured,
    MVoid,
    MVoided,
    MRelease,
    MReleased,
}

#[derive(Deserialize, Debug, PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
#[serde(tag = "tag")]
enum MOutcome {
    NoOutcome,
    OutHeld,
    OutRejected,
    OutAuthorized,
    OutDeclined,
    OutUnknown,
}

#[derive(Deserialize, Debug, PartialEq, Eq, PartialOrd, Ord, Clone)]
struct MMsg {
    kind: MMsgKind,
    order: String,
    outcome: MOutcome,
    quantity: i64,
}

#[derive(Deserialize, Debug, PartialEq, Eq)]
struct World {
    orders: BTreeMap<String, MOrder>,
    inventory: BTreeMap<String, MInventory>,
    payments: BTreeMap<String, MPayment>,
    gateway: BTreeMap<String, GatewayDecision>,
    network: BTreeSet<MMsg>,
}

// --- Shell → abstract state ----------------------------------------------------------------

fn abstract_order(o: Option<&ord::Order>) -> MOrder {
    let Some(o) = o else {
        return MOrder {
            status: OrderStatus::Unplaced,
            cancel_requested: false,
            reservation_step: ReservationStep::RsNone,
            authorization_step: AuthorizationStep::AzNotRequested,
            failure_reason: FailureReason::NoFailure,
            quantity: 0,
        };
    };
    MOrder {
        status: match o.status {
            ord::OrderStatus::Reserving => OrderStatus::Reserving,
            ord::OrderStatus::Authorizing => OrderStatus::Authorizing,
            ord::OrderStatus::Authorized => OrderStatus::Authorized,
            ord::OrderStatus::Confirmed => OrderStatus::Confirmed,
            ord::OrderStatus::Compensating => OrderStatus::Compensating,
            ord::OrderStatus::Cancelled => OrderStatus::Cancelled,
            ord::OrderStatus::Failed => OrderStatus::Failed,
        },
        cancel_requested: o.cancel_requested,
        reservation_step: match o.reservation_step {
            ord::ReservationStep::Requested => ReservationStep::RsRequested,
            ord::ReservationStep::Held => ReservationStep::RsHeld,
            ord::ReservationStep::Rejected => ReservationStep::RsRejected,
            ord::ReservationStep::ReleaseRequested => ReservationStep::RsReleaseRequested,
            ord::ReservationStep::Released => ReservationStep::RsReleased,
        },
        authorization_step: match o.authorization_step {
            ord::AuthorizationStep::NotRequested => AuthorizationStep::AzNotRequested,
            ord::AuthorizationStep::Requested => AuthorizationStep::AzRequested,
            ord::AuthorizationStep::Unknown => AuthorizationStep::AzUnknown,
            ord::AuthorizationStep::Authorized => AuthorizationStep::AzAuthorized,
            ord::AuthorizationStep::Declined => AuthorizationStep::AzDeclined,
            ord::AuthorizationStep::VoidRequested => AuthorizationStep::AzVoidRequested,
            ord::AuthorizationStep::Voided => AuthorizationStep::AzVoided,
            ord::AuthorizationStep::CaptureRequested => AuthorizationStep::AzCaptureRequested,
            ord::AuthorizationStep::Captured => AuthorizationStep::AzCaptured,
        },
        failure_reason: match o.failure_reason {
            ord::FailureReason::None => FailureReason::NoFailure,
            ord::FailureReason::OutOfStock => FailureReason::OutOfStock,
            ord::FailureReason::AuthorizationDeclined => FailureReason::AuthorizationDeclined,
        },
        quantity: o.quantity.value(),
    }
}

fn abstract_inventory(i: &inv::Inventory) -> MInventory {
    let reservations = ORDERS
        .iter()
        .map(|id| {
            let r = i.reservations.iter().find(|r| r.order_id.as_str() == *id);
            let m = match r {
                None => MReservation {
                    status: ReservationStatus::NoRecord,
                    quantity: 0,
                },
                Some(r) => MReservation {
                    status: match r.status {
                        inv::ReservationStatus::Held => ReservationStatus::Held,
                        inv::ReservationStatus::Rejected => ReservationStatus::Rejected,
                        inv::ReservationStatus::Released => ReservationStatus::Released,
                    },
                    quantity: r.quantity.value(),
                },
            };
            (id.to_string(), m)
        })
        .collect();
    MInventory {
        on_hand: i.on_hand,
        reservations,
    }
}

fn abstract_payment(p: Option<&pay::Payment>) -> MPayment {
    let Some(p) = p else {
        return MPayment {
            status: PaymentStatus::NoPayment,
            capture_count: 0,
        };
    };
    MPayment {
        status: match p.status {
            pay::PaymentStatus::AuthPending => PaymentStatus::AuthPending,
            pay::PaymentStatus::AuthUnknown => PaymentStatus::AuthUnknown,
            pay::PaymentStatus::Authorized => PaymentStatus::PayAuthorized,
            pay::PaymentStatus::Declined => PaymentStatus::PayDeclined,
            pay::PaymentStatus::Voided => PaymentStatus::PayVoided,
            pay::PaymentStatus::Captured => PaymentStatus::PayCaptured,
        },
        capture_count: p.capture_count as i64,
    }
}

fn abstract_msg(m: &Msg) -> MMsg {
    MMsg {
        kind: match m.kind {
            MsgKind::Reserve => MMsgKind::MReserve,
            MsgKind::ReserveResult => MMsgKind::MReserveResult,
            MsgKind::Authorize => MMsgKind::MAuthorize,
            MsgKind::AuthResult => MMsgKind::MAuthResult,
            MsgKind::Confirm => MMsgKind::MConfirm,
            MsgKind::Capture => MMsgKind::MCapture,
            MsgKind::Captured => MMsgKind::MCaptured,
            MsgKind::Void => MMsgKind::MVoid,
            MsgKind::Voided => MMsgKind::MVoided,
            MsgKind::Release => MMsgKind::MRelease,
            MsgKind::Released => MMsgKind::MReleased,
        },
        order: m.order.clone(),
        outcome: match m.outcome {
            Outcome::None => MOutcome::NoOutcome,
            Outcome::Held => MOutcome::OutHeld,
            Outcome::Rejected => MOutcome::OutRejected,
            Outcome::Authorized => MOutcome::OutAuthorized,
            Outcome::Declined => MOutcome::OutDeclined,
            Outcome::Unknown => MOutcome::OutUnknown,
        },
        quantity: m.quantity,
    }
}

fn concrete_msg(m: &MMsg) -> Msg {
    let kind = match m.kind {
        MMsgKind::MReserve => MsgKind::Reserve,
        MMsgKind::MReserveResult => MsgKind::ReserveResult,
        MMsgKind::MAuthorize => MsgKind::Authorize,
        MMsgKind::MAuthResult => MsgKind::AuthResult,
        MMsgKind::MConfirm => MsgKind::Confirm,
        MMsgKind::MCapture => MsgKind::Capture,
        MMsgKind::MCaptured => MsgKind::Captured,
        MMsgKind::MVoid => MsgKind::Void,
        MMsgKind::MVoided => MsgKind::Voided,
        MMsgKind::MRelease => MsgKind::Release,
        MMsgKind::MReleased => MsgKind::Released,
    };
    let outcome = match m.outcome {
        MOutcome::NoOutcome => Outcome::None,
        MOutcome::OutHeld => Outcome::Held,
        MOutcome::OutRejected => Outcome::Rejected,
        MOutcome::OutAuthorized => Outcome::Authorized,
        MOutcome::OutDeclined => Outcome::Declined,
        MOutcome::OutUnknown => Outcome::Unknown,
    };
    Msg::new(kind, &m.order, outcome, m.quantity)
}

fn abstract_world(s: &Shell) -> World {
    World {
        orders: ORDERS
            .iter()
            .map(|id| (id.to_string(), abstract_order(s.order(id))))
            .collect(),
        inventory: STOCK
            .iter()
            .map(|(sku, _)| {
                (
                    sku.to_string(),
                    abstract_inventory(s.inventory(sku).expect("stocked SKU")),
                )
            })
            .collect(),
        payments: ORDERS
            .iter()
            .map(|id| (id.to_string(), abstract_payment(s.payment(id))))
            .collect(),
        gateway: ORDERS
            .iter()
            .map(|id| {
                let d = match s.gateway.decision(id) {
                    None => GatewayDecision::Undecided,
                    Some(Decision::Approve) => GatewayDecision::Approve,
                    Some(Decision::Decline) => GatewayDecision::Decline,
                };
                (id.to_string(), d)
            })
            .collect(),
        network: s.sent().iter().map(abstract_msg).collect(),
    }
}

// --- The driver ----------------------------------------------------------------------------

type Counts = Rc<RefCell<BTreeMap<String, usize>>>;

struct SagaDriver {
    shell: Shell,
    counts: Counts,
}

impl SagaDriver {
    fn new(counts: Counts) -> Self {
        SagaDriver {
            shell: Shell::new(&STOCK, &SKU_OF),
            counts,
        }
    }

    /// Delivers a message that the model says was sent: it must be on the shell's bus too.
    fn deliver(&mut self, m: Msg) -> Result {
        anyhow::ensure!(
            self.shell.sent().contains(&m),
            "{m:?} was not sent by the shell"
        );
        self.shell.deliver(&m);
        Ok(())
    }

    fn reservation(&mut self, id: String, out: MOutcome) -> Result {
        let o = if out == MOutcome::OutHeld {
            Outcome::Held
        } else {
            Outcome::Rejected
        };
        self.deliver(Msg::new(MsgKind::ReserveResult, &id, o, 0))
    }

    fn authorization(&mut self, id: String, out: MOutcome) -> Result {
        let o = match out {
            MOutcome::OutAuthorized => Outcome::Authorized,
            MOutcome::OutDeclined => Outcome::Declined,
            _ => Outcome::Unknown,
        };
        self.deliver(Msg::new(MsgKind::AuthResult, &id, o, 0))
    }

    fn decide(&mut self, id: String, d: GatewayDecision) -> Result {
        let d = if d == GatewayDecision::Approve {
            Decision::Approve
        } else {
            Decision::Decline
        };
        anyhow::ensure!(
            self.shell.gateway.decide(&id, d),
            "the gateway did not take the decision for {id}"
        );
        Ok(())
    }

    fn command(&mut self, kind: MsgKind, id: String) -> Result {
        self.deliver(Msg::new(kind, &id, Outcome::None, 0))
    }
}

impl Driver for SagaDriver {
    type State = World;

    fn config() -> Config {
        Config {
            state: &["order_saga_mbt::order_saga::world"],
            nondet: &[],
        }
    }

    fn step(&mut self, step: &Step) -> Result {
        *self
            .counts
            .borrow_mut()
            .entry(step.action_taken.clone())
            .or_default() += 1;
        switch!(step {
            init => self.shell = Shell::new(&STOCK, &SKU_OF),
            placeOrder(id: String, q: i64) => { self.shell.place_order(&id, q); },
            placeOnly(id: String, q: i64) => { self.shell.place_order(&id, q); },
            cancelOrder(id: String) => { self.shell.cancel_order(&id); },
            lateCancel(id: String) => { self.shell.cancel_order(&id); },
            invReserve(id: String, q: i64) => self.deliver(Msg::new(MsgKind::Reserve, &id, Outcome::None, q))?,
            orderOnReservation(id: String, resOut: MOutcome) => self.reservation(id, resOut)?,
            payAuthorize(id: String) => self.command(MsgKind::Authorize, id)?,
            gatewayDecide(id: String, d: GatewayDecision) => self.decide(id, d)?,
            payRespond(id: String) => self.shell.gateway_responds(&id),
            payTimeout(id: String) => self.shell.gateway_times_out(&id),
            payQuery(id: String) => self.shell.query_gateway(&id),
            orderOnAuthorization(id: String, authOut: MOutcome) => self.authorization(id, authOut)?,
            orderConfirm(id: String) => self.command(MsgKind::Confirm, id)?,
            payCapture(id: String) => self.command(MsgKind::Capture, id)?,
            orderOnCaptured(id: String) => self.command(MsgKind::Captured, id)?,
            payVoid(id: String) => self.command(MsgKind::Void, id)?,
            orderOnVoided(id: String) => self.command(MsgKind::Voided, id)?,
            invRelease(id: String) => self.command(MsgKind::Release, id)?,
            orderOnReleased(id: String) => self.command(MsgKind::Released, id)?,
            idle => {},
            redeliver(dup: MMsg) => self.deliver(concrete_msg(&dup))?,
            rejectedCancel(cancelled: String) => { self.shell.cancel_order(&cancelled); },
            retry(retried: String) => self.shell.retry(&retried),
            queryBeforeDecision(queried: String) => self.shell.query_gateway(&queried),
            lateTimeout(timedOut: String) => self.shell.gateway_times_out(&timedOut),
            lateAnswer(answered: String) => self.shell.gateway_responds(&answered),
        })
    }
}

impl State<SagaDriver> for World {
    fn from_driver(driver: &SagaDriver) -> Result<Self> {
        Ok(abstract_world(&driver.shell))
    }
}

// --- The trace set -------------------------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Row {
    name: String,
    step: String,
    seed: String,
    samples: usize,
    max_steps: usize,
}

#[derive(Deserialize)]
struct TraceSet {
    spec: String,
    main: String,
    rows: Vec<Row>,
}

#[derive(Deserialize)]
struct RowManifest {
    traces: usize,
    states: usize,
    actions: BTreeMap<String, usize>,
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &str) -> T {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{path}: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{path}: {e}"))
}

#[test]
fn replay_trace_set() {
    let out = std::process::Command::new("quint")
        .arg("--version")
        .output()
        .expect("quint on PATH");
    let version = String::from_utf8_lossy(&out.stdout).trim().to_string();
    assert_eq!(version, "0.35.0", "put mbt/node_modules/.bin first on PATH");

    let set: TraceSet = read_json("../trace-set.json");
    let manifest: BTreeMap<String, RowManifest> = read_json("../trace-manifest.json");
    let mut total_traces = 0;
    let mut total_states = 0;
    for row in &set.rows {
        let counts: Counts = Rc::default();
        let config = RunnerConfig {
            test_name: row.name.clone(),
            gen_config: RunConfig {
                spec: format!("../{}", set.spec),
                main: Some(set.main.clone()),
                init: None,
                step: Some(row.step.clone()),
                max_samples: Some(row.samples),
                max_steps: Some(row.max_steps),
                seed: row.seed.clone(),
            },
        };
        run_test(SagaDriver::new(counts.clone()), config)
            .unwrap_or_else(|e| panic!("{}: {e:?}", row.name));

        let expected = &manifest[&row.name];
        let counts = counts.borrow();
        let states: usize = counts.values().sum();
        assert_eq!(
            counts.get("init").copied().unwrap_or(0),
            expected.traces,
            "{}: traces",
            row.name
        );
        assert_eq!(states, expected.states, "{}: states", row.name);
        assert_eq!(*counts, expected.actions, "{}: actions", row.name);
        println!(
            "{}: {} traces, {} states replayed",
            row.name, expected.traces, states
        );
        total_traces += expected.traces;
        total_states += states;
    }
    println!("total: {total_traces} traces, {total_states} states");
}
