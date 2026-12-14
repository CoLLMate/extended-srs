// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Cucumber.js step definitions driving the real TypeScript Shell (`../../mbt/ts/shell.ts`)
 * and Lean-proved 6-DP cores (`../../impl/ts/src/*`) against the Gherkin `.feature` files
 * auto-generated from `examples/order-saga/srs.md`.
 */

import assert from 'node:assert/strict';
import { Before, Given, When, Then, World, setWorldConstructor } from '@cucumber/cucumber';
import { Shell, msg } from '../../mbt/ts/shell.ts';

class SagaWorld extends World {
  shell!: Shell;
  stock: Record<string, number> = { 'SKU-A': 3 };
  skuOf: Record<string, string> = { O1: 'SKU-A', O2: 'SKU-A' };
  gatewayTimeoutOrders = new Set<string>();
  gatewayDecisionAfterTimeout = new Map<string, 'Approve' | 'Decline'>();
  lastCancelAccepted: boolean | undefined;
  lastDuplicateOrderAccepted: boolean | undefined;
  ordersCountBeforeDuplicate = 0;
  paymentsCountBeforeDuplicate = 0;
  reservationsCountBeforeDuplicate = 0;
  voidObservedBeforeRelease = false;
  confirmAfterCancelSucceeded = false;

  initShell(): void {
    this.shell = new Shell(this.stock, this.skuOf);
  }

  /** Deliver all currently pending outbox messages for `orderId` up to `limit` rounds. */
  driveUntilStable(orderId: string, limit = 16): void {
    for (let i = 0; i < limit; i++) {
      const o = this.shell.order(orderId);
      if (!o) {
        return;
      }
      if (o.status === 'CONFIRMED' && o.authorizationStep === 'CAPTURED') {
        return;
      }
      if (o.status === 'FAILED' || o.status === 'CANCELLED') {
        return;
      }

      let progressed = false;
      for (const m of this.shell.sent()) {
        if (m.order !== orderId) {
          continue;
        }
        if (m.kind === 'Reserve' && !this.hasReservation(orderId)) {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'ReserveResult' && o.status === 'RESERVING') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Authorize' && !this.shell.payment(orderId)) {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'AuthResult' && o.status === 'AUTHORIZING') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Confirm' && o.status === 'AUTHORIZED') {
          if (process.env.BDD_NEGATIVE_CONTROL === '1') {
            // Intentional negative control fault: drop Confirm command so order never confirms.
            return;
          }
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Capture' && this.shell.payment(orderId)?.status === 'AUTHORIZED') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Captured' && o.authorizationStep === 'CAPTURE_REQUESTED') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Void' && this.shell.payment(orderId)?.status === 'AUTHORIZED') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Voided' && o.authorizationStep === 'VOID_REQUESTED') {
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Release' && this.reservationStatus(orderId) === 'HELD') {
          if (this.shell.payment(orderId)?.status === 'VOIDED') {
            this.voidObservedBeforeRelease = true;
          }
          this.shell.deliver(m);
          progressed = true;
        } else if (m.kind === 'Released' && o.reservationStep === 'RELEASE_REQUESTED') {
          this.shell.deliver(m);
          progressed = true;
        }
      }
      if (!progressed) {
        return;
      }
    }
  }

  hasReservation(orderId: string): boolean {
    const sku = this.skuOf[orderId] ?? 'SKU-A';
    const inv = this.shell.inventory(sku);
    return inv?.reservations.some((r) => r.orderId.value === orderId) ?? false;
  }

  reservationOf(orderId: string) {
    const sku = this.skuOf[orderId] ?? 'SKU-A';
    const inv = this.shell.inventory(sku);
    return inv?.reservations.find((r) => r.orderId.value === orderId);
  }

  reservationStatus(orderId: string): string | undefined {
    return this.reservationOf(orderId)?.status;
  }

  heldTotal(sku: string): number {
    const inv = this.shell.inventory(sku);
    if (!inv) {
      return 0;
    }
    return inv.reservations
      .filter((r) => r.status === 'HELD')
      .reduce((acc, r) => acc + Number(r.quantity.value), 0);
  }
}

setWorldConstructor(SagaWorld);

Before(function (this: SagaWorld) {
  this.stock = { 'SKU-A': 3 };
  this.skuOf = { O1: 'SKU-A', O2: 'SKU-A' };
  this.gatewayTimeoutOrders = new Set();
  this.gatewayDecisionAfterTimeout = new Map();
  this.lastCancelAccepted = undefined;
  this.lastDuplicateOrderAccepted = undefined;
  this.voidObservedBeforeRelease = false;
  this.confirmAfterCancelSucceeded = false;
  this.initShell();
});

// ============================================================================
// GIVEN
// ============================================================================

Given(
  '{word} の在庫数が {int}、引き当て済みの数量が {int}',
  function (this: SagaWorld, sku: string, onHand: number, reserved: number) {
    assert.equal(reserved, 0);
    this.stock[sku] = onHand;
    this.initShell();
  },
);

Given('{word} の在庫数が {int}', function (this: SagaWorld, sku: string, onHand: number) {
  this.stock[sku] = onHand;
  this.initShell();
});

Given(
  '決済代行サービスは {word} の与信に成功しているが、応答がタイムアウトする',
  function (this: SagaWorld, orderId: string) {
    this.gatewayTimeoutOrders.add(orderId);
    this.gatewayDecisionAfterTimeout.set(orderId, 'Approve');
  },
);

Given('注文 {word} が CONFIRMED で、決済は CAPTURED', function (this: SagaWorld, orderId: string) {
  assert.equal(this.shell.placeOrder(orderId, 1), true);
  this.driveUntilStable(orderId);
  assert.equal(this.shell.gateway.decide(orderId, 'Approve'), true);
  this.shell.gatewayResponds(orderId);
  this.driveUntilStable(orderId);
  assert.equal(this.shell.order(orderId)?.status, 'CONFIRMED');
  assert.equal(this.shell.payment(orderId)?.status, 'CAPTURED');
  this.ordersCountBeforeDuplicate = 1;
  this.paymentsCountBeforeDuplicate = 1;
  this.reservationsCountBeforeDuplicate = this.shell.inventory('SKU-A')?.reservations.length ?? 0;
});

Given(
  '注文 {word} が RESERVING で、引き当ての結果はまだ届いていない',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.placeOrder(orderId, 1), true);
    assert.equal(this.shell.order(orderId)?.status, 'RESERVING');
  },
);

Given(
  '注文 {word} が AUTHORIZING で、与信の結果はまだ届いていない',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.placeOrder(orderId, 1), true);
    this.driveUntilStable(orderId);
    assert.equal(this.shell.order(orderId)?.status, 'AUTHORIZING');
    assert.equal(this.shell.payment(orderId)?.status, 'AUTH_PENDING');
  },
);

Given(
  '注文 {word} の決済が AUTH_UNKNOWN で、問い合わせ中',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.placeOrder(orderId, 1), true);
    this.driveUntilStable(orderId);
    this.shell.gatewayTimesOut(orderId);
    this.shell.deliver(msg('AuthResult', orderId, 'Unknown'));
    assert.equal(this.shell.payment(orderId)?.status, 'AUTH_UNKNOWN');
  },
);

Given(
  '注文 {word} が AUTHORIZED で、確定の操作はまだ行われていない',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.placeOrder(orderId, 1), true);
    this.driveUntilStable(orderId);
    assert.equal(this.shell.gateway.decide(orderId, 'Approve'), true);
    this.shell.gatewayResponds(orderId);
    this.shell.deliver(msg('AuthResult', orderId, 'Authorized'));
    assert.equal(this.shell.order(orderId)?.status, 'AUTHORIZED');
  },
);

Given('注文 {word} が CONFIRMED', function (this: SagaWorld, orderId: string) {
  assert.equal(this.shell.placeOrder(orderId, 1), true);
  this.driveUntilStable(orderId);
  assert.equal(this.shell.gateway.decide(orderId, 'Approve'), true);
  this.shell.gatewayResponds(orderId);
  this.driveUntilStable(orderId);
  assert.equal(this.shell.order(orderId)?.status, 'CONFIRMED');
});

Given(
  '注文 {word} の cancelRequested が true で、補償中',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.placeOrder(orderId, 1), true);
    this.driveUntilStable(orderId);
    assert.equal(this.shell.gateway.decide(orderId, 'Approve'), true);
    this.shell.gatewayResponds(orderId);
    this.shell.deliver(msg('AuthResult', orderId, 'Authorized'));
    assert.equal(this.shell.cancelOrder(orderId), true);
    assert.equal(this.shell.order(orderId)?.status, 'COMPENSATING');
    assert.equal(this.shell.order(orderId)?.cancelRequested, true);
  },
);

// ============================================================================
// WHEN
// ============================================================================

When(
  '顧客が注文 {word} で {word} を {int} 個注文する',
  function (this: SagaWorld, orderId: string, sku: string, qty: number) {
    this.skuOf[orderId] = sku;
    assert.equal(this.shell.placeOrder(orderId, qty), true);
    this.driveUntilStable(orderId);
    if (this.gatewayTimeoutOrders.has(orderId)) {
      this.shell.gatewayTimesOut(orderId);
      this.shell.deliver(msg('AuthResult', orderId, 'Unknown'));
    }
  },
);

When('決済代行サービスが与信に成功する', function (this: SagaWorld) {
  assert.equal(this.shell.gateway.decide('O1', 'Approve'), true);
  this.shell.gatewayResponds('O1');
  this.driveUntilStable('O1');
});

When('決済代行サービスが与信を断る', function (this: SagaWorld) {
  assert.equal(this.shell.gateway.decide('O1', 'Decline'), true);
  this.shell.gatewayResponds('O1');
  this.driveUntilStable('O1');
});

When(
  '注文 {word} と {word} が、それぞれ {word} を {int} 個ずつ同時に注文する',
  function (this: SagaWorld, o1: string, o2: string, sku: string, qty: number) {
    this.skuOf[o1] = sku;
    this.skuOf[o2] = sku;
    assert.equal(this.shell.placeOrder(o1, qty), true);
    assert.equal(this.shell.placeOrder(o2, qty), true);
    // Deliver Reserve for O1 then O2 against the single-unit inventory aggregate.
    this.shell.deliver(msg('Reserve', o1, 'None', qty));
    this.shell.deliver(msg('Reserve', o2, 'None', qty));
    this.driveUntilStable(o1);
    this.driveUntilStable(o2);
  },
);

When('注文 {word} の注文コマンドが再送される', function (this: SagaWorld, orderId: string) {
  this.lastDuplicateOrderAccepted = this.shell.placeOrder(orderId, 1);
});

When('{word} の与信成功の通知が重複して届く', function (this: SagaWorld, orderId: string) {
  this.shell.deliver(msg('AuthResult', orderId, 'Authorized'));
  this.shell.deliver(msg('Capture', orderId));
});

When('顧客が {word} のキャンセルを求める', function (this: SagaWorld, orderId: string) {
  this.lastCancelAccepted = this.shell.cancelOrder(orderId);
});

When('その後、引き当ての結果（HELD）が届く', function (this: SagaWorld) {
  this.shell.deliver(msg('Reserve', 'O1', 'None', 1));
  this.shell.deliver(msg('ReserveResult', 'O1', 'Held'));
  this.driveUntilStable('O1');
});

When('その後、与信成功の結果が届く', function (this: SagaWorld) {
  assert.equal(this.shell.gateway.decide('O1', 'Approve'), true);
  this.shell.gatewayResponds('O1');
  this.driveUntilStable('O1');
});

When('その後、与信失敗の結果が届く', function (this: SagaWorld) {
  assert.equal(this.shell.gateway.decide('O1', 'Decline'), true);
  this.shell.gatewayResponds('O1');
  this.driveUntilStable('O1');
});

When('{word} のキャンセル要求が再送される', function (this: SagaWorld, orderId: string) {
  this.lastCancelAccepted = this.shell.cancelOrder(orderId);
});

// ============================================================================
// THEN
// ============================================================================

Then('{word} は CONFIRMED になる', function (this: SagaWorld, orderId: string) {
  assert.equal(this.shell.order(orderId)?.status, 'CONFIRMED');
});

Then(
  '{word} の引当記録 {word} は HELD、数量 {int}',
  function (this: SagaWorld, sku: string, orderId: string, qty: number) {
    const res = this.shell.inventory(sku)?.reservations.find((r) => r.orderId.value === orderId);
    assert.ok(res, `expected reservation for ${orderId}`);
    assert.equal(res.status, 'HELD');
    assert.equal(Number(res.quantity.value), qty);
  },
);

Then(
  '{word} の決済は CAPTURED、captureCount は {int}',
  function (this: SagaWorld, orderId: string, count: number) {
    const pay = this.shell.payment(orderId);
    assert.ok(pay, `expected payment for ${orderId}`);
    assert.equal(pay.status, 'CAPTURED');
    assert.equal(Number(pay.captureCount), count);
  },
);

Then(
  '{word} と {word} のうち一方だけが引き当てに成功する',
  function (this: SagaWorld, o1: string, o2: string) {
    const r1 = this.reservationStatus(o1);
    const r2 = this.reservationStatus(o2);
    const heldCount = [r1, r2].filter((s) => s === 'HELD').length;
    assert.equal(heldCount, 1);
  },
);

Then(
  'もう一方は FAILED（failureReason = OUT_OF_STOCK）になり、決済は作られない',
  function (this: SagaWorld) {
    const o2 = this.shell.order('O2');
    assert.equal(o2?.status, 'FAILED');
    assert.equal(o2?.failureReason, 'OUT_OF_STOCK');
    assert.equal(this.shell.payment('O2'), undefined);
  },
);

Then(
  '{word} の HELD の数量の合計は {int} を超えない（INV-INV-001）',
  function (this: SagaWorld, sku: string, maxHeld: number) {
    assert.ok(this.heldTotal(sku) <= maxHeld);
  },
);

Then(
  '{word} は FAILED（failureReason = AUTHORIZATION_DECLINED）になる',
  function (this: SagaWorld, orderId: string) {
    const o = this.shell.order(orderId);
    assert.equal(o?.status, 'FAILED');
    assert.equal(o?.failureReason, 'AUTHORIZATION_DECLINED');
  },
);

Then(
  '{word} の引当記録 {word} は RELEASED、引き当て済みの数量は {int} に戻る',
  function (this: SagaWorld, sku: string, orderId: string, expectedHeld: number) {
    assert.equal(this.reservationStatus(orderId), 'RELEASED');
    assert.equal(this.heldTotal(sku), expectedHeld);
  },
);

Then(
  '{word} の決済は DECLINED、captureCount は {int}',
  function (this: SagaWorld, orderId: string, count: number) {
    const pay = this.shell.payment(orderId);
    assert.equal(pay?.status, 'DECLINED');
    assert.equal(Number(pay?.captureCount), count);
  },
);

Then(
  '{word} の決済は AUTH_UNKNOWN になり、システムは決済の状態を問い合わせる',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.payment(orderId)?.status, 'AUTH_UNKNOWN');
    assert.equal(this.reservationStatus(orderId), 'HELD');
    const decision = this.gatewayDecisionAfterTimeout.get(orderId) ?? 'Approve';
    this.shell.gateway.decide(orderId, decision);
    this.shell.queryGateway(orderId);
  },
);

Then(
  '問い合わせで AUTHORIZED に定まり、{word} は CONFIRMED になる',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.payment(orderId)?.status, 'AUTHORIZED');
    this.driveUntilStable(orderId);
    assert.equal(this.shell.order(orderId)?.status, 'CONFIRMED');
  },
);

Then(
  '結果不明の間、{word} の引当記録 {word} は HELD のまま戻されない（SAF-003）',
  function (this: SagaWorld, _sku: string, orderId: string) {
    assert.equal(this.reservationStatus(orderId), 'HELD');
  },
);

Then('新しい注文・引当記録・決済は作られない', function (this: SagaWorld) {
  assert.equal(this.lastDuplicateOrderAccepted, false);
  assert.equal(
    this.shell.inventory('SKU-A')?.reservations.length,
    this.reservationsCountBeforeDuplicate,
  );
});

Then(
  '{word} の決済の captureCount は {int} のまま（SAF-001）',
  function (this: SagaWorld, orderId: string, count: number) {
    assert.equal(Number(this.shell.payment(orderId)?.captureCount), count);
  },
);

Then(
  'キャンセルは受け付けられ、{word} の cancelRequested は true になる',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.lastCancelAccepted, true);
    assert.equal(this.shell.order(orderId)?.cancelRequested, true);
  },
);

Then('与信は依頼されない', function (this: SagaWorld) {
  assert.equal(this.shell.payment('O1'), undefined);
});

Then(
  'SKU の引当記録 {word} は RELEASED になり、{word} は CANCELLED になる',
  function (this: SagaWorld, orderId: string, orderId2: string) {
    assert.equal(this.reservationStatus(orderId), 'RELEASED');
    assert.equal(this.shell.order(orderId2)?.status, 'CANCELLED');
  },
);

Then(
  '{word} の決済は VOIDED になり、その後に引当記録 {word} が RELEASED になる',
  function (this: SagaWorld, orderId: string, orderId2: string) {
    assert.equal(this.shell.payment(orderId)?.status, 'VOIDED');
    assert.equal(this.reservationStatus(orderId2), 'RELEASED');
    assert.equal(this.voidObservedBeforeRelease, true);
  },
);

Then(
  '{word} は CANCELLED になり、決済の captureCount は {int}',
  function (this: SagaWorld, orderId: string, count: number) {
    assert.equal(this.shell.order(orderId)?.status, 'CANCELLED');
    assert.equal(Number(this.shell.payment(orderId)?.captureCount), count);
  },
);

Then('引当記録 {word} が RELEASED になる', function (this: SagaWorld, orderId: string) {
  assert.equal(this.reservationStatus(orderId), 'RELEASED');
});

Then('{word} は CANCELLED になる（FAILED ではない）', function (this: SagaWorld, orderId: string) {
  assert.equal(this.shell.order(orderId)?.status, 'CANCELLED');
});

Then('キャンセルは受け付けられる', function (this: SagaWorld) {
  assert.equal(this.lastCancelAccepted, true);
});

Then(
  '問い合わせで結果が定まるまで、引当記録 {word} は HELD のまま',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.reservationStatus(orderId), 'HELD');
  },
);

Then(
  '結果が定まった後、成功なら与信の取消と引き当ての戻し、失敗なら引き当ての戻しを行い、{word} は CANCELLED になる',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.gateway.decide(orderId, 'Approve'), true);
    this.shell.queryGateway(orderId);
    this.driveUntilStable(orderId);
    assert.equal(this.shell.payment(orderId)?.status, 'VOIDED');
    assert.equal(this.reservationStatus(orderId), 'RELEASED');
    assert.equal(this.shell.order(orderId)?.status, 'CANCELLED');
  },
);

Then(
  '{word} は記録と同じ操作で COMPENSATING に移り、その後の確定の操作は成功しない',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.order(orderId)?.status, 'COMPENSATING');
    this.shell.deliver(msg('Confirm', orderId));
    assert.equal(this.shell.order(orderId)?.status, 'COMPENSATING');
  },
);

Then(
  '{word} の決済は VOIDED、その後に引当記録 {word} は RELEASED になり、{word} は CANCELLED になる',
  function (this: SagaWorld, orderId: string, orderId2: string, orderId3: string) {
    this.driveUntilStable(orderId);
    assert.equal(this.shell.payment(orderId)?.status, 'VOIDED');
    assert.equal(this.reservationStatus(orderId2), 'RELEASED');
    assert.equal(this.voidObservedBeforeRelease, true);
    assert.equal(this.shell.order(orderId3)?.status, 'CANCELLED');
  },
);

Then('キャンセルは拒否される', function (this: SagaWorld) {
  assert.equal(this.lastCancelAccepted, false);
});

Then(
  '{word} は CONFIRMED のままで、cancelRequested は false のまま',
  function (this: SagaWorld, orderId: string) {
    assert.equal(this.shell.order(orderId)?.status, 'CONFIRMED');
    assert.equal(this.shell.order(orderId)?.cancelRequested, false);
  },
);

Then('受付済みと応答し、注文の状態は変わらない', function (this: SagaWorld) {
  assert.equal(this.lastCancelAccepted, true);
  assert.equal(this.shell.order('O1')?.status, 'COMPENSATING');
});

Then('与信の取消と引き当ての戻しは、それぞれ 1 回分しか効かない', function (this: SagaWorld) {
  this.driveUntilStable('O1');
  assert.equal(this.shell.payment('O1')?.status, 'VOIDED');
  assert.equal(this.reservationStatus('O1'), 'RELEASED');
  assert.equal(this.shell.order('O1')?.status, 'CANCELLED');
  // Re-delivering Void and Release is idempotent.
  this.shell.deliver(msg('Void', 'O1'));
  this.shell.deliver(msg('Release', 'O1'));
  assert.equal(this.shell.payment('O1')?.status, 'VOIDED');
  assert.equal(this.reservationStatus('O1'), 'RELEASED');
});
