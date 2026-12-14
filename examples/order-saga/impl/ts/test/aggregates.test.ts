import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as inventory from '../src/inventory.ts';
import * as order from '../src/order.ts';
import * as payment from '../src/payment.ts';

function oid(s: string): order.OrderId {
  const id = order.newOrderId(s);
  assert.ok(id !== null);
  return id;
}

function cid(s: string): order.CustomerId {
  const id = order.newCustomerId(s);
  assert.ok(id !== null);
  return id;
}

function sku(s: string): order.Sku {
  const v = order.newSku(s);
  assert.ok(v !== null);
  return v;
}

function qty(n: bigint): order.Quantity {
  const v = order.newQuantity(n);
  assert.ok(v !== null);
  return v;
}

function money(n: bigint): order.Money {
  const v = order.newMoney(n);
  assert.ok(v !== null);
  return v;
}

test('domain primitive smart constructors reject invalid values across all aggregates', () => {
  assert.equal(order.newOrderId(''), null);
  assert.equal(payment.newOrderId(''), null);
  assert.equal(inventory.newOrderId(''), null);
  assert.deepEqual(order.newOrderId('o-1'), { value: 'o-1' });

  assert.equal(order.newCustomerId(''), null);
  assert.deepEqual(order.newCustomerId('c-1'), { value: 'c-1' });

  assert.equal(order.newSku(''), null);
  assert.equal(inventory.newSku(''), null);
  assert.deepEqual(order.newSku('sku-1'), { value: 'sku-1' });

  assert.equal(payment.newPaymentId(''), null);
  assert.deepEqual(payment.newPaymentId('p-1'), { value: 'p-1' });

  assert.equal(order.newQuantity(0n), null);
  assert.equal(inventory.newQuantity(0n), null);
  assert.deepEqual(order.newQuantity(1n), { value: 1n });

  assert.equal(order.newMoney(-1n), null);
  assert.equal(payment.newMoney(-1n), null);
  assert.deepEqual(order.newMoney(0n), { value: 0n });
});

test('an order is placed, reserved, authorized, confirmed and captured', () => {
  const o1 = oid('o-1');
  const placed = order.place(o1, cid('c-1'), sku('sku-1'), qty(2n), money(500n));
  assert.ok(placed !== null);
  let [o] = placed;
  assert.equal(o.status, 'RESERVING');
  [o] = order.recordReservationResult(o, 'held');
  assert.equal(o.status, 'AUTHORIZING');
  [o] = order.recordAuthorizationResult(o, 'authorized');
  assert.equal(o.status, 'AUTHORIZED');
  const [confirmed, event] = order.confirm(o);
  assert.deepEqual(event, { ctor: 'orderConfirmed', orderId: o1, amount: { value: 500n } });
  [o] = order.recordCaptured(confirmed);
  assert.equal(o.authorizationStep, 'CAPTURED');
  const [after, rejected] = order.requestCancel(o);
  assert.equal(after, o);
  assert.deepEqual(rejected, { ctor: 'cancellationRejected', orderId: o1, reason: 'CONFIRMED' });
});

test('a cancel request on an authorized order compensates it', () => {
  const o2 = oid('o-2');
  let [o] = order.place(o2, cid('c-1'), sku('sku-1'), qty(1n), money(100n))!;
  [o] = order.recordReservationResult(o, 'held');
  [o] = order.recordAuthorizationResult(o, 'authorized');
  [o] = order.requestCancel(o);
  assert.equal(o.status, 'COMPENSATING');
  assert.equal(o.authorizationStep, 'VOID_REQUESTED');
  [o] = order.recordVoided(o);
  const [done, e] = order.recordReleased(o);
  assert.equal(done.status, 'CANCELLED');
  assert.deepEqual(e, { ctor: 'orderCancelled', orderId: o2 });
});

test('the TypeScript functions agree with the Lean specs on an order and a payment', () => {
  const o3 = oid('o-3');
  const [o] = order.place(o3, cid('c-1'), sku('sku-1'), qty(1n), money(100n))!;
  for (const r of ['held', 'rejected'] as const) {
    assert.deepEqual(
      order.recordReservationResult(o, r),
      order.spec.recordReservationResultSpec(o, r),
    );
  }
  const [p] = payment.requestAuthorization(
    payment.newPaymentId('p-1')!,
    payment.newOrderId('o-3')!,
    payment.newMoney(100n)!,
  )!;
  assert.deepEqual(payment.recordTimeout(p), payment.spec.recordTimeoutSpec(p));
  assert.equal(order.place(oid('o-4'), cid('c-1'), sku('sku-1'), { value: 0n }, money(100n)), null);
  assert.equal(order.place(oid('o-5'), cid('c-1'), sku('sku-1'), qty(1n), money(0n)), null);
});

test('a payment is captured at most once', () => {
  const o1 = payment.newOrderId('o-1')!;
  let [p] = payment.requestAuthorization(
    payment.newPaymentId('p-1')!,
    o1,
    payment.newMoney(500n)!,
  )!;
  [p] = payment.recordTimeout(p);
  assert.equal(p.status, 'AUTH_UNKNOWN');
  [p] = payment.recordQueryResult(p, 'authorized');
  const [captured] = payment.capture(p);
  const [again, event] = payment.capture(captured);
  assert.equal(again.captureCount, 1n);
  assert.deepEqual(event, { ctor: 'paymentCaptured', orderId: o1, amount: { value: 500n } });
  assert.equal(
    payment.requestAuthorization(
      payment.newPaymentId('p-2')!,
      payment.newOrderId('o-2')!,
      payment.newMoney(0n)!,
    ),
    null,
  );
});

test('the inventory does not oversell and reserves idempotently', () => {
  const o1 = inventory.newOrderId('o-1')!;
  const o2 = inventory.newOrderId('o-2')!;
  const o3 = inventory.newOrderId('o-3')!;
  const s1 = inventory.newSku('sku-1')!;
  const q2 = inventory.newQuantity(2n)!;
  const q3 = inventory.newQuantity(3n)!;
  let inv: inventory.spec.InventoryTs = { sku: s1, onHand: 3n, reservations: [] };
  [inv] = inventory.reserve(inv, o1, q2);
  const [same, repeated] = inventory.reserve(inv, o1, q2);
  assert.equal(same, inv);
  assert.deepEqual(repeated, { ctor: 'stockReserved', sku: s1, orderId: o1, quantity: q2 });
  const [rejected, e] = inventory.reserve(inv, o2, q2);
  assert.deepEqual(e, { ctor: 'stockReservationRejected', sku: s1, orderId: o2 });
  assert.equal(inventory.heldQuantity(rejected.reservations), 2n);
  [inv] = inventory.release(rejected, o1);
  assert.equal(inventory.heldQuantity(inv.reservations), 0n);
  [inv] = inventory.reserve(inv, o3, q3);
  assert.equal(inventory.heldQuantity(inv.reservations), 3n);
});
