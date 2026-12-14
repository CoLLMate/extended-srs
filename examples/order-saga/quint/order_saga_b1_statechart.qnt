// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Self-contained single-order (1 order, 1 SKU, stock 1, qty 1) Quint model for statechart-qnt.
 * Mirrors `order_saga_single` in `./order_saga.qnt` without `const` declarations (so statechart-qnt
 * does not emit unused CONSTANT lines into TLC's .cfg) and with named actions in `step` plus
 * `invariant` declarations for every state property (SAF-001..004, EVC-001..004 quiescent, INV-*).
 */
module order_saga_b1_statechart {
  // Single-order instance parameters (matching order_saga_single)
  pure val ON_HAND: int = 1
  pure val QTY: int = 1

  // OrderStatus
  pure val Unplaced: str = "Unplaced"
  pure val Reserving: str = "Reserving"
  pure val Authorizing: str = "Authorizing"
  pure val Authorized: str = "Authorized"
  pure val Confirmed: str = "Confirmed"
  pure val Compensating: str = "Compensating"
  pure val Cancelled: str = "Cancelled"
  pure val Failed: str = "Failed"

  // ReservationStep
  pure val RsNone: str = "RsNone"
  pure val RsRequested: str = "RsRequested"
  pure val RsHeld: str = "RsHeld"
  pure val RsRejected: str = "RsRejected"
  pure val RsReleaseRequested: str = "RsReleaseRequested"
  pure val RsReleased: str = "RsReleased"

  // AuthorizationStep
  pure val AzNotRequested: str = "AzNotRequested"
  pure val AzRequested: str = "AzRequested"
  pure val AzUnknown: str = "AzUnknown"
  pure val AzAuthorized: str = "AzAuthorized"
  pure val AzDeclined: str = "AzDeclined"
  pure val AzVoidRequested: str = "AzVoidRequested"
  pure val AzVoided: str = "AzVoided"
  pure val AzCaptureRequested: str = "AzCaptureRequested"
  pure val AzCaptured: str = "AzCaptured"

  // FailureReason
  pure val NoFailure: str = "NoFailure"
  pure val OutOfStock: str = "OutOfStock"
  pure val AuthorizationDeclined: str = "AuthorizationDeclined"

  // ReservationStatus (Inventory)
  pure val NoRecord: str = "NoRecord"
  pure val Held: str = "Held"
  pure val Rejected: str = "Rejected"
  pure val Released: str = "Released"

  // PaymentStatus
  pure val NoPayment: str = "NoPayment"
  pure val AuthPending: str = "AuthPending"
  pure val AuthUnknown: str = "AuthUnknown"
  pure val PayAuthorized: str = "PayAuthorized"
  pure val PayDeclined: str = "PayDeclined"
  pure val PayVoided: str = "PayVoided"
  pure val PayCaptured: str = "PayCaptured"

  // GatewayDecision
  pure val Undecided: str = "Undecided"
  pure val Approve: str = "Approve"
  pure val Decline: str = "Decline"

  // Messages (at-least-once message soup, single order)
  pure val MReserve: str = "MReserve"
  pure val MReserveHeld: str = "MReserveHeld"
  pure val MReserveRejected: str = "MReserveRejected"
  pure val MAuthorize: str = "MAuthorize"
  pure val MAuthAuthorized: str = "MAuthAuthorized"
  pure val MAuthDeclined: str = "MAuthDeclined"
  pure val MAuthUnknown: str = "MAuthUnknown"
  pure val MConfirm: str = "MConfirm"
  pure val MCapture: str = "MCapture"
  pure val MCaptured: str = "MCaptured"
  pure val MVoid: str = "MVoid"
  pure val MVoided: str = "MVoided"
  pure val MRelease: str = "MRelease"
  pure val MReleased: str = "MReleased"

  // State variables
  var orderStatus: str
  var cancelRequested: bool
  var reservationStep: str
  var authorizationStep: str
  var failureReason: str
  var orderQty: int
  var invStatus: str
  var invQty: int
  var payStatus: str
  var captureCount: int
  var gateway: str
  var network: Set[str]

  // Helpers
  pure def commandsFor(st: str, az: str, rs: str): Set[str] =
    if (st == Reserving) Set(MReserve)
    else if (st == Authorizing and az == AzRequested) Set(MAuthorize)
    else if (st == Authorized) Set(MConfirm)
    else if (az == AzCaptureRequested) Set(MCapture)
    else if (az == AzVoidRequested) Set(MVoid)
    else if (rs == RsReleaseRequested) Set(MRelease)
    else Set()

  val heldQty: int = if (invStatus == Held) invQty else 0
  val available: int = ON_HAND - heldQty

  val canReserveStock: bool = network.contains(MReserve) and invStatus == NoRecord
  val canRecordResHeld: bool = network.contains(MReserveHeld) and orderStatus == Reserving
  val canRecordResRejected: bool = network.contains(MReserveRejected) and orderStatus == Reserving
  val canStartAuth: bool = network.contains(MAuthorize) and payStatus == NoPayment
  val canGatewayDecide: bool = Set(AuthPending, AuthUnknown).contains(payStatus) and gateway == Undecided
  val canPayRespond: bool = payStatus == AuthPending and gateway != Undecided
  val canPayTimeout: bool = payStatus == AuthPending
  val canPayQuery: bool = payStatus == AuthUnknown and gateway != Undecided
  val canRecordAuthAuthorized: bool = network.contains(MAuthAuthorized) and orderStatus == Authorizing
  val canRecordAuthDeclined: bool = network.contains(MAuthDeclined) and orderStatus == Authorizing
  val canRecordAuthUnknown: bool =
    network.contains(MAuthUnknown) and orderStatus == Authorizing and authorizationStep == AzRequested
  val canConfirmOrder: bool = network.contains(MConfirm) and orderStatus == Authorized
  val canCapturePayment: bool = network.contains(MCapture) and payStatus == PayAuthorized
  val canRecordCaptured: bool = network.contains(MCaptured) and authorizationStep == AzCaptureRequested
  val canVoidAuth: bool = network.contains(MVoid) and payStatus == PayAuthorized
  val canRecordVoided: bool = network.contains(MVoided) and authorizationStep == AzVoidRequested
  val canReleaseStock: bool = network.contains(MRelease) and invStatus == Held
  val canRecordReleased: bool = network.contains(MReleased) and reservationStep == RsReleaseRequested

  val systemEnabled: bool = or {
    canReserveStock,
    canRecordResHeld,
    canRecordResRejected,
    canStartAuth,
    canGatewayDecide,
    canPayRespond,
    canPayTimeout,
    canPayQuery,
    canRecordAuthAuthorized,
    canRecordAuthDeclined,
    canRecordAuthUnknown,
    canConfirmOrder,
    canCapturePayment,
    canRecordCaptured,
    canVoidAuth,
    canRecordVoided,
    canReleaseStock,
    canRecordReleased,
  }

  val quiescent: bool = not(systemEnabled)

  action init = all {
    orderStatus' = Unplaced,
    cancelRequested' = false,
    reservationStep' = RsNone,
    authorizationStep' = AzNotRequested,
    failureReason' = NoFailure,
    orderQty' = 0,
    invStatus' = NoRecord,
    invQty' = 0,
    payStatus' = NoPayment,
    captureCount' = 0,
    gateway' = Undecided,
    network' = Set(),
  }

  action PlaceOrder = all {
    orderStatus == Unplaced,
    orderStatus' = Reserving,
    cancelRequested' = cancelRequested,
    reservationStep' = RsRequested,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = QTY,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MReserve)),
  }

  action CancelOrder = all {
    Set(Reserving, Authorizing, Authorized).contains(orderStatus),
    not(cancelRequested),
    failureReason == NoFailure,
    orderStatus' = if (orderStatus == Authorized) Compensating else orderStatus,
    cancelRequested' = true,
    reservationStep' = reservationStep,
    authorizationStep' = if (orderStatus == Authorized) AzVoidRequested else authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = if (orderStatus == Authorized) network.union(Set(MVoid)) else network,
  }

  action ReserveStock = all {
    canReserveStock,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = if (available >= orderQty) Held else Rejected,
    invQty' = orderQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(if (available >= orderQty) MReserveHeld else MReserveRejected)),
  }

  action RecordReservationHeld = all {
    canRecordResHeld,
    orderStatus' = if (cancelRequested) Compensating else Authorizing,
    cancelRequested' = cancelRequested,
    reservationStep' = if (cancelRequested) RsReleaseRequested else RsHeld,
    authorizationStep' = if (cancelRequested) authorizationStep else AzRequested,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(if (cancelRequested) MRelease else MAuthorize)),
  }

  action RecordReservationRejected = all {
    canRecordResRejected,
    orderStatus' = if (cancelRequested) Cancelled else Failed,
    cancelRequested' = cancelRequested,
    reservationStep' = RsRejected,
    authorizationStep' = authorizationStep,
    failureReason' = if (cancelRequested) failureReason else OutOfStock,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  action StartAuthorization = all {
    canStartAuth,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = AuthPending,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  action GatewayApprove = all {
    canGatewayDecide,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = Approve,
    network' = network,
  }

  action GatewayDecline = all {
    canGatewayDecide,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = Decline,
    network' = network,
  }

  action PaymentRespond = all {
    canPayRespond,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = if (gateway == Approve) PayAuthorized else PayDeclined,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(if (gateway == Approve) MAuthAuthorized else MAuthDeclined)),
  }

  action PaymentTimeout = all {
    canPayTimeout,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = AuthUnknown,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MAuthUnknown)),
  }

  action PaymentQuery = all {
    canPayQuery,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = if (gateway == Approve) PayAuthorized else PayDeclined,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(if (gateway == Approve) MAuthAuthorized else MAuthDeclined)),
  }

  action RecordAuthAuthorized = all {
    canRecordAuthAuthorized,
    orderStatus' = if (cancelRequested) Compensating else Authorized,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = if (cancelRequested) AzVoidRequested else AzAuthorized,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(if (cancelRequested) MVoid else MConfirm)),
  }

  action RecordAuthDeclined = all {
    canRecordAuthDeclined,
    orderStatus' = Compensating,
    cancelRequested' = cancelRequested,
    reservationStep' = RsReleaseRequested,
    authorizationStep' = AzDeclined,
    failureReason' = if (cancelRequested) NoFailure else AuthorizationDeclined,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MRelease)),
  }

  action RecordAuthUnknown = all {
    canRecordAuthUnknown,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = AzUnknown,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  action ConfirmOrder = all {
    canConfirmOrder,
    orderStatus' = Confirmed,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = AzCaptureRequested,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MCapture)),
  }

  action CapturePayment = all {
    canCapturePayment,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = PayCaptured,
    captureCount' = captureCount + 1,
    gateway' = gateway,
    network' = network.union(Set(MCaptured)),
  }

  action RecordCaptured = all {
    canRecordCaptured,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = AzCaptured,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  action VoidAuthorization = all {
    canVoidAuth,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = PayVoided,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MVoided)),
  }

  action RecordVoided = all {
    canRecordVoided,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = RsReleaseRequested,
    authorizationStep' = AzVoided,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MRelease)),
  }

  action ReleaseStock = all {
    canReleaseStock,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = Released,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MReleased)),
  }

  action RecordReleased = all {
    canRecordReleased,
    orderStatus' = if (cancelRequested) Cancelled else Failed,
    cancelRequested' = cancelRequested,
    reservationStep' = RsReleased,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  action Done = all {
    quiescent,
    orderStatus' = orderStatus,
    cancelRequested' = cancelRequested,
    reservationStep' = reservationStep,
    authorizationStep' = authorizationStep,
    failureReason' = failureReason,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network,
  }

  // B1: treat UNKNOWN authorization result as a decline (breaks SAF_003).
  action BugTimeoutAsDecline = all {
    canRecordAuthUnknown,
    orderStatus' = Compensating,
    cancelRequested' = cancelRequested,
    reservationStep' = RsReleaseRequested,
    authorizationStep' = AzDeclined,
    failureReason' = if (cancelRequested) NoFailure else AuthorizationDeclined,
    orderQty' = orderQty,
    invStatus' = invStatus,
    invQty' = invQty,
    payStatus' = payStatus,
    captureCount' = captureCount,
    gateway' = gateway,
    network' = network.union(Set(MRelease)),
  }

  action step = any {
    PlaceOrder,
    CancelOrder,
    ReserveStock,
    RecordReservationHeld,
    RecordReservationRejected,
    StartAuthorization,
    GatewayApprove,
    GatewayDecline,
    PaymentRespond,
    PaymentTimeout,
    PaymentQuery,
    RecordAuthAuthorized,
    RecordAuthDeclined,
    RecordAuthUnknown,
    ConfirmOrder,
    CapturePayment,
    RecordCaptured,
    VoidAuthorization,
    RecordVoided,
    ReleaseStock,
    RecordReleased,
    BugTimeoutAsDecline,
    Done,
  }

  // ---------------------------------------------------------------------------
  // Invariants (all state properties from order_saga.qnt)
  // ---------------------------------------------------------------------------

  pure val LIVE_OR_PENDING: Set[str] = Set(AuthPending, AuthUnknown, PayAuthorized, PayCaptured)
  val reservationGone: bool = Set(NoRecord, Rejected, Released).contains(invStatus)
  val authorizationGone: bool = Set(NoPayment, PayDeclined, PayVoided).contains(payStatus)
  val placed: bool = orderStatus != Unplaced
  val terminal: bool = Set(Confirmed, Cancelled, Failed).contains(orderStatus)

  invariant SAF_001 = and {
    captureCount >= 1 implies orderStatus == Confirmed,
    captureCount <= 1,
  }

  invariant SAF_002 =
    orderStatus == Confirmed implies and {
      invStatus == Held,
      invQty == orderQty,
      Set(PayAuthorized, PayCaptured).contains(payStatus),
    }

  invariant SAF_003 =
    LIVE_OR_PENDING.contains(payStatus) implies invStatus == Held

  invariant SAF_004 =
    Set(Cancelled, Failed).contains(orderStatus) implies (reservationGone and authorizationGone)

  invariant EVC_001_quiescent = quiescent implies (placed implies terminal)

  invariant EVC_002_quiescent =
    quiescent implies (cancelRequested implies and {
      orderStatus == Cancelled,
      reservationGone,
      authorizationGone,
    })

  invariant EVC_003_quiescent =
    quiescent implies (orderStatus == Confirmed implies payStatus == PayCaptured)

  invariant EVC_004_quiescent =
    quiescent implies (payStatus != AuthUnknown and authorizationStep != AzUnknown)

  invariant INV_ORD_001 = orderStatus != Unplaced implies orderQty >= 1
  invariant INV_ORD_002 = orderStatus == Reserving implies and {
    reservationStep == RsRequested, authorizationStep == AzNotRequested, failureReason == NoFailure,
  }
  invariant INV_ORD_003 = orderStatus == Authorizing implies and {
    reservationStep == RsHeld, Set(AzRequested, AzUnknown).contains(authorizationStep), failureReason == NoFailure,
  }
  invariant INV_ORD_004 = orderStatus == Authorized implies and {
    reservationStep == RsHeld, authorizationStep == AzAuthorized, not(cancelRequested), failureReason == NoFailure,
  }
  invariant INV_ORD_005 = orderStatus == Confirmed implies and {
    reservationStep == RsHeld, Set(AzCaptureRequested, AzCaptured).contains(authorizationStep),
    not(cancelRequested), failureReason == NoFailure,
  }
  invariant INV_ORD_006 = orderStatus == Compensating implies and {
    cancelRequested or failureReason != NoFailure,
    or {
      reservationStep == RsHeld and authorizationStep == AzVoidRequested,
      reservationStep == RsReleaseRequested and Set(AzNotRequested, AzDeclined, AzVoided).contains(authorizationStep),
    },
  }
  invariant INV_ORD_007 = orderStatus == Cancelled implies and {
    cancelRequested, failureReason == NoFailure,
    Set(RsRejected, RsReleased).contains(reservationStep),
    Set(AzNotRequested, AzDeclined, AzVoided).contains(authorizationStep),
  }
  invariant INV_ORD_008 = orderStatus == Failed implies and {
    not(cancelRequested),
    or {
      failureReason == OutOfStock and reservationStep == RsRejected and authorizationStep == AzNotRequested,
      failureReason == AuthorizationDeclined and reservationStep == RsReleased and authorizationStep == AzDeclined,
    },
  }
  invariant INV_ORD_009 = not(cancelRequested and failureReason != NoFailure)
  invariant INV_INV_001 = heldQty <= ON_HAND
  invariant INV_INV_003 = ON_HAND >= 0 and (invStatus != NoRecord implies invQty >= 1)
  invariant INV_PAY_002 = captureCount <= 1
  invariant INV_PAY_003 = (payStatus == PayCaptured) == (captureCount == 1)
}
