// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Counts how often the trace set exercises each scenario the MBT has to cover, from the model
// states of the traces alone (independent of the shells). Exits non-zero if a scenario is never hit.
// `--markdown` prints the table for the README.
import { type Plain, type TraceState, loadTraceSet, readTrace, traceFiles } from '../ts/itf.ts';

type Obj = { [key: string]: Plain };
const obj = (v: Plain): Obj => v as Obj;

const order = (w: Plain, id: string): Obj => obj(obj(obj(w).orders)[id]);
const payment = (w: Plain, id: string): Obj => obj(obj(obj(w).payments)[id]);
const network = (w: Plain): Obj[] => obj(w).network as Obj[];
const orderIds = (w: Plain): string[] => Object.keys(obj(obj(w).orders));

const sentUnknown = (w: Plain, id: string): boolean =>
  network(w).some((m) => m.kind === 'MAuthResult' && m.order === id && m.outcome === 'OutUnknown');

/** The stage an order is in, as the coverage of cancels reads it. */
function stage(o: Obj): string {
  if (o.status === 'Authorizing') {
    return `Authorizing/${String(o.authorizationStep)}`;
  }
  if (o.status === 'Compensating') {
    return o.failureReason === 'NoFailure' ? 'Compensating/cancel' : 'Compensating/failure';
  }
  if (o.cancelRequested === true && o.status !== 'Cancelled') {
    return `${String(o.status)}/cancel requested`;
  }
  return String(o.status);
}

const counts = new Map<string, number>();
const hit = (key: string, n = 1): void => {
  counts.set(key, (counts.get(key) ?? 0) + n);
};

/** Scenarios that must be hit at least once; the rest are reported only. */
const required = [
  'cancel accepted at Reserving',
  'cancel accepted at Authorizing/AzRequested',
  'cancel accepted at Authorizing/AzUnknown',
  'cancel accepted at Authorized',
  'cancel rejected at Unplaced',
  'cancel rejected at Confirmed',
  'cancel rejected at Failed',
  'cancel rejected at Cancelled',
  'cancel rejected at Compensating/failure',
  'cancel rejected: already requested',
  'gateway timeout (result unknown)',
  'status query after unknown',
  'unknown result, then confirmed',
  'unknown result, then cancelled',
  'unknown result, then failed (declined)',
  'gateway declined, order failed',
  'gateway declined after cancel, order cancelled',
  'confirmed and captured',
  'authorization voided after cancel',
  'out of stock, order failed',
  'out of stock after cancel, order cancelled',
  'stock contention (one held, one rejected)',
  'duplicate MReserve',
  'duplicate MReserveResult',
  'duplicate MAuthorize',
  'duplicate MAuthResult',
  'duplicate MConfirm',
  'duplicate MCapture',
  'duplicate MCaptured',
  'duplicate MVoid',
  'duplicate MVoided',
  'duplicate MRelease',
  'duplicate MReleased',
  'outbox retry',
  'status query before the gateway decided',
  'timeout after the payment left AUTH_PENDING',
  'original answer after the payment settled',
];

function countStep(before: Plain, s: TraceState): void {
  const w = s.world;
  const id = typeof s.picks.id === 'string' ? s.picks.id : '';
  switch (s.action) {
    case 'cancelOrder':
    case 'lateCancel':
      hit(`cancel accepted at ${stage(order(before, id))}`);
      break;
    case 'rejectedCancel': {
      const o = order(before, String(s.picks.cancelled));
      hit(
        o.cancelRequested === true && o.status !== 'Cancelled'
          ? 'cancel rejected: already requested'
          : `cancel rejected at ${stage(o)}`,
      );
      break;
    }
    case 'redeliver':
      hit(`duplicate ${String(obj(s.picks.dup).kind)}`);
      break;
    case 'retry':
      hit('outbox retry');
      break;
    case 'queryBeforeDecision':
      hit('status query before the gateway decided');
      break;
    case 'lateTimeout':
      hit('timeout after the payment left AUTH_PENDING');
      break;
    case 'lateAnswer':
      hit('original answer after the payment settled');
      break;
    case 'payTimeout':
      hit('gateway timeout (result unknown)');
      break;
    case 'payQuery':
      hit('status query after unknown');
      break;
    default:
      break;
  }
  for (const oid of orderIds(w)) {
    const was = order(before, oid);
    const now = order(w, oid);
    if (was.status === now.status) {
      continue;
    }
    if (now.status === 'Confirmed' && sentUnknown(w, oid)) {
      hit('unknown result, then confirmed');
    }
    if (now.status === 'Cancelled' && sentUnknown(w, oid)) {
      hit('unknown result, then cancelled');
    }
    if (now.status === 'Failed' && now.failureReason === 'AuthorizationDeclined') {
      hit('gateway declined, order failed');
      if (sentUnknown(w, oid)) {
        hit('unknown result, then failed (declined)');
      }
    }
    if (now.status === 'Failed' && now.failureReason === 'OutOfStock') {
      hit('out of stock, order failed');
    }
    if (now.status === 'Cancelled' && now.authorizationStep === 'AzDeclined') {
      hit('gateway declined after cancel, order cancelled');
    }
    if (now.status === 'Cancelled' && now.reservationStep === 'RsRejected') {
      hit('out of stock after cancel, order cancelled');
    }
  }
  for (const oid of orderIds(w)) {
    if (
      order(w, oid).authorizationStep === 'AzCaptured' &&
      order(before, oid).authorizationStep !== 'AzCaptured'
    ) {
      hit('confirmed and captured');
    }
    if (payment(w, oid).status === 'PayVoided' && payment(before, oid).status !== 'PayVoided') {
      hit('authorization voided after cancel');
    }
  }
  const reservations = Object.values(obj(obj(w).inventory)).flatMap((inv) =>
    Object.values(obj(obj(inv).reservations)).map(obj),
  );
  const contended =
    reservations.some((r) => r.status === 'Held') &&
    reservations.some((r) => r.status === 'Rejected');
  const before2 = Object.values(obj(obj(before).inventory)).flatMap((inv) =>
    Object.values(obj(obj(inv).reservations)).map(obj),
  );
  const wasContended =
    before2.some((r) => r.status === 'Held') && before2.some((r) => r.status === 'Rejected');
  if (contended && !wasContended) {
    hit('stock contention (one held, one rejected)');
  }
}

const set = loadTraceSet();
let traces = 0;
let steps = 0;
for (const row of set.rows) {
  for (const f of traceFiles(row)) {
    const { states } = readTrace(f, set.main);
    traces += 1;
    steps += states.length - 1;
    for (let i = 1; i < states.length; i++) {
      hit(`action ${states[i].action}`);
      countStep(states[i - 1].world, states[i]);
    }
  }
}

const missing = required.filter((k) => !counts.has(k));
const extra = [...counts.keys()].filter((k) => !required.includes(k) && !k.startsWith('action '));
const actions = [...counts.keys()].filter((k) => k.startsWith('action ')).sort();

if (process.argv.includes('--markdown')) {
  console.log(`traces: ${traces}, steps: ${steps}\n`);
  console.log('| scenario | hits |\n|---|---:|');
  for (const k of [...required, ...extra.sort()]) {
    console.log(`| ${k} | ${counts.get(k) ?? 0} |`);
  }
  console.log('\n| action | steps |\n|---|---:|');
  for (const k of actions) {
    console.log(`| \`${k.slice('action '.length)}\` | ${counts.get(k)} |`);
  }
} else {
  console.log(`traces: ${traces}, steps: ${steps}`);
  for (const k of [...required, ...extra.sort(), ...actions]) {
    console.log(`${String(counts.get(k) ?? 0).padStart(6)}  ${k}`);
  }
}
if (missing.length > 0) {
  console.error(`not covered: ${missing.join('; ')}`);
  process.exit(1);
}
