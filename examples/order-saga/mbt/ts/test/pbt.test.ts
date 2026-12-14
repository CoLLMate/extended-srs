// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import * as inventory from '../../../impl/ts/src/inventory.ts';
import * as order from '../../../impl/ts/src/order.ts';
import * as payment from '../../../impl/ts/src/payment.ts';
import { FakeGateway, Shell, msg, type Decision, type MsgKind, type Outcome } from '../shell.ts';

const UNIT_PRICE = 100n;
const NEGATIVE_CONTROL = process.env.PBT_NEGATIVE_CONTROL === '1';

const nonEmptyId = fc.string({ minLength: 1, maxLength: 24 });
const positiveQty = fc.integer({ min: 1, max: 500 });
const nonPositiveQty = fc.integer({ min: -1000, max: 0 });
const decisionArb: fc.Arbitrary<Decision> = fc.constantFrom('Approve', 'Decline');

describe('PBT: Domain Primitives boundary properties (TS)', () => {
  it('string DPs reject empty string and accept any non-empty string', () => {
    assert.equal(order.newOrderId(''), null);
    assert.equal(order.newCustomerId(''), null);
    assert.equal(order.newSku(''), null);
    assert.equal(inventory.newOrderId(''), null);
    assert.equal(inventory.newSku(''), null);
    assert.equal(payment.newPaymentId(''), null);
    assert.equal(payment.newOrderId(''), null);

    fc.assert(
      fc.property(nonEmptyId, (s) => {
        assert.equal(order.newOrderId(s)?.value, s);
        assert.equal(order.newCustomerId(s)?.value, s);
        assert.equal(order.newSku(s)?.value, s);
        assert.equal(inventory.newOrderId(s)?.value, s);
        assert.equal(inventory.newSku(s)?.value, s);
        assert.equal(payment.newPaymentId(s)?.value, s);
        assert.equal(payment.newOrderId(s)?.value, s);
      }),
      { numRuns: 100 },
    );
  });

  it('Quantity rejects <= 0 and accepts >= 1; Money rejects < 0 and accepts >= 0', () => {
    fc.assert(
      fc.property(nonPositiveQty, (n) => {
        const b = BigInt(n);
        assert.equal(order.newQuantity(b), null);
        assert.equal(inventory.newQuantity(b), null);
        if (n < 0) {
          assert.equal(order.newMoney(b), null);
          assert.equal(payment.newMoney(b), null);
        } else {
          assert.equal(order.newMoney(0n)?.value, 0n);
          assert.equal(payment.newMoney(0n)?.value, 0n);
        }
      }),
      { numRuns: 100 },
    );

    fc.assert(
      fc.property(positiveQty, (n) => {
        const b = BigInt(n);
        assert.equal(order.newQuantity(b)?.value, b);
        assert.equal(order.newMoney(b)?.value, b);
        assert.equal(inventory.newQuantity(b)?.value, b);
        assert.equal(payment.newMoney(b)?.value, b);
      }),
      { numRuns: 100 },
    );
  });
});

describe('PBT: FakeGateway out-of-order and duplicate decision guards (TS)', () => {
  it('rejects decisions before submit and never overwrites an existing decision', () => {
    fc.assert(
      fc.property(nonEmptyId, decisionArb, decisionArb, (key, d1, d2) => {
        const gw = new FakeGateway();
        assert.equal(gw.decide(key, d1), false);
        assert.equal(gw.decision(key), undefined);
        assert.equal(gw.status(key), 'unknown');

        gw.submit(key);
        assert.equal(gw.status(key), 'unknown');
        assert.equal(gw.decide(key, d1), true);
        assert.equal(gw.decision(key), d1);
        assert.equal(gw.status(key), d1 === 'Approve' ? 'authorized' : 'declined');

        assert.equal(gw.decide(key, d2), false);
        assert.equal(gw.decision(key), d1);
        assert.equal(gw.status(key), d1 === 'Approve' ? 'authorized' : 'declined');
      }),
      { numRuns: 100 },
    );
  });
});

describe('PBT: Shell boundary invalid DP and unknown entity guards (TS)', () => {
  it('constructor throws on empty SKU', () => {
    assert.throws(() => new Shell({ '': 5 }, {}));
  });

  it('placeOrder rejects unknown IDs, duplicate IDs, empty IDs/SKUs, and non-positive quantities', () => {
    fc.assert(
      fc.property(nonEmptyId, nonPositiveQty, positiveQty, (unknownId, badQty, goodQty) => {
        const skuOf: Record<string, string> = Object.assign(Object.create(null), {
          o1: 's1',
          '': 's1',
          badSku: '',
        });
        const s = new Shell({ s1: 10 }, skuOf);
        if (unknownId !== 'o1' && unknownId !== 'badSku') {
          assert.equal(s.placeOrder(unknownId, goodQty), false);
          assert.equal(s.order(unknownId), undefined);
        }
        assert.equal(s.placeOrder('', goodQty), false);
        assert.equal(s.placeOrder('badSku', goodQty), false);
        assert.equal(s.placeOrder('o1', badQty), false);
        assert.equal(s.order('o1'), undefined);

        assert.equal(s.placeOrder('o1', goodQty), true);
        assert.equal(s.placeOrder('o1', goodQty), false);
      }),
      { numRuns: 50 },
    );
  });

  it('cancelOrder returns false for unknown order and handles known orders safely', () => {
    fc.assert(
      fc.property(nonEmptyId, (id) => {
        const s = new Shell({ s1: 5 }, { o1: 's1' });
        assert.equal(s.cancelOrder(id), false);
        assert.equal(s.order(id), undefined);
      }),
      { numRuns: 50 },
    );
  });

  it('deliver and gateway handlers ignore unknown entities and invalid DP messages without mutating state', () => {
    const kinds: MsgKind[] = [
      'Reserve',
      'ReserveResult',
      'Authorize',
      'AuthResult',
      'Confirm',
      'Capture',
      'Captured',
      'Void',
      'Voided',
      'Release',
      'Released',
    ];
    const outcomes: Outcome[] = ['None', 'Held', 'Rejected', 'Authorized', 'Declined', 'Unknown'];

    fc.assert(
      fc.property(
        fc.constantFrom(...kinds),
        fc.constantFrom(...outcomes),
        nonPositiveQty,
        (kind, outcome, badQty) => {
          const s = new Shell({ s1: 5 }, { o1: 's1', '': 's1', ghost: 'missing-sku' });
          // Unknown order/payment/sku messages
          s.deliver(msg(kind, 'unknown', outcome, 1));
          s.deliver(msg(kind, 'ghost', outcome, 1));
          // Invalid DP messages on known SKU
          s.deliver(msg('Reserve', '', 'None', 1));
          s.deliver(msg('Reserve', 'o1', 'None', badQty));
          s.deliver(msg('Release', '', 'None', 0));
          // Gateway calls without payment or decision
          s.gatewayResponds('unknown');
          s.gatewayTimesOut('unknown');
          s.queryGateway('unknown');
          s.retry('unknown');

          assert.equal(s.order('unknown'), undefined);
          assert.equal(s.payment('unknown'), undefined);
          assert.equal(s.inventory('s1')?.reservations.length, 0);
          assert.equal(s.sent().length, 0);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('PBT: Monetary calculation and INV-ORD-001 / INV-PAY-001 (TS)', () => {
  it('order.amount equals quantity * UNIT_PRICE and propagates to payment.amount', () => {
    fc.assert(
      fc.property(positiveQty, (qty) => {
        const s = new Shell({ s1: qty + 10 }, { o1: 's1' });
        assert.equal(s.placeOrder('o1', qty), true);
        const o = s.order('o1');
        assert.ok(o);
        const expectedAmount = NEGATIVE_CONTROL
          ? BigInt(qty) + UNIT_PRICE
          : BigInt(qty) * UNIT_PRICE;
        assert.equal(o.quantity.value, BigInt(qty));
        assert.equal(o.amount.value, expectedAmount);
        assert.ok(o.amount.value > 0n);

        // Drive to Authorize and verify payment carries the exact same amount
        s.deliver(msg('Reserve', 'o1', 'None', qty));
        s.deliver(msg('ReserveResult', 'o1', 'Held'));
        s.deliver(msg('Authorize', 'o1'));
        const p = s.payment('o1');
        assert.ok(p);
        assert.equal(p.amount.value, o.amount.value);
        assert.equal(p.amount.value, expectedAmount);

        // Duplicate Authorize is ignored
        s.deliver(msg('Authorize', 'o1'));
        assert.equal(s.payment('o1')?.amount.value, expectedAmount);
      }),
      { numRuns: 100 },
    );
  });
});

describe('PBT: Stateful random command sequences verify SAF-001..004 and INV-* (TS)', () => {
  type Step =
    | { kind: 'place'; order: string; qty: number }
    | { kind: 'cancel'; order: string }
    | { kind: 'deliver'; idx: number }
    | { kind: 'decide'; order: string; decision: Decision }
    | { kind: 'respond'; order: string }
    | { kind: 'timeout'; order: string }
    | { kind: 'query'; order: string }
    | { kind: 'retry'; order: string };

  const orderIdArb = fc.constantFrom('o1', 'o2');
  const stepArb: fc.Arbitrary<Step> = fc.oneof(
    fc.record({
      kind: fc.constant('place' as const),
      order: orderIdArb,
      qty: fc.integer({ min: 1, max: 4 }),
    }),
    fc.record({ kind: fc.constant('cancel' as const), order: orderIdArb }),
    fc.record({ kind: fc.constant('deliver' as const), idx: fc.integer({ min: 0, max: 20 }) }),
    fc.record({ kind: fc.constant('decide' as const), order: orderIdArb, decision: decisionArb }),
    fc.record({ kind: fc.constant('respond' as const), order: orderIdArb }),
    fc.record({ kind: fc.constant('timeout' as const), order: orderIdArb }),
    fc.record({ kind: fc.constant('query' as const), order: orderIdArb }),
    fc.record({ kind: fc.constant('retry' as const), order: orderIdArb }),
  );

  it('maintains SAF-001..004 and aggregate invariants across arbitrary schedules', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.array(stepArb, { minLength: 1, maxLength: 35 }),
        (stock, steps) => {
          const s = new Shell({ s1: stock }, { o1: 's1', o2: 's1' });

          for (const step of steps) {
            switch (step.kind) {
              case 'place':
                s.placeOrder(step.order, step.qty);
                break;
              case 'cancel':
                s.cancelOrder(step.order);
                break;
              case 'deliver': {
                const sent = s.sent();
                if (sent.length > 0) {
                  s.deliver(sent[step.idx % sent.length]);
                }
                break;
              }
              case 'decide':
                s.gateway.decide(step.order, step.decision);
                break;
              case 'respond':
                s.gatewayResponds(step.order);
                break;
              case 'timeout':
                s.gatewayTimesOut(step.order);
                break;
              case 'query':
                s.queryGateway(step.order);
                break;
              case 'retry':
                s.retry(step.order);
                break;
            }

            // INV-INV-001 & SAF-001: No overselling (only HELD reservations count)
            const inv = s.inventory('s1')!;
            const reserved = inv.reservations
              .filter((r) => r.status === 'HELD')
              .reduce((acc, r) => acc + r.quantity.value, 0n);
            assert.ok(inv.onHand >= 0n);
            assert.ok(
              reserved <= inv.onHand,
              `SAF-001 violated: reserved ${reserved} > onHand ${inv.onHand}`,
            );

            for (const oid of ['o1', 'o2']) {
              const o = s.order(oid);
              const p = s.payment(oid);
              if (o) {
                // INV-ORD-001
                assert.ok(o.quantity.value > 0n);
                assert.equal(o.amount.value, o.quantity.value * UNIT_PRICE);

                // SAF-002: Confirmed order must have held stock and authorized/captured payment
                if (o.status === 'CONFIRMED') {
                  assert.equal(o.reservationStep, 'HELD');
                  assert.ok(p);
                  assert.ok(p.status === 'AUTHORIZED' || p.status === 'CAPTURED');
                }

                // SAF-004: Failed/cancelled order must never have a captured payment
                if (o.status === 'FAILED' || o.status === 'CANCELLED') {
                  assert.notEqual(p?.status, 'CAPTURED');
                }
              }
              if (p) {
                // INV-PAY-001 & SAF-003: Payment matches order amount and gateway decision
                assert.ok(o);
                assert.equal(p.amount.value, o.amount.value);
                if (p.status === 'AUTHORIZED' || p.status === 'CAPTURED') {
                  assert.equal(s.gateway.decision(oid), 'Approve');
                }
                if (p.status === 'DECLINED') {
                  assert.equal(s.gateway.decision(oid), 'Decline');
                }
              }
            }
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
