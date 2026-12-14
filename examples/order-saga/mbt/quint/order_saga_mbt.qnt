// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * The step that model-based testing replays: the model's own step plus stuttering
 * actions that the model allows but never records as steps.
 *
 * In ../../quint/order_saga.qnt every action is guarded and changes `world`. A message
 * whose handler guard is false (a duplicate, or one that arrives after the stage moved
 * on), a cancel that the order rejects, a re-sent outbox command, and gateway events in
 * an order the model does not take (a query before the decision, a timeout or an answer
 * after the payment settled) leave `world` as it is, so they never appear in a trace.
 * A shell has to handle all of them, so this module names them, and a trace can ask the
 * shell to perform them. Each one must leave the abstract state unchanged.
 *
 * The model is imported unchanged, with the constants of `order_saga_run`. Every step
 * below is an action of the model or one of the stutters.
 */
module order_saga_mbt {
  import order_saga(
    ORDERS = Set("o1", "o2", "o3"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A", "o2" -> "A", "o3" -> "A"),
    ON_HAND = Map("A" -> 2),
    MAX_QTY = 2,
  ).* from "../../quint/order_saga"

  /// The handler of `m` would take a step: the guard of the action that consumes it.
  pure def handles(w: World, m: Msg): bool = match m.kind {
    | MReserve => canInvReserve(w, m.order, m.quantity)
    | MReserveResult => canOrderOnReservation(w, m.order, m.outcome)
    | MAuthorize => canPayAuthorize(w, m.order)
    | MAuthResult => canOrderOnAuthorization(w, m.order, m.outcome)
    | MConfirm => canOrderConfirm(w, m.order)
    | MCapture => canPayCapture(w, m.order)
    | MCaptured => canOrderOnCaptured(w, m.order)
    | MVoid => canPayVoid(w, m.order)
    | MVoided => canOrderOnVoided(w, m.order)
    | MRelease => canInvRelease(w, m.order)
    | MReleased => canOrderOnReleased(w, m.order)
  }

  /// A sent message is delivered again, or late, when its handler no longer takes it.
  action redeliver: bool = {
    nondet dup = world.network.filter(m => not(handles(world, m))).oneOf()
    world' = world
  }

  /// A customer cancels an order that does not accept the cancel: already requested
  /// (BR-108), confirmed (BR-105), failed or failing (BR-107), cancelled, or unknown.
  action rejectedCancel: bool = {
    nondet cancelled = ORDERS.filter(id => not(canDoCancel(world, id))).oneOf()
    world' = world
  }

  /// The outbox relay sends the pending commands of an order again (at-least-once).
  action retry: bool = {
    nondet retried = ORDERS.filter(id => commandsFor(id, world.orders.get(id)) != Set()).oneOf()
    world' = world
  }

  // The gateway side. The model queries only a gateway that has decided, and lets an
  // answer or a timeout arrive only while the payment waits. A shell meets the other
  // orders of events too, and each must change nothing.

  /// The status query after a timeout reaches a gateway that has not decided yet: the
  /// answer is still unknown.
  action queryBeforeDecision: bool = {
    nondet queried = ORDERS.filter(id => and {
      world.payments.get(id).status == AuthUnknown,
      world.gateway.get(id) == Undecided,
    }).oneOf()
    world' = world
  }

  /// The timer of the authorization call fires after the payment left AUTH_PENDING.
  action lateTimeout: bool = {
    nondet timedOut = ORDERS.filter(id =>
      not(Set(NoPayment, AuthPending).contains(world.payments.get(id).status))).oneOf()
    world' = world
  }

  /// The original answer arrives after the payment settled (for example through a query).
  action lateAnswer: bool = {
    nondet answered = ORDERS.filter(id => and {
      not(Set(NoPayment, AuthPending, AuthUnknown).contains(world.payments.get(id).status)),
      world.gateway.get(id) != Undecided,
    }).oneOf()
    world' = world
  }

  /// All stutters together, so that they do not crowd out the steps that move the saga on.
  action stutter: bool = any {
    redeliver, rejectedCancel, retry, queryBeforeDecision, lateTimeout, lateAnswer,
  }

  /// Every step of the model, plus the stutters.
  action mbtStep: bool = any { customerStep, systemStep, idle, stutter }

  // With every customer free to cancel at any time, most orders end cancelled before
  // they are authorized. Two narrower customers steer the random traces to the later
  // stages. Both only restrict which model action is taken, so every step is still a
  // step of the model.

  action placeOnly: bool = {
    nondet id = ORDERS.oneOf()
    nondet q = 1.to(MAX_QTY).oneOf()
    placeOrder(id, q)
  }

  /// A customer who cancels only after the gateway answered: the result is UNKNOWN, or the
  /// order is AUTHORIZED. Both stages are short, so random customers rarely cancel there.
  action lateCancel: bool = {
    nondet id = ORDERS.filter(id => or {
      world.orders.get(id).status == Authorized,
      world.orders.get(id).authorizationStep == AzUnknown,
    }).oneOf()
    cancelOrder(id)
  }

  /// Customers who never cancel: the paths to CONFIRMED, decline and out of stock.
  action noCancelStep: bool = any { placeOnly, systemStep, stutter }

  /// Customers who cancel late: after UNKNOWN or after AUTHORIZED.
  action lateCancelStep: bool = any { placeOnly, systemStep, lateCancel, stutter }
}
