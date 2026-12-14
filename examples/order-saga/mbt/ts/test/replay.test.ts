// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Replays the trace set (../../trace-set.json, generated into ../../traces by
// ../../scripts/gen-traces.ts) against the TypeScript shell. After every step the abstract state of
// the shell must equal the model state of the trace.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type Plain,
  type Trace,
  canon,
  loadManifest,
  loadTraceSet,
  readTrace,
  sortedByCanon,
  summarize,
  traceFiles,
} from '../itf.ts';
import { type Msg, type MsgKind, type Outcome, Shell, msg } from '../shell.ts';

// The instance of the model (module order_saga_mbt).
const ORDERS = ['o1', 'o2', 'o3'];
const SKU_OF: Record<string, string> = { o1: 'A', o2: 'A', o3: 'A' };
const STOCK: Record<string, number> = { A: 2 };

const newShell = (): Shell => new Shell(STOCK, SKU_OF);

// --- Shell → abstract state (the model's `world`) ---

const STATUS: Record<string, string> = {
  RESERVING: 'Reserving',
  AUTHORIZING: 'Authorizing',
  AUTHORIZED: 'Authorized',
  CONFIRMED: 'Confirmed',
  COMPENSATING: 'Compensating',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
};
const RESERVATION_STEP: Record<string, string> = {
  REQUESTED: 'RsRequested',
  HELD: 'RsHeld',
  REJECTED: 'RsRejected',
  RELEASE_REQUESTED: 'RsReleaseRequested',
  RELEASED: 'RsReleased',
};
const AUTHORIZATION_STEP: Record<string, string> = {
  NOT_REQUESTED: 'AzNotRequested',
  REQUESTED: 'AzRequested',
  UNKNOWN: 'AzUnknown',
  AUTHORIZED: 'AzAuthorized',
  DECLINED: 'AzDeclined',
  VOID_REQUESTED: 'AzVoidRequested',
  VOIDED: 'AzVoided',
  CAPTURE_REQUESTED: 'AzCaptureRequested',
  CAPTURED: 'AzCaptured',
};
const FAILURE: Record<string, string> = {
  NONE: 'NoFailure',
  OUT_OF_STOCK: 'OutOfStock',
  AUTHORIZATION_DECLINED: 'AuthorizationDeclined',
};
const RESERVATION: Record<string, string> = {
  HELD: 'Held',
  REJECTED: 'Rejected',
  RELEASED: 'Released',
};
const PAYMENT: Record<string, string> = {
  AUTH_PENDING: 'AuthPending',
  AUTH_UNKNOWN: 'AuthUnknown',
  AUTHORIZED: 'PayAuthorized',
  DECLINED: 'PayDeclined',
  VOIDED: 'PayVoided',
  CAPTURED: 'PayCaptured',
};
const OUTCOME: Record<Outcome, string> = {
  None: 'NoOutcome',
  Held: 'OutHeld',
  Rejected: 'OutRejected',
  Authorized: 'OutAuthorized',
  Declined: 'OutDeclined',
  Unknown: 'OutUnknown',
};
const OUTCOME_OF = Object.fromEntries(Object.entries(OUTCOME).map(([k, v]) => [v, k])) as Record<
  string,
  Outcome
>;

function abstractOrder(s: Shell, id: string): Plain {
  const o = s.order(id);
  if (o === undefined) {
    return {
      status: 'Unplaced',
      cancelRequested: false,
      reservationStep: 'RsNone',
      authorizationStep: 'AzNotRequested',
      failureReason: 'NoFailure',
      quantity: 0,
    };
  }
  return {
    status: STATUS[o.status],
    cancelRequested: o.cancelRequested,
    reservationStep: RESERVATION_STEP[o.reservationStep],
    authorizationStep: AUTHORIZATION_STEP[o.authorizationStep],
    failureReason: FAILURE[o.failureReason],
    quantity: Number(o.quantity.value),
  };
}

function abstractInventory(s: Shell, sku: string): Plain {
  const inv = s.inventory(sku)!;
  const reservations: { [id: string]: Plain } = {};
  for (const id of ORDERS) {
    const r = inv.reservations.find((x) => x.orderId.value === id);
    reservations[id] = r
      ? { status: RESERVATION[r.status], quantity: Number(r.quantity.value) }
      : { status: 'NoRecord', quantity: 0 };
  }
  return { onHand: Number(inv.onHand), reservations };
}

function abstractPayment(s: Shell, id: string): Plain {
  const p = s.payment(id);
  return p
    ? { status: PAYMENT[p.status], captureCount: Number(p.captureCount) }
    : { status: 'NoPayment', captureCount: 0 };
}

const abstractMsg = (m: Msg): Plain => ({
  kind: `M${m.kind}`,
  order: m.order,
  outcome: OUTCOME[m.outcome],
  quantity: m.quantity,
});

function abstractWorld(s: Shell): Plain {
  const byOrder = (f: (id: string) => Plain): { [id: string]: Plain } =>
    Object.fromEntries(ORDERS.map((id) => [id, f(id)]));
  return {
    orders: byOrder((id) => abstractOrder(s, id)),
    inventory: Object.fromEntries(
      Object.keys(STOCK).map((sku) => [sku, abstractInventory(s, sku)]),
    ),
    payments: byOrder((id) => abstractPayment(s, id)),
    gateway: byOrder((id) => s.gateway.decision(id) ?? 'Undecided'),
    network: sortedByCanon(s.sent().map(abstractMsg)),
  };
}

// --- The driver ---

type Picks = { [name: string]: Plain };

/** Delivers a message that the model says was sent: it must be on the shell's bus too. */
function deliver(s: Shell, m: Msg): void {
  assert.ok(s.hasSent(m), `${JSON.stringify(m)} was not sent by the shell`);
  s.deliver(m);
}

function concreteMsg(p: Plain): Msg {
  const m = p as { kind: string; order: string; outcome: string; quantity: number };
  return msg(m.kind.slice(1) as MsgKind, m.order, OUTCOME_OF[m.outcome], m.quantity);
}

/** Performs one step of a trace on the shell. Returns the shell to use from now on. */
function perform(s: Shell, action: string, p: Picks): Shell {
  const id = p.id as string;
  const command = (kind: MsgKind): void => deliver(s, msg(kind, id));
  switch (action) {
    case 'init':
      return newShell();
    case 'placeOrder':
    case 'placeOnly':
      s.placeOrder(id, p.q as number);
      break;
    case 'cancelOrder':
    case 'lateCancel':
      s.cancelOrder(id);
      break;
    case 'invReserve':
      deliver(s, msg('Reserve', id, 'None', p.q as number));
      break;
    case 'orderOnReservation':
      deliver(s, msg('ReserveResult', id, OUTCOME_OF[p.resOut as string]));
      break;
    case 'payAuthorize':
      command('Authorize');
      break;
    case 'gatewayDecide':
      assert.ok(
        s.gateway.decide(id, p.d as 'Approve' | 'Decline'),
        `the gateway did not decide ${id}`,
      );
      break;
    case 'payRespond':
      s.gatewayResponds(id);
      break;
    case 'payTimeout':
      s.gatewayTimesOut(id);
      break;
    case 'payQuery':
      s.queryGateway(id);
      break;
    case 'orderOnAuthorization':
      deliver(s, msg('AuthResult', id, OUTCOME_OF[p.authOut as string]));
      break;
    case 'orderConfirm':
      command('Confirm');
      break;
    case 'payCapture':
      command('Capture');
      break;
    case 'orderOnCaptured':
      command('Captured');
      break;
    case 'payVoid':
      command('Void');
      break;
    case 'orderOnVoided':
      command('Voided');
      break;
    case 'invRelease':
      command('Release');
      break;
    case 'orderOnReleased':
      command('Released');
      break;
    case 'idle':
      break;
    case 'redeliver':
      deliver(s, concreteMsg(p.dup));
      break;
    case 'rejectedCancel':
      s.cancelOrder(p.cancelled as string);
      break;
    case 'retry':
      s.retry(p.retried as string);
      break;
    case 'queryBeforeDecision':
      s.queryGateway(p.queried as string);
      break;
    case 'lateTimeout':
      s.gatewayTimesOut(p.timedOut as string);
      break;
    case 'lateAnswer':
      s.gatewayResponds(p.answered as string);
      break;
    default:
      assert.fail(`unknown action ${action}`);
  }
  return s;
}

function replay(trace: Trace): void {
  let shell = newShell();
  trace.states.forEach((state, i) => {
    shell = perform(shell, state.action, state.picks);
    const expected = canon(state.world);
    const actual = canon(abstractWorld(shell));
    if (actual !== expected) {
      assert.deepEqual(
        JSON.parse(actual),
        JSON.parse(expected),
        `${trace.file}: state ${i} after ${state.action} ${canon(state.picks)}`,
      );
    }
  });
}

const set = loadTraceSet();
const manifest = loadManifest();

for (const row of set.rows) {
  test(`trace set row ${row.name}`, () => {
    const summary = summarize(row, set.main);
    assert.equal(
      summary.digest,
      manifest[row.name].digest,
      'traces differ from trace-manifest.json; run scripts/gen-traces.ts',
    );
    for (const file of traceFiles(row)) {
      replay(readTrace(file, set.main));
    }
    console.log(`${row.name}: ${summary.traces} traces, ${summary.states} states replayed`);
  });
}
