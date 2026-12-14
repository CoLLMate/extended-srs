// -*- mode: Bluespec; -*-
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * The inductive invariant that `SafetyProof.lean` proves, written in Quint so that it can be model
 * checked before (and independently of) the Lean proof. It adds nothing to the model: it imports
 * `../quint/order_saga.qnt` and states, per order, the facts that make SAF-001..SAF-004 inductive.
 *
 * `quint verify order_saga_inductive.qnt --backend tlc --main order_saga_inductive_verify --init indInit --step indStep --invariant IND`
 */
module order_saga_inductive {
  const C_ORDERS: Set[str]
  const C_SKUS: Set[str]
  const C_SKU_OF: str -> str
  const C_ON_HAND: str -> int
  const C_MAX_QTY: int

  import order_saga(
    ORDERS = C_ORDERS, SKUS = C_SKUS, SKU_OF = C_SKU_OF, ON_HAND = C_ON_HAND, MAX_QTY = C_MAX_QTY
  ).* from "../quint/order_saga"

  pure def has(n: Set[Msg], k: MsgKind, id: OrderId, out: Outcome): bool =
    n.contains(msg(k, id, out, 0))

  /// The status, reservation step and authorization step of one order agree (INV-ORD in a finer form).
  pure def orderShape(o: Order): bool = and {
    o.status == Unplaced implies and {
      o.reservationStep == RsNone, o.authorizationStep == AzNotRequested,
    },
    o.status == Reserving implies and {
      o.reservationStep == RsRequested, o.authorizationStep == AzNotRequested,
    },
    o.status == Authorizing implies and {
      o.reservationStep == RsHeld, Set(AzRequested, AzUnknown).contains(o.authorizationStep),
    },
    o.status == Authorized implies and {
      o.reservationStep == RsHeld, o.authorizationStep == AzAuthorized, not(o.cancelRequested),
    },
    o.status == Confirmed implies and {
      o.reservationStep == RsHeld, Set(AzCaptureRequested, AzCaptured).contains(o.authorizationStep),
    },
    o.status == Compensating implies or {
      and { o.reservationStep == RsHeld, o.authorizationStep == AzVoidRequested, o.cancelRequested },
      and { o.reservationStep == RsReleaseRequested, o.authorizationStep == AzNotRequested, o.cancelRequested },
      and { o.reservationStep == RsReleaseRequested, o.authorizationStep == AzVoided, o.cancelRequested },
      and { o.reservationStep == RsReleaseRequested, o.authorizationStep == AzDeclined },
    },
    o.status == Cancelled implies or {
      and { o.reservationStep == RsRejected, o.authorizationStep == AzNotRequested },
      and {
        o.reservationStep == RsReleased,
        Set(AzNotRequested, AzDeclined, AzVoided).contains(o.authorizationStep),
      },
    },
    o.status == Failed implies or {
      and { o.reservationStep == RsRejected, o.authorizationStep == AzNotRequested },
      and { o.reservationStep == RsReleased, o.authorizationStep == AzDeclined },
    },
  }

  /// The facts about one order `id` that make SAF-001..SAF-004 inductive.
  def ind(id: OrderId): bool = {
    val o = order(id)
    val r = reservation(id)
    val p = payment(id)
    val n = world.network
    and {
      orderShape(o),
      // reservation step <-> Inventory record
      o.reservationStep == RsNone implies r.status == NoRecord,
      o.reservationStep == RsRequested implies r.status != Released,
      o.reservationStep == RsHeld implies r.status == Held,
      o.reservationStep == RsRejected implies r.status == Rejected,
      o.reservationStep == RsReleaseRequested implies Set(Held, Released).contains(r.status),
      o.reservationStep == RsReleased implies r.status == Released,
      r.status != NoRecord implies r.quantity == o.quantity,
      // authorization step <-> Payment
      o.authorizationStep == AzNotRequested implies p.status == NoPayment,
      Set(AzRequested, AzUnknown).contains(o.authorizationStep)
        implies not(Set(PayVoided, PayCaptured).contains(p.status)),
      o.authorizationStep == AzAuthorized implies p.status == PayAuthorized,
      o.authorizationStep == AzVoidRequested implies Set(PayAuthorized, PayVoided).contains(p.status),
      o.authorizationStep == AzVoided implies p.status == PayVoided,
      o.authorizationStep == AzDeclined implies p.status == PayDeclined,
      o.authorizationStep == AzCaptureRequested implies Set(PayAuthorized, PayCaptured).contains(p.status),
      o.authorizationStep == AzCaptured implies p.status == PayCaptured,
      p.captureCount == (if (p.status == PayCaptured) 1 else 0),
      p.status == PayCaptured implies o.status == Confirmed,
      // messages that were sent stay true about the state they came from
      n.forall(m => m.order == id implies o.status != Unplaced),
      n.forall(m => (m.order == id and m.kind == MReserve) implies m.quantity == o.quantity),
      has(n, MReserveResult, id, OutHeld) implies Set(Held, Released).contains(r.status),
      has(n, MReserveResult, id, OutRejected) implies r.status == Rejected,
      has(n, MAuthorize, id, NoOutcome) implies o.authorizationStep != AzNotRequested,
      has(n, MAuthResult, id, OutAuthorized)
        implies Set(PayAuthorized, PayVoided, PayCaptured).contains(p.status),
      has(n, MAuthResult, id, OutDeclined) implies p.status == PayDeclined,
      has(n, MCapture, id, NoOutcome) implies o.status == Confirmed,
      has(n, MCaptured, id, NoOutcome) implies p.status == PayCaptured,
      has(n, MVoid, id, NoOutcome) implies Set(AzVoidRequested, AzVoided).contains(o.authorizationStep),
      has(n, MVoided, id, NoOutcome) implies p.status == PayVoided,
      has(n, MRelease, id, NoOutcome) implies Set(RsReleaseRequested, RsReleased).contains(o.reservationStep),
      has(n, MReleased, id, NoOutcome) implies r.status == Released,
    }
  }

  val IND: bool = C_ORDERS.forall(id => ind(id))

  // The model's own initial and step actions, reachable from the instance modules below.
  action indInit = init
  action indStep = step
}

module order_saga_inductive_single {
  import order_saga_inductive(
    C_ORDERS = Set("o1"), C_SKUS = Set("A"), C_SKU_OF = Map("o1" -> "A"), C_ON_HAND = Map("A" -> 1), C_MAX_QTY = 1,
  ).*
}

module order_saga_inductive_verify {
  import order_saga_inductive(
    C_ORDERS = Set("o1", "o2"), C_SKUS = Set("A"), C_SKU_OF = Map("o1" -> "A", "o2" -> "A"),
    C_ON_HAND = Map("A" -> 1), C_MAX_QTY = 1,
  ).*
}

module order_saga_inductive_run {
  import order_saga_inductive(
    C_ORDERS = Set("o1", "o2", "o3"), C_SKUS = Set("A"), C_SKU_OF = Map("o1" -> "A", "o2" -> "A", "o3" -> "A"),
    C_ON_HAND = Map("A" -> 2), C_MAX_QTY = 2,
  ).*
}
