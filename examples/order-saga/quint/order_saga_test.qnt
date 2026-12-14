// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Deterministic scenarios for order_saga.qnt: the main flow and each row of the
 * cancel table in ../srs.md (UC-002). Run with:
 *   quint test order_saga_test.qnt --main order_saga_test
 */
module order_saga_test {
  import order_saga(
    ORDERS = Set("o1", "o2"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A", "o2" -> "A"),
    ON_HAND = Map("A" -> 1),
    MAX_QTY = 1,
  ).* from "./order_saga"

  /// Happy path up to the reservation and the authorization request.
  run reserveAndRequestTest =
    init
      .then(placeOrder("o1", 1))
      .then(invReserve("o1", 1))
      .then(orderOnReservation("o1", OutHeld))
      .then(payAuthorize("o1"))
      .expect(order("o1").status == Authorizing and payment("o1").status == AuthPending)

  /// AC-UC001-01: 正常な注文 (UC-001 main flow: confirmed and captured).
  run happyPathTest =
    reserveAndRequestTest
      .then(gatewayDecide("o1", Approve))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(orderConfirm("o1"))
      .then(payCapture("o1"))
      .then(orderOnCaptured("o1"))
      .expect(and {
        order("o1").status == Confirmed,
        payment("o1").status == PayCaptured,
        payment("o1").captureCount == 1,
        reservation("o1").status == Held,
        ALL_STATE_PROPERTIES,
        quiescent,
      })

  /// AC-UC001-03: 与信失敗 (authorization declined -> release reservation -> FAILED).
  run authorizationDeclinedTest =
    reserveAndRequestTest
      .then(gatewayDecide("o1", Decline))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutDeclined))
      .then(invRelease("o1"))
      .then(orderOnReleased("o1"))
      .expect(and {
        order("o1").status == Failed,
        payment("o1").status == PayDeclined,
        payment("o1").captureCount == 0,
        reservation("o1").status == Released,
        ALL_STATE_PROPERTIES,
        quiescent,
      })

  /// AC-UC001-04: 与信の結果不明を問い合わせで解決する (timeout -> AUTH_UNKNOWN -> query -> AUTHORIZED -> CONFIRMED).
  run authUnknownResolvedByQueryTest =
    reserveAndRequestTest
      .then(payTimeout("o1"))
      .then(orderOnAuthorization("o1", OutUnknown))
      .expect(and {
        payment("o1").status == AuthUnknown,
        reservation("o1").status == Held,
        ALL_STATE_PROPERTIES,
      })
      .then(gatewayDecide("o1", Approve))
      .then(payQuery("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(orderConfirm("o1"))
      .then(payCapture("o1"))
      .then(orderOnCaptured("o1"))
      .expect(and {
        order("o1").status == Confirmed,
        payment("o1").status == PayCaptured,
        payment("o1").captureCount == 1,
        reservation("o1").status == Held,
        ALL_STATE_PROPERTIES,
        quiescent,
      })

  /// AC-UC001-05: 重複した注文と重複した与信の結果 (duplicate placeOrder on Confirmed is disabled; captureCount stays 1).
  run duplicateOrderAndAuthTest =
    happyPathTest
      .then(placeOrder("o1", 1))
      .fail()

  /// AC-UC001-05 (part 2): duplicate orderOnAuthorization on Confirmed is disabled.
  run duplicateAuthResultIgnoredTest =
    happyPathTest
      .then(orderOnAuthorization("o1", OutAuthorized))
      .fail()

  /// AC-UC002-06: 確定後のキャンセル (Cancel table, row 4: after confirmation the cancel is rejected).
  run cancelAfterConfirmationIsRejectedTest =
    happyPathTest
      .then(cancelOrder("o1"))
      .fail()

  /// AC-UC002-01: 与信の前のキャンセル (Cancel table, row 1: before authorization. No authorization is requested).
  run cancelBeforeAuthorizationTest =
    init
      .then(placeOrder("o1", 1))
      .then(cancelOrder("o1"))
      .then(invReserve("o1", 1))
      .then(orderOnReservation("o1", OutHeld))
      .then(invRelease("o1"))
      .then(orderOnReleased("o1"))
      .expect(and {
        order("o1").status == Cancelled,
        payment("o1").status == NoPayment,
        reservation("o1").status == Released,
        quiescent,
        ALL_STATE_PROPERTIES,
      })

  /// AC-UC002-02: 与信の結果待ちのキャンセル（与信成功）(cancel while Authorizing, gateway approves -> void -> release -> Cancelled).
  run cancelWhileAuthorizingApprovedTest =
    reserveAndRequestTest
      .then(cancelOrder("o1"))
      .then(gatewayDecide("o1", Approve))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(payVoid("o1"))
      .then(orderOnVoided("o1"))
      .then(invRelease("o1"))
      .then(orderOnReleased("o1"))
      .expect(and {
        order("o1").status == Cancelled,
        payment("o1").status == PayVoided,
        payment("o1").captureCount == 0,
        reservation("o1").status == Released,
        ALL_STATE_PROPERTIES,
        quiescent,
      })

  /// AC-UC002-03: 与信の結果待ちのキャンセル（与信失敗）(cancel while Authorizing, gateway declines -> release -> Cancelled, not Failed).
  run cancelWhileAuthorizingDeclinedTest =
    reserveAndRequestTest
      .then(cancelOrder("o1"))
      .then(gatewayDecide("o1", Decline))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutDeclined))
      .then(invRelease("o1"))
      .then(orderOnReleased("o1"))
      .expect(and {
        order("o1").status == Cancelled,
        payment("o1").status == PayDeclined,
        payment("o1").captureCount == 0,
        reservation("o1").status == Released,
        ALL_STATE_PROPERTIES,
        quiescent,
      })

  /// AC-UC002-04: 与信の結果不明の間のキャンセル (Cancel table, row 2: while the result is unknown. Stock stays held until the query resolves).
  run cancelWhileUnknownTest =
    reserveAndRequestTest
      .then(payTimeout("o1"))
      .then(orderOnAuthorization("o1", OutUnknown))
      .then(cancelOrder("o1"))
      .expect(reservation("o1").status == Held and not(quiescent))
      .then(gatewayDecide("o1", Approve))
      .then(payQuery("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(payVoid("o1"))
      .then(orderOnVoided("o1"))
      .then(invRelease("o1"))
      .then(orderOnReleased("o1"))
      .expect(and {
        order("o1").status == Cancelled,
        payment("o1").status == PayVoided,
        reservation("o1").status == Released,
        ALL_STATE_PROPERTIES,
      })

  /// AC-UC002-05: 与信の後、確定の前のキャンセル (Cancel table, row 3: after authorization, before confirmation. Confirm no longer fires).
  run cancelAfterAuthorizationTest =
    reserveAndRequestTest
      .then(gatewayDecide("o1", Approve))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(cancelOrder("o1"))
      .expect(order("o1").status == Compensating)
      .then(orderConfirm("o1"))
      .fail()

  /// AC-UC002-07: 重複したキャンセル要求 (duplicate cancelOrder while Compensating is disabled; compensation runs once).
  run duplicateCancelRequestTest =
    reserveAndRequestTest
      .then(gatewayDecide("o1", Approve))
      .then(payRespond("o1"))
      .then(orderOnAuthorization("o1", OutAuthorized))
      .then(cancelOrder("o1"))
      .expect(order("o1").status == Compensating and order("o1").cancelRequested)
      .then(cancelOrder("o1"))
      .fail()

  /// A duplicated reserve command after the release does not reserve again (BR-002, SAF-004).
  run duplicateReserveAfterReleaseTest =
    cancelBeforeAuthorizationTest
      .then(invReserve("o1", 1))
      .fail()

  /// AC-UC001-02: 同時の注文が最後の在庫を取り合う (Two orders contend for the last unit: one is rejected, INV-INV-001).
  run contentionTest =
    init
      .then(placeOrder("o1", 1))
      .then(placeOrder("o2", 1))
      .then(invReserve("o1", 1))
      .then(invReserve("o2", 1))
      .then(orderOnReservation("o2", OutRejected))
      .expect(and {
        reservation("o1").status == Held,
        reservation("o2").status == Rejected,
        order("o2").status == Failed,
        ALL_STATE_PROPERTIES,
      })
}
