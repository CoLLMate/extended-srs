// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Order saga: the formal model of ../srs.md.
 *
 * Three aggregates (Order, Inventory per SKU, Payment), a stateless saga that turns
 * Order state into commands (a transactional outbox), and a payment gateway that the
 * system only sees through responses, timeouts and status queries.
 *
 * Communication: an at-least-once message soup. A sent message stays in `network`
 * forever, so it can be delivered late, out of order and any number of times. This
 * covers the duplicated and retried messages of C-002 and ASM-001.
 *
 * Every action updates exactly one aggregate (C-001, ASM-005). An Order action records
 * the result, checks the cancel intent and changes the status in one step (BR-006).
 *
 * Property names follow the SRS IDs: SAF_00x (safety), EVC_00x (eventual consistency),
 * INV_ORD_00x / INV_INV_00x / INV_PAY_00x (intra-aggregate invariants).
 * See README.md for the mapping, the checks that were run and what is not covered.
 */
module order_saga {
  // ---------------------------------------------------------------------------
  // Parameters
  // ---------------------------------------------------------------------------

  type OrderId = str
  type Sku = str

  const ORDERS: Set[OrderId]
  const SKUS: Set[Sku]
  /// BR-001: one order is one SKU.
  const SKU_OF: OrderId -> Sku
  /// Stock per SKU. It does not change during order processing (out of scope: restocking).
  const ON_HAND: Sku -> int
  const MAX_QTY: int

  // ---------------------------------------------------------------------------
  // Order aggregate (srs.md domain-model: order)
  // ---------------------------------------------------------------------------

  /// `Unplaced` is the model's "not yet created" state. The SRS statuses start at RESERVING.
  type OrderStatus =
    | Unplaced | Reserving | Authorizing | Authorized | Confirmed | Compensating | Cancelled | Failed

  type ReservationStep =
    | RsNone | RsRequested | RsHeld | RsRejected | RsReleaseRequested | RsReleased

  type AuthorizationStep =
    | AzNotRequested | AzRequested | AzUnknown | AzAuthorized | AzDeclined
    | AzVoidRequested | AzVoided | AzCaptureRequested | AzCaptured

  type FailureReason = NoFailure | OutOfStock | AuthorizationDeclined

  type Order = {
    status: OrderStatus,
    cancelRequested: bool,
    reservationStep: ReservationStep,
    authorizationStep: AuthorizationStep,
    failureReason: FailureReason,
    quantity: int,
  }

  // ---------------------------------------------------------------------------
  // Inventory aggregate (one per SKU)
  // ---------------------------------------------------------------------------

  /// `NoRecord` stands for "no reservation record for this order".
  type ReservationStatus = NoRecord | Held | Rejected | Released

  type Reservation = { status: ReservationStatus, quantity: int }

  type Inventory = { onHand: int, reservations: OrderId -> Reservation }

  // ---------------------------------------------------------------------------
  // Payment aggregate (one per order) and the payment gateway
  // ---------------------------------------------------------------------------

  /// `NoPayment` stands for "no Payment aggregate created for this order yet".
  type PaymentStatus =
    | NoPayment | AuthPending | AuthUnknown | PayAuthorized | PayDeclined | PayVoided | PayCaptured

  type Payment = { status: PaymentStatus, captureCount: int }

  /// ASM-003: the gateway decides once per idempotency key (the order ID) and always
  /// answers with that decision. `Undecided` means the request has not reached it yet.
  type GatewayDecision = Undecided | Approve | Decline

  // ---------------------------------------------------------------------------
  // Messages between aggregates
  // ---------------------------------------------------------------------------

  type MsgKind =
    | MReserve | MReserveResult | MAuthorize | MAuthResult | MConfirm
    | MCapture | MCaptured | MVoid | MVoided | MRelease | MReleased

  type Outcome = NoOutcome | OutHeld | OutRejected | OutAuthorized | OutDeclined | OutUnknown

  type Msg = { kind: MsgKind, order: OrderId, outcome: Outcome, quantity: int }

  type World = {
    orders: OrderId -> Order,
    inventory: Sku -> Inventory,
    payments: OrderId -> Payment,
    gateway: OrderId -> GatewayDecision,
    network: Set[Msg],
  }

  /// All state in one record, so that fairness can range over a single variable.
  var world: World

  pure def msg(k: MsgKind, id: OrderId, out: Outcome, q: int): Msg =
    { kind: k, order: id, outcome: out, quantity: q }

  pure val RESERVATION_OUTCOMES: Set[Outcome] = Set(OutHeld, OutRejected)
  pure val AUTHORIZATION_OUTCOMES: Set[Outcome] = Set(OutAuthorized, OutDeclined, OutUnknown)

  // ---------------------------------------------------------------------------
  // Order: pure behaviours (srs.md Order.behaviors)
  // ---------------------------------------------------------------------------

  pure def canPlace(o: Order): bool = o.status == Unplaced

  pure def place(o: Order, q: int): Order =
    { ...o, status: Reserving, reservationStep: RsRequested, quantity: q }

  /// BR-101..BR-108. A rejected or duplicated cancel does not change state, so it is
  /// not an action: in CONFIRMED, FAILED or failure compensation the guard is false.
  pure def canRequestCancel(o: Order): bool = and {
    Set(Reserving, Authorizing, Authorized).contains(o.status),
    not(o.cancelRequested),
    o.failureReason == NoFailure,
  }

  pure def requestCancel(o: Order): Order =
    if (o.status == Authorized)
      { ...o, cancelRequested: true, status: Compensating, authorizationStep: AzVoidRequested }
    else
      { ...o, cancelRequested: true }

  pure def canRecordReservationResult(o: Order): bool = o.status == Reserving

  pure def recordReservationResult(o: Order, held: bool): Order =
    if (held)
      if (o.cancelRequested)
        { ...o, status: Compensating, reservationStep: RsReleaseRequested }
      else
        { ...o, status: Authorizing, reservationStep: RsHeld, authorizationStep: AzRequested }
    else
      if (o.cancelRequested)
        { ...o, status: Cancelled, reservationStep: RsRejected }
      else
        { ...o, status: Failed, reservationStep: RsRejected, failureReason: OutOfStock }

  /// BR-009: results that do not match the current stage are ignored. An UNKNOWN result
  /// only counts while the order still waits for the first answer.
  pure def canRecordAuthorizationResult(o: Order, out: Outcome): bool = and {
    o.status == Authorizing,
    if (out == OutUnknown) o.authorizationStep == AzRequested else true,
  }

  pure def recordAuthorizationResult(o: Order, out: Outcome): Order =
    if (out == OutUnknown)
      { ...o, authorizationStep: AzUnknown }
    else if (out == OutAuthorized)
      if (o.cancelRequested)
        { ...o, status: Compensating, authorizationStep: AzVoidRequested }
      else
        { ...o, status: Authorized, authorizationStep: AzAuthorized }
    else
      {
        ...o,
        status: Compensating,
        authorizationStep: AzDeclined,
        reservationStep: RsReleaseRequested,
        failureReason: if (o.cancelRequested) NoFailure else AuthorizationDeclined,
      }

  /// The pivot (BR-006): only an AUTHORIZED order, which never carries a cancel request.
  pure def canConfirm(o: Order): bool = o.status == Authorized

  pure def confirm(o: Order): Order =
    { ...o, status: Confirmed, authorizationStep: AzCaptureRequested }

  pure def canRecordCaptured(o: Order): bool = o.authorizationStep == AzCaptureRequested

  pure def recordCaptured(o: Order): Order = { ...o, authorizationStep: AzCaptured }

  pure def canRecordVoided(o: Order): bool = o.authorizationStep == AzVoidRequested

  pure def recordVoided(o: Order): Order =
    { ...o, authorizationStep: AzVoided, reservationStep: RsReleaseRequested }

  pure def canRecordReleased(o: Order): bool = o.reservationStep == RsReleaseRequested

  pure def recordReleased(o: Order): Order =
    {
      ...o,
      reservationStep: RsReleased,
      status: if (o.cancelRequested) Cancelled else Failed,
    }

  /// The saga (domain service order-saga): the commands an Order state asks for.
  /// They are written in the same step as the Order change (transactional outbox).
  pure def commandsFor(id: OrderId, o: Order): Set[Msg] =
    if (o.status == Reserving) Set(msg(MReserve, id, NoOutcome, o.quantity))
    else if (o.status == Authorizing and o.authorizationStep == AzRequested)
      Set(msg(MAuthorize, id, NoOutcome, 0))
    else if (o.status == Authorized) Set(msg(MConfirm, id, NoOutcome, 0))
    else if (o.authorizationStep == AzCaptureRequested) Set(msg(MCapture, id, NoOutcome, 0))
    else if (o.authorizationStep == AzVoidRequested) Set(msg(MVoid, id, NoOutcome, 0))
    else if (o.reservationStep == RsReleaseRequested) Set(msg(MRelease, id, NoOutcome, 0))
    else Set()

  // ---------------------------------------------------------------------------
  // Inventory: pure behaviours
  // ---------------------------------------------------------------------------

  pure def heldQuantity(inv: Inventory): int =
    inv.reservations.keys().fold(0, (acc, k) =>
      if (inv.reservations.get(k).status == Held) acc + inv.reservations.get(k).quantity else acc)

  pure def available(inv: Inventory): int = inv.onHand - heldQuantity(inv)

  /// Idempotent: an order that already has a record keeps it (its result is already sent).
  pure def canReserve(inv: Inventory, id: OrderId): bool =
    inv.reservations.get(id).status == NoRecord

  pure def reserve(inv: Inventory, id: OrderId, q: int): Inventory =
    {
      ...inv,
      reservations: inv.reservations.set(id, {
        status: if (available(inv) >= q) Held else Rejected,
        quantity: q,
      }),
    }

  pure def canRelease(inv: Inventory, id: OrderId): bool =
    inv.reservations.get(id).status == Held

  pure def release(inv: Inventory, id: OrderId): Inventory =
    { ...inv, reservations: inv.reservations.setBy(id, r => { ...r, status: Released }) }

  // ---------------------------------------------------------------------------
  // Payment: pure behaviours
  // ---------------------------------------------------------------------------

  pure def resultOf(d: GatewayDecision): PaymentStatus =
    if (d == Approve) PayAuthorized else PayDeclined

  pure def outcomeOf(d: GatewayDecision): Outcome =
    if (d == Approve) OutAuthorized else OutDeclined

  pure def capture(p: Payment): Payment =
    { status: PayCaptured, captureCount: p.captureCount + 1 }

  // ---------------------------------------------------------------------------
  // World transitions: guard (can…) + update (do…) per action
  // ---------------------------------------------------------------------------

  pure def withOrder(w: World, id: OrderId, o: Order): World =
    { ...w, orders: w.orders.set(id, o), network: w.network.union(commandsFor(id, o)) }

  pure def withInventory(w: World, id: OrderId, inv: Inventory, out: Set[Msg]): World =
    { ...w, inventory: w.inventory.set(SKU_OF.get(id), inv), network: w.network.union(out) }

  pure def withPayment(w: World, id: OrderId, p: Payment, out: Set[Msg]): World =
    { ...w, payments: w.payments.set(id, p), network: w.network.union(out) }

  pure def invOf(w: World, id: OrderId): Inventory = w.inventory.get(SKU_OF.get(id))

  pure def sent(w: World, m: Msg): bool = w.network.contains(m)

  // Customer: place an order (UC-001 submit-order / create-order).
  pure def canDoPlace(w: World, id: OrderId, q: int): bool =
    canPlace(w.orders.get(id)) and q >= 1

  pure def doPlace(w: World, id: OrderId, q: int): World =
    withOrder(w, id, place(w.orders.get(id), q))

  // Customer: cancel (UC-002 record-cancel-intent).
  pure def canDoCancel(w: World, id: OrderId): bool = canRequestCancel(w.orders.get(id))

  pure def doCancel(w: World, id: OrderId): World =
    withOrder(w, id, requestCancel(w.orders.get(id)))

  // Inventory handles a reserve command (UC-001 reserve-stock).
  pure def canInvReserve(w: World, id: OrderId, q: int): bool = and {
    sent(w, msg(MReserve, id, NoOutcome, q)),
    canReserve(invOf(w, id), id),
  }

  pure def doInvReserve(w: World, id: OrderId, q: int): World = {
    val inv2 = reserve(invOf(w, id), id, q)
    val out = if (inv2.reservations.get(id).status == Held) OutHeld else OutRejected
    withInventory(w, id, inv2, Set(msg(MReserveResult, id, out, 0)))
  }

  // Order handles the reservation result (apply-reservation-result).
  pure def canOrderOnReservation(w: World, id: OrderId, out: Outcome): bool = and {
    RESERVATION_OUTCOMES.contains(out),
    sent(w, msg(MReserveResult, id, out, 0)),
    canRecordReservationResult(w.orders.get(id)),
  }

  pure def doOrderOnReservation(w: World, id: OrderId, out: Outcome): World =
    withOrder(w, id, recordReservationResult(w.orders.get(id), out == OutHeld))

  // Payment handles an authorize command: one Payment per order (request-authorization).
  pure def canPayAuthorize(w: World, id: OrderId): bool = and {
    sent(w, msg(MAuthorize, id, NoOutcome, 0)),
    w.payments.get(id).status == NoPayment,
  }

  pure def doPayAuthorize(w: World, id: OrderId): World =
    withPayment(w, id, { ...w.payments.get(id), status: AuthPending }, Set())

  // Gateway: the request reaches the gateway, which decides once (ASM-003).
  // @srs-ref ASM-003: 決済代行サービスは、同じ注文 ID（冪等キー）の与信の依頼に対して、何度依頼されても同じ 1 件の与信として扱い、問い合わせにも同じ結果を返す。タイムアウトは与信の失敗を意味しない
  pure def canGatewayDecide(w: World, id: OrderId): bool = and {
    Set(AuthPending, AuthUnknown).contains(w.payments.get(id).status),
    w.gateway.get(id) == Undecided,
  }

  pure def doGatewayDecide(w: World, id: OrderId, d: GatewayDecision): World =
    { ...w, gateway: w.gateway.set(id, d) }

  // Payment receives the gateway's answer in time.
  pure def canPayRespond(w: World, id: OrderId): bool = and {
    w.payments.get(id).status == AuthPending,
    w.gateway.get(id) != Undecided,
  }

  pure def doPayRespond(w: World, id: OrderId): World = {
    val d = w.gateway.get(id)
    withPayment(w, id, { ...w.payments.get(id), status: resultOf(d) },
      Set(msg(MAuthResult, id, outcomeOf(d), 0)))
  }

  // Payment times out: the result is unknown (AuthorizationTimedOut).
  pure def canPayTimeout(w: World, id: OrderId): bool =
    w.payments.get(id).status == AuthPending

  pure def doPayTimeout(w: World, id: OrderId): World =
    withPayment(w, id, { ...w.payments.get(id), status: AuthUnknown },
      Set(msg(MAuthResult, id, OutUnknown, 0)))

  // Payment queries the gateway (query-payment-status). Also covers a late original answer.
  pure def canPayQuery(w: World, id: OrderId): bool = and {
    w.payments.get(id).status == AuthUnknown,
    w.gateway.get(id) != Undecided,
  }

  pure def doPayQuery(w: World, id: OrderId): World = doPayRespond(
    { ...w, payments: w.payments.setBy(id, p => { ...p, status: AuthPending }) }, id)

  // Order handles an authorization result (apply-authorization-result).
  pure def canOrderOnAuthorization(w: World, id: OrderId, out: Outcome): bool = and {
    AUTHORIZATION_OUTCOMES.contains(out),
    sent(w, msg(MAuthResult, id, out, 0)),
    canRecordAuthorizationResult(w.orders.get(id), out),
  }

  pure def doOrderOnAuthorization(w: World, id: OrderId, out: Outcome): World =
    withOrder(w, id, recordAuthorizationResult(w.orders.get(id), out))

  // Order confirms: the pivot (confirm-order).
  pure def canOrderConfirm(w: World, id: OrderId): bool = and {
    sent(w, msg(MConfirm, id, NoOutcome, 0)),
    canConfirm(w.orders.get(id)),
  }

  pure def doOrderConfirm(w: World, id: OrderId): World =
    withOrder(w, id, confirm(w.orders.get(id)))

  // Payment captures (capture-payment). Retries are the message staying in the soup.
  pure def canPayCapture(w: World, id: OrderId): bool = and {
    sent(w, msg(MCapture, id, NoOutcome, 0)),
    w.payments.get(id).status == PayAuthorized,
  }

  pure def doPayCapture(w: World, id: OrderId): World =
    withPayment(w, id, capture(w.payments.get(id)), Set(msg(MCaptured, id, NoOutcome, 0)))

  pure def canOrderOnCaptured(w: World, id: OrderId): bool = and {
    sent(w, msg(MCaptured, id, NoOutcome, 0)),
    canRecordCaptured(w.orders.get(id)),
  }

  pure def doOrderOnCaptured(w: World, id: OrderId): World =
    withOrder(w, id, recordCaptured(w.orders.get(id)))

  // Payment voids the authorization (void-authorization).
  pure def canPayVoid(w: World, id: OrderId): bool = and {
    sent(w, msg(MVoid, id, NoOutcome, 0)),
    w.payments.get(id).status == PayAuthorized,
  }

  pure def doPayVoid(w: World, id: OrderId): World =
    withPayment(w, id, { ...w.payments.get(id), status: PayVoided },
      Set(msg(MVoided, id, NoOutcome, 0)))

  pure def canOrderOnVoided(w: World, id: OrderId): bool = and {
    sent(w, msg(MVoided, id, NoOutcome, 0)),
    canRecordVoided(w.orders.get(id)),
  }

  pure def doOrderOnVoided(w: World, id: OrderId): World =
    withOrder(w, id, recordVoided(w.orders.get(id)))

  // Inventory releases the reservation (release-reservation).
  pure def canInvRelease(w: World, id: OrderId): bool = and {
    sent(w, msg(MRelease, id, NoOutcome, 0)),
    canRelease(invOf(w, id), id),
  }

  pure def doInvRelease(w: World, id: OrderId): World =
    withInventory(w, id, release(invOf(w, id), id), Set(msg(MReleased, id, NoOutcome, 0)))

  pure def canOrderOnReleased(w: World, id: OrderId): bool = and {
    sent(w, msg(MReleased, id, NoOutcome, 0)),
    canRecordReleased(w.orders.get(id)),
  }

  pure def doOrderOnReleased(w: World, id: OrderId): World =
    withOrder(w, id, recordReleased(w.orders.get(id)))

  /// Some system (non-customer) action is enabled for the order. Customers may stop
  /// acting at any time; the system must not (ASM-001, ASM-002, ASM-004).
  pure def systemEnabledFor(w: World, id: OrderId): bool = or {
    1.to(MAX_QTY).exists(q => canInvReserve(w, id, q)),
    RESERVATION_OUTCOMES.exists(out => canOrderOnReservation(w, id, out)),
    canPayAuthorize(w, id),
    canGatewayDecide(w, id),
    canPayRespond(w, id),
    canPayTimeout(w, id),
    canPayQuery(w, id),
    AUTHORIZATION_OUTCOMES.exists(out => canOrderOnAuthorization(w, id, out)),
    canOrderConfirm(w, id),
    canPayCapture(w, id),
    canOrderOnCaptured(w, id),
    canPayVoid(w, id),
    canOrderOnVoided(w, id),
    canInvRelease(w, id),
    canOrderOnReleased(w, id),
  }

  // ---------------------------------------------------------------------------
  // Initial state
  // ---------------------------------------------------------------------------

  pure val INIT_ORDER: Order = {
    status: Unplaced,
    cancelRequested: false,
    reservationStep: RsNone,
    authorizationStep: AzNotRequested,
    failureReason: NoFailure,
    quantity: 0,
  }

  action init: bool = all {
    world' = {
      orders: ORDERS.mapBy(_ => INIT_ORDER),
      inventory: SKUS.mapBy(s => {
        onHand: ON_HAND.get(s),
        reservations: ORDERS.mapBy(_ => { status: NoRecord, quantity: 0 }),
      }),
      payments: ORDERS.mapBy(_ => { status: NoPayment, captureCount: 0 }),
      gateway: ORDERS.mapBy(_ => Undecided),
      network: Set(),
    },
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  action placeOrder(id: OrderId, q: int): bool = all {
    canDoPlace(world, id, q), world' = doPlace(world, id, q) }
  action cancelOrder(id: OrderId): bool = all {
    canDoCancel(world, id), world' = doCancel(world, id) }
  action invReserve(id: OrderId, q: int): bool = all {
    canInvReserve(world, id, q), world' = doInvReserve(world, id, q) }
  action orderOnReservation(id: OrderId, out: Outcome): bool = all {
    canOrderOnReservation(world, id, out), world' = doOrderOnReservation(world, id, out) }
  action payAuthorize(id: OrderId): bool = all {
    canPayAuthorize(world, id), world' = doPayAuthorize(world, id) }
  action gatewayDecide(id: OrderId, d: GatewayDecision): bool = all {
    canGatewayDecide(world, id), d != Undecided, world' = doGatewayDecide(world, id, d) }
  action payRespond(id: OrderId): bool = all {
    canPayRespond(world, id), world' = doPayRespond(world, id) }
  action payTimeout(id: OrderId): bool = all {
    canPayTimeout(world, id), world' = doPayTimeout(world, id) }
  action payQuery(id: OrderId): bool = all {
    canPayQuery(world, id), world' = doPayQuery(world, id) }
  action orderOnAuthorization(id: OrderId, out: Outcome): bool = all {
    canOrderOnAuthorization(world, id, out), world' = doOrderOnAuthorization(world, id, out) }
  action orderConfirm(id: OrderId): bool = all {
    canOrderConfirm(world, id), world' = doOrderConfirm(world, id) }
  action payCapture(id: OrderId): bool = all {
    canPayCapture(world, id), world' = doPayCapture(world, id) }
  action orderOnCaptured(id: OrderId): bool = all {
    canOrderOnCaptured(world, id), world' = doOrderOnCaptured(world, id) }
  action payVoid(id: OrderId): bool = all {
    canPayVoid(world, id), world' = doPayVoid(world, id) }
  action orderOnVoided(id: OrderId): bool = all {
    canOrderOnVoided(world, id), world' = doOrderOnVoided(world, id) }
  action invRelease(id: OrderId): bool = all {
    canInvRelease(world, id), world' = doInvRelease(world, id) }
  action orderOnReleased(id: OrderId): bool = all {
    canOrderOnReleased(world, id), world' = doOrderOnReleased(world, id) }

  action customerStep: bool = {
    nondet id = ORDERS.oneOf()
    nondet q = 1.to(MAX_QTY).oneOf()
    any { placeOrder(id, q), cancelOrder(id) }
  }

  /// Every system action changes `world`; none is a no-op. Each one moves a component
  /// forward in a finite order (status, steps, records, network), so the system part
  /// always terminates. That is what makes the quiescence form of EVC-00x valid.
  action systemStepFor(id: OrderId): bool = {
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
      orderOnAuthorization(id, authOut),
      orderConfirm(id),
      payCapture(id),
      orderOnCaptured(id),
      payVoid(id),
      orderOnVoided(id),
      invRelease(id),
      orderOnReleased(id),
    }
  }

  action systemStep: bool = {
    nondet id = ORDERS.oneOf()
    systemStepFor(id)
  }

  /// Nothing left for the system to do: stutter. TLA+ semantics allows stuttering
  /// anyway; restricting it to quiescence keeps it from hiding enabled work.
  val quiescent: bool = ORDERS.forall(id => not(systemEnabledFor(world, id)))

  action idle: bool = all { quiescent, world' = world }

  action step: bool = any { customerStep, systemStep, idle }

  // ---------------------------------------------------------------------------
  // Helpers for properties
  // ---------------------------------------------------------------------------

  val orders: OrderId -> Order = world.orders
  val payments: OrderId -> Payment = world.payments

  def order(id: OrderId): Order = world.orders.get(id)
  def reservation(id: OrderId): Reservation =
    world.inventory.get(SKU_OF.get(id)).reservations.get(id)
  def payment(id: OrderId): Payment = world.payments.get(id)

  def placed(id: OrderId): bool = order(id).status != Unplaced
  def terminal(id: OrderId): bool = Set(Confirmed, Cancelled, Failed).contains(order(id).status)

  /// Live authorization, or one whose result is not known yet (SAF-003).
  pure val LIVE_OR_PENDING: Set[PaymentStatus] =
    Set(AuthPending, AuthUnknown, PayAuthorized, PayCaptured)

  def reservationGone(id: OrderId): bool =
    Set(NoRecord, Rejected, Released).contains(reservation(id).status)

  def authorizationGone(id: OrderId): bool =
    Set(NoPayment, PayDeclined, PayVoided).contains(payment(id).status)

  // ---------------------------------------------------------------------------
  // Safety: SAF-001 .. SAF-004 (srs.md non-functional-requirements)
  // ---------------------------------------------------------------------------

  /// SAF-001: a capture only for a confirmed order, at most once per order.
  /// One Payment per order (keyed by order ID), so the per-order sum is captureCount.
  // @srs-ref SAF-001: 課金は確定した注文にだけ、高々 1 回行う
  val SAF_001: bool = ORDERS.forall(id => and {
    payment(id).captureCount >= 1 implies order(id).status == Confirmed,
    payment(id).captureCount <= 1,
  })

  /// SAF-002: a confirmed order has a HELD reservation of its quantity and a live authorization.
  // @srs-ref SAF-002: 確定した注文には、対応する在庫の引き当てと有効な与信がある
  val SAF_002: bool = ORDERS.forall(id =>
    order(id).status == Confirmed implies and {
      reservation(id).status == Held,
      reservation(id).quantity == order(id).quantity,
      Set(PayAuthorized, PayCaptured).contains(payment(id).status),
    })

  /// SAF-003: while an authorization is live or its result is unknown, the stock stays held.
  // @srs-ref SAF-003: 有効な与信、または結果の定まらない与信がある間は、在庫の引き当てを戻さない
  val SAF_003: bool = ORDERS.forall(id =>
    LIVE_OR_PENDING.contains(payment(id).status) implies reservation(id).status == Held)

  /// SAF-004: a cancelled or failed order leaves no reservation and no live authorization.
  // @srs-ref SAF-004: 取消済み・不成立の注文は、在庫の引き当ても有効な与信も残さない
  val SAF_004: bool = ORDERS.forall(id =>
    Set(Cancelled, Failed).contains(order(id).status) implies
      (reservationGone(id) and authorizationGone(id)))

  val SAFETY: bool = SAF_001 and SAF_002 and SAF_003 and SAF_004

  // ---------------------------------------------------------------------------
  // Eventual consistency: EVC-001 .. EVC-004
  //
  // Two forms each:
  //  * EVC_00x_quiescent — a state invariant: whenever the system has nothing left to
  //    do, the goal holds. Under weak fairness of systemStep (ASM-001/002/004) and
  //    termination of the system part, this is equivalent to the temporal property,
  //    because every goal below is stable (once true, it stays true).
  //  * EVC_00x — the temporal property itself, under weak fairness of systemStep.
  // ---------------------------------------------------------------------------

  def evc001Goal(id: OrderId): bool = placed(id) implies terminal(id)

  def evc002Goal(id: OrderId): bool =
    order(id).cancelRequested implies and {
      order(id).status == Cancelled,
      reservationGone(id),
      authorizationGone(id),
    }

  def evc003Goal(id: OrderId): bool =
    order(id).status == Confirmed implies payment(id).status == PayCaptured

  /// EVC-004 is about a payment that has been AUTH_UNKNOWN: it must not stay unknown, and
  /// the order must learn the result. At quiescence: no payment is unknown and no order
  /// still records UNKNOWN.
  def evc004Settled(id: OrderId): bool = and {
    payment(id).status != AuthUnknown,
    order(id).authorizationStep != AzUnknown,
  }

  val EVC_001_quiescent: bool = quiescent implies ORDERS.forall(id => evc001Goal(id))
  val EVC_002_quiescent: bool = quiescent implies ORDERS.forall(id => evc002Goal(id))
  val EVC_003_quiescent: bool = quiescent implies ORDERS.forall(id => evc003Goal(id))
  val EVC_004_quiescent: bool = quiescent implies ORDERS.forall(id => evc004Settled(id))

  val EVENTUAL_AT_QUIESCENCE: bool =
    EVC_001_quiescent and EVC_002_quiescent and EVC_003_quiescent and EVC_004_quiescent

  /// ASM-001 (delivery), ASM-002 (query resolves), ASM-004 (capture/void succeed):
  /// the system keeps taking steps while it has any to take. Customers are not fair.
  // @srs-ref ASM-001: 送り手は、応答が届くまでメッセージを送り直し続ける。送り直し続けたメッセージは、いずれ受け手に届く（メッセージ配送の公平性）
  // @srs-ref ASM-002: 決済代行サービスへの状態の問い合わせを繰り返せば、いずれ成功か失敗のどちらかに定まった結果が返る
  // @srs-ref ASM-004: 有効な与信に対する売上の確定と与信の取消は、再試行を続ければいずれ成功する。決済代行サービスは、同じ冪等キーの売上の確定・取消を 1 回分として扱う
  temporal systemFairness: bool = systemStep.weakFair(Set(world))

  // @srs-ref EVC-001: 受け付けた注文は、いずれ確定・取消済み・不成立のいずれかで終わる
  temporal EVC_001: bool = systemFairness implies
    ORDERS.forall(id => always(placed(id) implies eventually(terminal(id))))

  // @srs-ref EVC-002: キャンセルを受け付けた注文は、いずれ与信の取消と引き当ての戻しが済む
  temporal EVC_002: bool = systemFairness implies
    ORDERS.forall(id => always(order(id).cancelRequested implies eventually(and {
      order(id).status == Cancelled, reservationGone(id), authorizationGone(id),
    })))

  // @srs-ref EVC-003: 確定した注文は、いずれ売上が確定する
  temporal EVC_003: bool = systemFairness implies
    ORDERS.forall(id => always(
      order(id).status == Confirmed implies eventually(payment(id).status == PayCaptured)))

  // @srs-ref EVC-004: 与信の結果不明は、いずれ成功か失敗に定まる
  temporal EVC_004: bool = systemFairness implies
    ORDERS.forall(id => always(
      payment(id).status == AuthUnknown implies eventually(and {
        Set(PayAuthorized, PayDeclined, PayVoided, PayCaptured).contains(payment(id).status),
        order(id).authorizationStep != AzUnknown,
      })))

  // ---------------------------------------------------------------------------
  // Intra-aggregate invariants (srs.md domain-model invariants)
  // Not modelled: amounts (INV-ORD-001 amount part, INV-PAY-001).
  // INV-INV-002 holds by construction: reservations is a map keyed by order ID.
  // ---------------------------------------------------------------------------

  def ordersWhere(p: Order => bool): bool = ORDERS.forall(id => p(order(id)))

  // @srs-ref INV-ORD-001: 注文の数量は 1 以上、金額は 1 以上
  val INV_ORD_001: bool = ordersWhere(o => o.status != Unplaced implies o.quantity >= 1)

  // @srs-ref INV-ORD-002: RESERVING の注文は、引き当ての結果を待っており、与信を依頼していない
  val INV_ORD_002: bool = ordersWhere(o => o.status == Reserving implies and {
    o.reservationStep == RsRequested, o.authorizationStep == AzNotRequested,
    o.failureReason == NoFailure,
  })

  // @srs-ref INV-ORD-003: AUTHORIZING の注文は、引き当て済みで、与信の結果を待っている（結果不明を含む）
  val INV_ORD_003: bool = ordersWhere(o => o.status == Authorizing implies and {
    o.reservationStep == RsHeld, Set(AzRequested, AzUnknown).contains(o.authorizationStep),
    o.failureReason == NoFailure,
  })

  // @srs-ref INV-ORD-004: AUTHORIZED の注文は、引き当てと与信の成功を知っており、キャンセル要求はない。キャンセル要求を受けたら同じ操作で COMPENSATING に移る
  val INV_ORD_004: bool = ordersWhere(o => o.status == Authorized implies and {
    o.reservationStep == RsHeld, o.authorizationStep == AzAuthorized,
    not(o.cancelRequested), o.failureReason == NoFailure,
  })

  // @srs-ref INV-ORD-005: CONFIRMED の注文は、引き当てと与信の成功を知っており、売上の確定を依頼済み。キャンセル要求はない
  val INV_ORD_005: bool = ordersWhere(o => o.status == Confirmed implies and {
    o.reservationStep == RsHeld,
    Set(AzCaptureRequested, AzCaptured).contains(o.authorizationStep),
    not(o.cancelRequested), o.failureReason == NoFailure,
  })

  // @srs-ref INV-ORD-006: COMPENSATING の注文は、キャンセル要求か不成立の理由を持つ。与信の取消を待つ間は引き当てを戻さず、 引き当ての戻しを依頼するのは、与信が有効でない（依頼していない・失敗・取消済み）と知った後だけ
  val INV_ORD_006: bool = ordersWhere(o => o.status == Compensating implies and {
    o.cancelRequested or o.failureReason != NoFailure,
    or {
      o.reservationStep == RsHeld and o.authorizationStep == AzVoidRequested,
      o.reservationStep == RsReleaseRequested
        and Set(AzNotRequested, AzDeclined, AzVoided).contains(o.authorizationStep),
    },
  })

  // @srs-ref INV-ORD-007: CANCELLED の注文は、キャンセル要求を受け付けており、引き当ても有効な与信も残していないと知っている
  val INV_ORD_007: bool = ordersWhere(o => o.status == Cancelled implies and {
    o.cancelRequested, o.failureReason == NoFailure,
    Set(RsRejected, RsReleased).contains(o.reservationStep),
    Set(AzNotRequested, AzDeclined, AzVoided).contains(o.authorizationStep),
  })

  // @srs-ref INV-ORD-008: FAILED の注文は、キャンセル要求がなく、在庫不足なら引き当てを拒否されて与信を依頼しておらず、与信失敗なら引き当てを戻している
  val INV_ORD_008: bool = ordersWhere(o => o.status == Failed implies and {
    not(o.cancelRequested),
    or {
      o.failureReason == OutOfStock and o.reservationStep == RsRejected
        and o.authorizationStep == AzNotRequested,
      o.failureReason == AuthorizationDeclined and o.reservationStep == RsReleased
        and o.authorizationStep == AzDeclined,
    },
  })

  // @srs-ref INV-ORD-009: キャンセル要求と不成立の理由を同時に持たない
  val INV_ORD_009: bool = ordersWhere(o => not(o.cancelRequested and o.failureReason != NoFailure))

  // @srs-ref INV-INV-001: HELD の引当記録の数量の合計は、在庫数を超えない
  val INV_INV_001: bool = SKUS.forall(s =>
    heldQuantity(world.inventory.get(s)) <= world.inventory.get(s).onHand)

  // @srs-ref INV-INV-003: 引当記録の数量は 1 以上、在庫数は 0 以上
  val INV_INV_003: bool = SKUS.forall(s => and {
    world.inventory.get(s).onHand >= 0,
    ORDERS.forall(id => world.inventory.get(s).reservations.get(id).status != NoRecord
      implies world.inventory.get(s).reservations.get(id).quantity >= 1),
  })

  // @srs-ref INV-PAY-002: 1 つの決済で売上を確定するのは 1 回まで
  val INV_PAY_002: bool = ORDERS.forall(id => payment(id).captureCount <= 1)

  // @srs-ref INV-PAY-003: CAPTURED のときだけ、売上を 1 回確定している
  val INV_PAY_003: bool = ORDERS.forall(id =>
    (payment(id).status == PayCaptured) == (payment(id).captureCount == 1))

  val INVARIANTS: bool = and {
    INV_ORD_001, INV_ORD_002, INV_ORD_003, INV_ORD_004, INV_ORD_005,
    INV_ORD_006, INV_ORD_007, INV_ORD_008, INV_ORD_009,
    INV_INV_001, INV_INV_003, INV_PAY_002, INV_PAY_003,
  }

  /// Everything that must hold in every reachable state.
  val ALL_STATE_PROPERTIES: bool = SAFETY and EVENTUAL_AT_QUIESCENCE and INVARIANTS

  // ---------------------------------------------------------------------------
  // Witnesses: target states that must be reachable (positive predicates)
  // ---------------------------------------------------------------------------

  def someOrder(p: Order => bool): bool = ORDERS.exists(id => p(order(id)))

  val wConfirmedAndCaptured: bool =
    ORDERS.exists(id => order(id).authorizationStep == AzCaptured)
  val wFailedOutOfStock: bool = someOrder(o => o.failureReason == OutOfStock)
  val wFailedDeclined: bool = someOrder(o => o.status == Failed and o.failureReason == AuthorizationDeclined)
  val wCancelledBeforeAuthorization: bool =
    someOrder(o => o.status == Cancelled and o.authorizationStep == AzNotRequested
      and o.reservationStep == RsReleased)
  val wCancelledAfterVoid: bool = someOrder(o => o.status == Cancelled and o.authorizationStep == AzVoided)
  val wCancelledAfterDecline: bool = someOrder(o => o.status == Cancelled and o.authorizationStep == AzDeclined)
  val wCancelledOutOfStock: bool = someOrder(o => o.status == Cancelled and o.reservationStep == RsRejected)
  val wUnknownThenConfirmed: bool = ORDERS.exists(id =>
    order(id).status == Confirmed and world.network.contains(msg(MAuthResult, id, OutUnknown, 0)))
  val wUnknownThenCancelled: bool = ORDERS.exists(id =>
    order(id).status == Cancelled and world.network.contains(msg(MAuthResult, id, OutUnknown, 0)))
  val wCancelWhileAuthorized: bool = ORDERS.exists(id =>
    order(id).status == Cancelled and world.network.contains(msg(MConfirm, id, NoOutcome, 0)))
  val wContention: bool = SKUS.exists(s => ORDERS.exists(a => ORDERS.exists(b => and {
    a != b, SKU_OF.get(a) == s, SKU_OF.get(b) == s,
    reservation(a).status == Held, reservation(b).status == Rejected,
  })))
  val wQuiescentAllPlaced: bool = quiescent and ORDERS.forall(id => placed(id))
}

/// Instance for simulation: 3 orders contend for 2 units of one SKU, quantities 1..2.
module order_saga_run {
  import order_saga(
    ORDERS = Set("o1", "o2", "o3"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A", "o2" -> "A", "o3" -> "A"),
    ON_HAND = Map("A" -> 2),
    MAX_QTY = 2,
  ).*
}

/// Instance for bounded model checking: 2 orders contend for 1 unit of one SKU.
module order_saga_verify {
  import order_saga(
    ORDERS = Set("o1", "o2"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A", "o2" -> "A"),
    ON_HAND = Map("A" -> 1),
    MAX_QTY = 1,
  ).*
}

/// Smallest instance, for the temporal properties: 1 order, 1 unit.
module order_saga_single {
  import order_saga(
    ORDERS = Set("o1"),
    SKUS = Set("A"),
    SKU_OF = Map("o1" -> "A"),
    ON_HAND = Map("A" -> 1),
    MAX_QTY = 1,
  ).*
}
