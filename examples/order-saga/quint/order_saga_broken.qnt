// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Deliberately broken variants of order_saga.qnt, one per cross-aggregate property.
 * They show the properties are not vacuous: each bug must be caught as a violation of
 * the matching SRS property. The main model is not changed; each variant only adds a
 * buggy action next to the correct ones (or replaces one, for B5), with its own step.
 *
 * | Variant | Bug                                                         | Expected violation |
 * |---------|-------------------------------------------------------------|--------------------|
 * | B1      | an UNKNOWN authorization result is treated as a decline     | SAF_003            |
 * | B2      | an UNKNOWN authorization result is treated as a success     | SAF_002            |
 * | B3      | a duplicated capture command captures again                 | SAF_001            |
 * | B4      | the inventory deletes the record when it releases           | SAF_004            |
 * | B5      | the order ignores the definite result after an UNKNOWN      | EVC_004 (and 001)  |
 * | B6      | a cancel in AUTHORIZED is only recorded, not compensated    | EVC_002            |
 * | B7      | confirming the order does not send the capture command      | EVC_003            |
 */
module order_saga_broken {
  import order_saga(
    ORDERS = Set("o1", "o2"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A", "o2" -> "A"),
    ON_HAND = Map("A" -> 1),
    MAX_QTY = 1,
  ).* from "./order_saga"

  // B1: timeout handled as a decline. The stock is released while the result is unknown.
  action bugTimeoutAsDecline(id: OrderId): bool = all {
    canOrderOnAuthorization(world, id, OutUnknown),
    world' = doOrderOnAuthorization(world, id, OutDeclined),
  }

  // B2: timeout handled as a success. The order is confirmed without a live authorization.
  action bugTimeoutAsSuccess(id: OrderId): bool = all {
    canOrderOnAuthorization(world, id, OutUnknown),
    world' = doOrderOnAuthorization(world, id, OutAuthorized),
  }

  // B3: capture is not idempotent. A duplicated capture command charges again.
  action bugCaptureAgain(id: OrderId): bool = all {
    sent(world, msg(MCapture, id, NoOutcome, 0)),
    payment(id).status == PayCaptured,
    world' = withPayment(world, id, capture(payment(id)), Set()),
  }

  // B4: release forgets the record, so a duplicated reserve command reserves again.
  action bugReleaseForgets(id: OrderId): bool = all {
    canInvRelease(world, id),
    world' = withInventory(world, id,
      { ...invOf(world, id),
        reservations: invOf(world, id).reservations.set(id, { status: NoRecord, quantity: 0 }) },
      Set(msg(MReleased, id, NoOutcome, 0))),
  }

  // B6: a cancel in AUTHORIZED is recorded but the order stays AUTHORIZED, so it is confirmed.
  action bugCancelOnlyRecords(id: OrderId): bool = all {
    order(id).status == Authorized,
    not(order(id).cancelRequested),
    world' = { ...world, orders: world.orders.set(id, { ...order(id), cancelRequested: true }) },
  }

  // B7: the confirmation is stored, but the capture command is lost (no outbox).
  action bugConfirmWithoutCapture(id: OrderId): bool = all {
    canOrderConfirm(world, id),
    world' = { ...world, orders: world.orders.set(id, confirm(order(id))) },
  }

  action stepB1: bool = any { step, nondet id = ORDERS.oneOf() bugTimeoutAsDecline(id) }
  action stepB2: bool = any { step, nondet id = ORDERS.oneOf() bugTimeoutAsSuccess(id) }
  action stepB3: bool = any { step, nondet id = ORDERS.oneOf() bugCaptureAgain(id) }
  action stepB4: bool = any { step, nondet id = ORDERS.oneOf() bugReleaseForgets(id) }
  action stepB6: bool = any { step, nondet id = ORDERS.oneOf() bugCancelOnlyRecords(id) }
  action stepB7: bool = any { step, nondet id = ORDERS.oneOf() bugConfirmWithoutCapture(id) }

  // B5 replaces a correct action, so it needs its own system step and quiescence.
  pure def bugCanOrderOnAuthorization(w: World, id: OrderId, out: Outcome): bool = and {
    canOrderOnAuthorization(w, id, out),
    w.orders.get(id).authorizationStep == AzRequested,
  }

  pure def systemEnabledForB5(w: World, id: OrderId): bool = or {
    1.to(MAX_QTY).exists(q => canInvReserve(w, id, q)),
    RESERVATION_OUTCOMES.exists(out => canOrderOnReservation(w, id, out)),
    canPayAuthorize(w, id),
    canGatewayDecide(w, id),
    canPayRespond(w, id),
    canPayTimeout(w, id),
    canPayQuery(w, id),
    AUTHORIZATION_OUTCOMES.exists(out => bugCanOrderOnAuthorization(w, id, out)),
    canOrderConfirm(w, id),
    canPayCapture(w, id),
    canOrderOnCaptured(w, id),
    canPayVoid(w, id),
    canOrderOnVoided(w, id),
    canInvRelease(w, id),
    canOrderOnReleased(w, id),
  }

  val quiescentB5: bool = ORDERS.forall(id => not(systemEnabledForB5(world, id)))

  action systemStepB5: bool = {
    nondet id = ORDERS.oneOf()
    nondet q = 1.to(MAX_QTY).oneOf()
    nondet resOut = RESERVATION_OUTCOMES.oneOf()
    nondet authOut = AUTHORIZATION_OUTCOMES.oneOf()
    nondet d = Set(Approve, Decline).oneOf()
    any {
      invReserve(id, q),
      orderOnReservation(id, resOut),
      payAuthorize(id),
      gatewayDecide(id, d),
      payRespond(id),
      payTimeout(id),
      payQuery(id),
      all {
        bugCanOrderOnAuthorization(world, id, authOut),
        world' = doOrderOnAuthorization(world, id, authOut),
      },
      orderConfirm(id),
      payCapture(id),
      orderOnCaptured(id),
      payVoid(id),
      orderOnVoided(id),
      invRelease(id),
      orderOnReleased(id),
    }
  }

  action stepB5: bool = any {
    customerStep,
    systemStepB5,
    all { quiescentB5, world' = world },
  }

  val EVC_001_quiescentB5: bool = quiescentB5 implies ORDERS.forall(id => evc001Goal(id))
  val EVC_004_quiescentB5: bool = quiescentB5 implies ORDERS.forall(id => evc004Settled(id))

  temporal systemFairnessB5: bool = systemStepB5.weakFair(Set(world))

  temporal EVC_004_B5: bool = systemFairnessB5 implies
    ORDERS.forall(id => always(
      payment(id).status == AuthUnknown implies eventually(and {
        Set(PayAuthorized, PayDeclined, PayVoided, PayCaptured).contains(payment(id).status),
        order(id).authorizationStep != AzUnknown,
      })))

  /// Sanity check of the fairness premise: without it, EVC-001 must fail
  /// (a behaviour may stop right after an order is placed).
  temporal EVC_001_withoutFairness: bool =
    ORDERS.forall(id => always(placed(id) implies eventually(terminal(id))))
}
