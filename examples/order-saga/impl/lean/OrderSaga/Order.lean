/-! The Order aggregate of `srs.md` (domain-model, aggregate `order`) as pure functions.

One order per customer order; it holds the saga's state. Each behaviour takes the state (and its
arguments) and returns the next state with the domain event it emits, if any. A result that does not
fit the current stage (a duplicate or late message) leaves the state as it is. As in `Payment`, the
identifiers are a type parameter and money is its value. -/

namespace OrderSaga.Order

/-- `OrderStatus` of `srs.md`. -/
inductive OrderStatus where
  | reserving
  | authorizing
  | authorized
  | confirmed
  | compensating
  | cancelled
  | failed
  deriving DecidableEq, Repr, Inhabited

/-- `ReservationStep`: what the order knows about the reservation of its stock. -/
inductive ReservationStep where
  | requested
  | held
  | rejected
  | releaseRequested
  | released
  deriving DecidableEq, Repr, Inhabited

/-- `AuthorizationStep`: what the order knows about authorization, capture and void. -/
inductive AuthorizationStep where
  | notRequested
  | requested
  | unknown
  | authorized
  | declined
  | voidRequested
  | voided
  | captureRequested
  | captured
  deriving DecidableEq, Repr, Inhabited

/-- `FailureReason`. -/
inductive FailureReason where
  | none
  | outOfStock
  | authorizationDeclined
  deriving DecidableEq, Repr, Inhabited

/-- The argument of `recordReservationResult`. -/
inductive ReservationResult where
  | held
  | rejected
  deriving DecidableEq, Repr, Inhabited

/-- The argument of `recordAuthorizationResult`. -/
inductive AuthorizationOutcome where
  | authorized
  | declined
  | unknown
  deriving DecidableEq, Repr, Inhabited

/-- The reason of EV-ORD-003 `CancellationRejected`: the order is confirmed, or it fails or failed. -/
inductive RejectionReason where
  | confirmed
  | failed
  deriving DecidableEq, Repr, Inhabited

/-- The root entity `Order`. -/
structure Order (Id : Type) where
  orderId : Id
  customerId : Id
  sku : Id
  quantity : Int
  amount : Int
  status : OrderStatus
  cancelRequested : Bool
  reservationStep : ReservationStep
  authorizationStep : AuthorizationStep
  failureReason : FailureReason
  deriving DecidableEq, Repr

/-- The domain events EV-ORD-001 to EV-ORD-006. -/
inductive OrderEvent (Id : Type) where
  /-- EV-ORD-001 -/
  | orderPlaced (orderId sku : Id) (quantity amount : Int)
  /-- EV-ORD-002 -/
  | cancellationRequested (orderId : Id) (statusAtRequest : OrderStatus)
  /-- EV-ORD-003 -/
  | cancellationRejected (orderId : Id) (reason : RejectionReason)
  /-- EV-ORD-004 -/
  | orderConfirmed (orderId : Id) (amount : Int)
  /-- EV-ORD-005 -/
  | orderCancelled (orderId : Id)
  /-- EV-ORD-006 -/
  | orderFailed (orderId : Id) (failureReason : FailureReason)
  deriving DecidableEq, Repr

variable {Id : Type}

/-! ## Invariants -/

/-- INV-ORD-001: the quantity and the amount are positive. -/
def inv_ord_001 (o : Order Id) : Bool := decide (1 ≤ o.quantity ∧ 1 ≤ o.amount)

/-- INV-ORD-002: a RESERVING order waits for the reservation and has not asked for authorization. -/
def inv_ord_002 (o : Order Id) : Bool :=
  decide (o.status = .reserving →
    o.reservationStep = .requested ∧ o.authorizationStep = .notRequested ∧ o.failureReason = .none)

/-- INV-ORD-003: an AUTHORIZING order holds its stock and waits for the authorization result. -/
def inv_ord_003 (o : Order Id) : Bool :=
  decide (o.status = .authorizing →
    o.reservationStep = .held ∧ (o.authorizationStep = .requested ∨ o.authorizationStep = .unknown) ∧
      o.failureReason = .none)

/-- INV-ORD-004: an AUTHORIZED order holds its stock, is authorized and has no cancel request. -/
def inv_ord_004 (o : Order Id) : Bool :=
  decide (o.status = .authorized →
    o.reservationStep = .held ∧ o.authorizationStep = .authorized ∧ o.cancelRequested = false ∧
      o.failureReason = .none)

/-- INV-ORD-005: a CONFIRMED order holds its stock and asked for (or got) the capture. -/
def inv_ord_005 (o : Order Id) : Bool :=
  decide (o.status = .confirmed →
    o.reservationStep = .held ∧
      (o.authorizationStep = .captureRequested ∨ o.authorizationStep = .captured) ∧
      o.cancelRequested = false ∧ o.failureReason = .none)

/-- INV-ORD-006: a COMPENSATING order has a cancel request or a failure reason, and releases its
stock only once no authorization is live. -/
def inv_ord_006 (o : Order Id) : Bool :=
  decide (o.status = .compensating →
    (o.cancelRequested = true ∨ o.failureReason ≠ .none) ∧
      ((o.reservationStep = .held ∧ o.authorizationStep = .voidRequested) ∨
        (o.reservationStep = .releaseRequested ∧
          (o.authorizationStep = .notRequested ∨ o.authorizationStep = .declined ∨
            o.authorizationStep = .voided))))

/-- INV-ORD-007: a CANCELLED order was asked to cancel and keeps no reservation and no live
authorization. -/
def inv_ord_007 (o : Order Id) : Bool :=
  decide (o.status = .cancelled →
    o.cancelRequested = true ∧ o.failureReason = .none ∧
      (o.reservationStep = .rejected ∨ o.reservationStep = .released) ∧
      (o.authorizationStep = .notRequested ∨ o.authorizationStep = .declined ∨
        o.authorizationStep = .voided))

/-- INV-ORD-008: a FAILED order has no cancel request and was compensated as its reason says. -/
def inv_ord_008 (o : Order Id) : Bool :=
  decide (o.status = .failed →
    o.cancelRequested = false ∧
      ((o.failureReason = .outOfStock ∧ o.reservationStep = .rejected ∧
          o.authorizationStep = .notRequested) ∨
        (o.failureReason = .authorizationDeclined ∧ o.reservationStep = .released ∧
          o.authorizationStep = .declined)))

/-- INV-ORD-009: a cancel request and a failure reason exclude each other. -/
def inv_ord_009 (o : Order Id) : Bool := decide (¬(o.cancelRequested = true ∧ o.failureReason ≠ .none))

/-- Not an invariant of `srs.md`, but needed to make them inductive: a COMPENSATING order with a
failure reason was declined. Without it, INV-ORD-001 to INV-ORD-009 allow a COMPENSATING order
with OUT_OF_STOCK (or with AUTHORIZATION_DECLINED and a void in progress), from which
`recordReleased` reaches a FAILED order that breaks INV-ORD-008. No behaviour reaches such a state
from `place`; this predicate says so, and the proofs carry it along. -/
def aux_ord_compensating_declined (o : Order Id) : Bool :=
  decide (o.status = .compensating → o.failureReason ≠ .none →
    o.failureReason = .authorizationDeclined ∧ o.authorizationStep = .declined)

/-- The invariants INV-ORD-001 to INV-ORD-009. -/
def Invariants (o : Order Id) : Bool :=
  inv_ord_001 o && inv_ord_002 o && inv_ord_003 o && inv_ord_004 o && inv_ord_005 o &&
    inv_ord_006 o && inv_ord_007 o && inv_ord_008 o && inv_ord_009 o

/-- The inductive invariant the proofs keep: the invariants of `srs.md` and the strengthening. -/
def Inv (o : Order Id) : Bool := Invariants o && aux_ord_compensating_declined o

/-! ## Behaviours -/

/-- `place(orderId, customerId, sku, quantity, amount)`: a new order waiting for its reservation.
A quantity or an amount below 1 is no `Quantity` or no amount the order may hold (INV-ORD-001), so
the command is refused with `none`. -/
def place (orderId customerId sku : Id) (quantity amount : Int) : Option (Order Id × OrderEvent Id) :=
  if 1 ≤ quantity ∧ 1 ≤ amount then
    some ({ orderId, customerId, sku, quantity, amount, status := .reserving, cancelRequested := false,
            reservationStep := .requested, authorizationStep := .notRequested,
            failureReason := .none },
      .orderPlaced orderId sku quantity amount)
  else none

/-- `requestCancel()`. A duplicate request is accepted again without a change (BR-108); an order
that fails or failed (BR-107) or is confirmed (BR-105) rejects it; before authorization the request
is recorded, and an AUTHORIZED order starts compensating in the same step (BR-104). -/
def requestCancel (o : Order Id) : Order Id × OrderEvent Id :=
  if o.cancelRequested then (o, .cancellationRequested o.orderId o.status)
  else if o.failureReason ≠ .none then (o, .cancellationRejected o.orderId .failed)
  else
    match o.status with
    | .reserving | .authorizing =>
      ({ o with cancelRequested := true }, .cancellationRequested o.orderId o.status)
    | .authorized =>
      ({ o with cancelRequested := true, status := .compensating, authorizationStep := .voidRequested },
        .cancellationRequested o.orderId o.status)
    | .confirmed => (o, .cancellationRejected o.orderId .confirmed)
    | _ => (o, .cancellationRejected o.orderId .failed)

/-- `recordReservationResult(result)`, only for a RESERVING order. -/
def recordReservationResult (o : Order Id) (r : ReservationResult) : Order Id × Option (OrderEvent Id) :=
  match o.status, r with
  | .reserving, .held =>
    if o.cancelRequested then
      ({ o with status := .compensating, reservationStep := .releaseRequested }, none)
    else
      ({ o with status := .authorizing, reservationStep := .held, authorizationStep := .requested }, none)
  | .reserving, .rejected =>
    if o.cancelRequested then
      ({ o with status := .cancelled, reservationStep := .rejected }, some (.orderCancelled o.orderId))
    else
      ({ o with status := .failed, reservationStep := .rejected, failureReason := .outOfStock },
        some (.orderFailed o.orderId .outOfStock))
  | _, _ => (o, none)

/-- `recordAuthorizationResult(result)`, only for an AUTHORIZING order. -/
def recordAuthorizationResult (o : Order Id) (r : AuthorizationOutcome) : Order Id × Option (OrderEvent Id) :=
  match o.status, r with
  | .authorizing, .unknown => ({ o with authorizationStep := .unknown }, none)
  | .authorizing, .authorized =>
    if o.cancelRequested then
      ({ o with status := .compensating, authorizationStep := .voidRequested }, none)
    else
      ({ o with status := .authorized, authorizationStep := .authorized }, none)
  | .authorizing, .declined =>
    ({ o with status := .compensating, authorizationStep := .declined,
               reservationStep := .releaseRequested,
               failureReason := if o.cancelRequested then .none else .authorizationDeclined }, none)
  | _, _ => (o, none)

/-- `confirm()`: the pivot, only for an AUTHORIZED order. -/
def confirm (o : Order Id) : Order Id × Option (OrderEvent Id) :=
  match o.status with
  | .authorized =>
    ({ o with status := .confirmed, authorizationStep := .captureRequested },
      some (.orderConfirmed o.orderId o.amount))
  | _ => (o, none)

/-- `recordCaptured()`, only while the capture is requested. -/
def recordCaptured (o : Order Id) : Order Id × Option (OrderEvent Id) :=
  match o.authorizationStep with
  | .captureRequested => ({ o with authorizationStep := .captured }, none)
  | _ => (o, none)

/-- `recordVoided()`, only while the void is requested: then the stock is released. -/
def recordVoided (o : Order Id) : Order Id × Option (OrderEvent Id) :=
  match o.authorizationStep with
  | .voidRequested =>
    ({ o with authorizationStep := .voided, reservationStep := .releaseRequested }, none)
  | _ => (o, none)

/-- `recordReleased()`, only while the release is requested: the order ends CANCELLED or FAILED. -/
def recordReleased (o : Order Id) : Order Id × Option (OrderEvent Id) :=
  match o.reservationStep with
  | .releaseRequested =>
    if o.cancelRequested then
      ({ o with reservationStep := .released, status := .cancelled }, some (.orderCancelled o.orderId))
    else
      ({ o with reservationStep := .released, status := .failed },
        some (.orderFailed o.orderId o.failureReason))
  | _ => (o, none)

end OrderSaga.Order
