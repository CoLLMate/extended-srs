// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// The effectful shell of the order saga around the proven pure cores of ../../impl/ts.
//
// The shell owns what the cores leave out: storage of the aggregates, the saga that turns an
// order's state into commands (a transactional outbox), at-least-once message delivery, and the
// payment gateway. Every state change goes through a core function; the shell only loads, calls and
// stores.
//
// The shell does not run by itself. Each entry point is one step that a dispatcher, a timer or a
// customer would trigger, so that a test can replay a trace of the Quint model step by step.
import * as inventory from '../../impl/ts/src/inventory.ts';
import * as order from '../../impl/ts/src/order.ts';
import * as payment from '../../impl/ts/src/payment.ts';

export type Order = NonNullable<ReturnType<typeof order.place>>[0];
export type Inventory = Parameters<typeof inventory.reserve>[0];
export type Payment = NonNullable<ReturnType<typeof payment.requestAuthorization>>[0];
type PaymentEvent = ReturnType<typeof payment.capture>[1];
type QueryResult = Parameters<typeof payment.recordQueryResult>[1];

export type MsgKind =
  | 'Reserve'
  | 'ReserveResult'
  | 'Authorize'
  | 'AuthResult'
  | 'Confirm'
  | 'Capture'
  | 'Captured'
  | 'Void'
  | 'Voided'
  | 'Release'
  | 'Released';

export type Outcome = 'None' | 'Held' | 'Rejected' | 'Authorized' | 'Declined' | 'Unknown';

/** A message on the bus. A command carries the quantity only for a reservation. */
export type Msg = { kind: MsgKind; order: string; outcome: Outcome; quantity: number };

export const msg = (kind: MsgKind, id: string, outcome: Outcome = 'None', quantity = 0): Msg => ({
  kind,
  order: id,
  outcome,
  quantity,
});

const msgKey = (m: Msg): string => `${m.kind}|${m.order}|${m.outcome}|${m.quantity}`;

export type Decision = 'Approve' | 'Decline';

/**
 * A fake payment gateway. It decides once per idempotency key and answers with that decision from
 * then on (ASM-003). The answer to an authorization may come back in time or be lost to a timeout;
 * a status query returns the decision, or unknown while there is none.
 */
export class FakeGateway {
  private readonly requested = new Set<string>();
  private readonly decisions = new Map<string, Decision>();

  submit(key: string): void {
    this.requested.add(key);
  }

  /** The request reaches the gateway, which decides. Returns whether it decided now. */
  decide(key: string, d: Decision): boolean {
    if (!this.requested.has(key) || this.decisions.has(key)) {
      return false;
    }
    this.decisions.set(key, d);
    return true;
  }

  decision(key: string): Decision | undefined {
    return this.decisions.get(key);
  }

  status(key: string): QueryResult {
    const d = this.decisions.get(key);
    if (d === 'Approve') {
      return 'authorized';
    }
    return d === 'Decline' ? 'declined' : 'unknown';
  }
}

/** The price of one unit. The model has no amounts; the shell needs one for the cores. */
const UNIT_PRICE = 100n;

/**
 * The saga: the command an order's state asks for. It is published in the same step as the order
 * change (transactional outbox).
 */
export function commandFor(o: Order): Msg | undefined {
  const id = o.orderId.value;
  if (o.status === 'RESERVING') {
    return msg('Reserve', id, 'None', Number(o.quantity.value));
  }
  if (o.status === 'AUTHORIZING' && o.authorizationStep === 'REQUESTED') {
    return msg('Authorize', id);
  }
  if (o.status === 'AUTHORIZED') {
    return msg('Confirm', id);
  }
  if (o.authorizationStep === 'CAPTURE_REQUESTED') {
    return msg('Capture', id);
  }
  if (o.authorizationStep === 'VOID_REQUESTED') {
    return msg('Void', id);
  }
  if (o.reservationStep === 'RELEASE_REQUESTED') {
    return msg('Release', id);
  }
  return undefined;
}

export class Shell {
  private readonly orders = new Map<string, Order>();
  private readonly inventories = new Map<string, Inventory>();
  private readonly payments = new Map<string, Payment>();
  readonly gateway = new FakeGateway();
  /** Every message sent so far: a sent message can be delivered again at any later time. */
  private readonly sentMessages = new Map<string, Msg>();

  private readonly skuOf: Record<string, string>;

  constructor(stock: Record<string, number>, skuOf: Record<string, string>) {
    this.skuOf = skuOf;
    for (const [sku, onHand] of Object.entries(stock)) {
      const skuDP = inventory.newSku(sku);
      if (skuDP === null) {
        throw new Error(`invalid sku: ${sku}`);
      }
      this.inventories.set(sku, { sku: skuDP, onHand: BigInt(onHand), reservations: [] });
    }
  }

  order(id: string): Order | undefined {
    return this.orders.get(id);
  }

  inventory(sku: string): Inventory | undefined {
    return this.inventories.get(sku);
  }

  payment(id: string): Payment | undefined {
    return this.payments.get(id);
  }

  sent(): Msg[] {
    return [...this.sentMessages.values()];
  }

  hasSent(m: Msg): boolean {
    return this.sentMessages.has(msgKey(m));
  }

  private publish(m: Msg): void {
    this.sentMessages.set(msgKey(m), m);
  }

  private saveOrder(o: Order): void {
    const c = commandFor(o);
    if (c) {
      this.publish(c);
    }
    this.orders.set(o.orderId.value, o);
  }

  // --- Customer API ---

  /** Places an order. A second order with the same ID is ignored. Returns whether it was placed. */
  placeOrder(id: string, quantity: number): boolean {
    const sku = this.skuOf[id];
    if (this.orders.has(id) || sku === undefined) {
      return false;
    }
    const oid = order.newOrderId(id);
    const cid = order.newCustomerId(`c-${id}`);
    const skuDP = order.newSku(sku);
    const q = BigInt(quantity);
    const qty = order.newQuantity(q);
    const amt = order.newMoney(q * UNIT_PRICE);
    if (oid === null || cid === null || skuDP === null || qty === null || amt === null) {
      return false;
    }
    const placed = order.place(oid, cid, skuDP, qty, amt);
    if (placed === null) {
      return false;
    }
    this.saveOrder(placed[0]);
    return true;
  }

  /**
   * Asks to cancel. Returns whether the order took the request; an unknown order, a confirmed or
   * failing one rejects it, and a repeated request is taken again without a change.
   */
  cancelOrder(id: string): boolean {
    const o = this.orders.get(id);
    if (o === undefined) {
      return false;
    }
    const [next, e] = order.requestCancel(o);
    this.saveOrder(next);
    return e.ctor === 'cancellationRequested';
  }

  // --- Message delivery ---

  /**
   * Delivers a message to the aggregate that handles it. Every handler is idempotent: a duplicate,
   * or a message that arrives after its stage, changes nothing.
   */
  deliver(m: Msg): void {
    const id = m.order;
    switch (m.kind) {
      case 'Reserve':
        return this.onReserve(id, m.quantity);
      case 'Release':
        return this.onRelease(id);
      case 'Authorize':
        return this.onAuthorize(id);
      case 'Capture':
        return this.withPayment(id, payment.capture);
      case 'Void':
        return this.withPayment(id, payment.voidAuthorization);
      case 'ReserveResult':
        return this.withOrder(id, (o) =>
          order.recordReservationResult(o, m.outcome === 'Held' ? 'held' : 'rejected'),
        );
      case 'AuthResult': {
        const r = m.outcome === 'Authorized' ? 'authorized' : 'declined';
        return this.withOrder(id, (o) =>
          order.recordAuthorizationResult(o, m.outcome === 'Unknown' ? 'unknown' : r),
        );
      }
      case 'Confirm':
        return this.withOrder(id, order.confirm);
      case 'Captured':
        return this.withOrder(id, order.recordCaptured);
      case 'Voided':
        return this.withOrder(id, order.recordVoided);
      case 'Released':
        return this.withOrder(id, order.recordReleased);
    }
  }

  private withOrder(id: string, f: (o: Order) => [Order, unknown]): void {
    const o = this.orders.get(id);
    if (o !== undefined) {
      this.saveOrder(f(o)[0]);
    }
  }

  private onReserve(id: string, quantity: number): void {
    const sku = this.skuOf[id];
    const inv = this.inventories.get(sku);
    if (inv === undefined) {
      return;
    }
    const oid = inventory.newOrderId(id);
    const qty = inventory.newQuantity(BigInt(quantity));
    if (oid === null || qty === null) {
      return;
    }
    const [next, e] = inventory.reserve(inv, oid, qty);
    this.inventories.set(sku, next);
    if (e?.ctor === 'stockReserved') {
      this.publish(msg('ReserveResult', id, 'Held'));
    } else if (e?.ctor === 'stockReservationRejected') {
      this.publish(msg('ReserveResult', id, 'Rejected'));
    }
  }

  private onRelease(id: string): void {
    const sku = this.skuOf[id];
    const inv = this.inventories.get(sku);
    if (inv === undefined) {
      return;
    }
    const oid = inventory.newOrderId(id);
    if (oid === null) {
      return;
    }
    const [next, e] = inventory.release(inv, oid);
    this.inventories.set(sku, next);
    if (e?.ctor === 'stockReleased') {
      this.publish(msg('Released', id));
    }
  }

  /**
   * One payment per order: a second authorize command for the same order is ignored. The command
   * carries the amount of the order; the model's messages leave amounts out.
   */
  private onAuthorize(id: string): void {
    const o = this.orders.get(id);
    if (this.payments.has(id) || o === undefined) {
      return;
    }
    const pid = payment.newPaymentId(`pay-${id}`);
    const oid = payment.newOrderId(id);
    const amt = payment.newMoney(o.amount.value);
    if (pid === null || oid === null || amt === null) {
      return;
    }
    const requested = payment.requestAuthorization(pid, oid, amt);
    if (requested !== null) {
      this.payments.set(id, requested[0]);
      this.gateway.submit(id);
    }
  }

  private withPayment(id: string, f: (p: Payment) => [Payment, PaymentEvent]): void {
    const p = this.payments.get(id);
    if (p === undefined) {
      return;
    }
    const [next, e] = f(p);
    this.payments.set(id, next);
    const reply = paymentReply(id, e);
    if (reply) {
      this.publish(reply);
    }
  }

  // --- Payment gateway ---

  /** The gateway's answer to the authorization comes back in time. */
  gatewayResponds(id: string): void {
    const d = this.gateway.decision(id);
    if (d === undefined) {
      return;
    }
    const r = d === 'Approve' ? 'authorized' : 'declined';
    this.withPayment(id, (p) => payment.recordAuthorizationResult(p, r));
  }

  /** The authorization call times out: the result is unknown. */
  gatewayTimesOut(id: string): void {
    this.withPayment(id, payment.recordTimeout);
  }

  /** Asks the gateway for the status of the authorization. */
  queryGateway(id: string): void {
    const r = this.gateway.status(id);
    this.withPayment(id, (p) => payment.recordQueryResult(p, r));
  }

  // --- Outbox relay ---

  /** Sends the pending command of an order again (at least once). */
  retry(id: string): void {
    const o = this.orders.get(id);
    const c = o && commandFor(o);
    if (c) {
      this.publish(c);
    }
  }
}

function paymentReply(id: string, e: PaymentEvent): Msg | undefined {
  switch (e?.ctor) {
    case 'paymentAuthorized':
      return msg('AuthResult', id, 'Authorized');
    case 'authorizationDeclined':
      return msg('AuthResult', id, 'Declined');
    case 'authorizationTimedOut':
      return msg('AuthResult', id, 'Unknown');
    case 'paymentCaptured':
      return msg('Captured', id);
    case 'authorizationVoided':
      return msg('Voided', id);
    default:
      return undefined;
  }
}
