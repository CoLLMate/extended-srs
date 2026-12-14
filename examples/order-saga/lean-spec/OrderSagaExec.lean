module

/-! The executable behaviours of the order saga's aggregates and of the saga itself, one namespace each.

It imports Lean core only, as `StockExec.lean` of the spike does (it is a module of Lean's module system so that
`OrderSagaRefine.lean` can import it), so that leanfran can compile it and bind
host functions to it. Each function mirrors one pure definition of `../quint/order_saga.qnt`, with types of
its own. `OrderSagaRefine.lean` proves that each one computes what its Quint definition computes
(`*_spec` lemmas), and builds the executable step of the whole saga from them.

These namespaces are the link points to the aggregate specs of `poc/formal-impl-aggregates`
(`OrderSaga.Order`, `OrderSaga.Inventory`, `OrderSaga.Payment`): a proof that a behaviour there, read through an
abstraction to the types below, equals the behaviour here, carries the refinement of this folder over to it. -/

@[expose] public section

namespace OrderSagaExec

/-! ## Order -/

inductive OrderStatus where
  | unplaced | reserving | authorizing | authorized | confirmed | compensating | cancelled | failed
  deriving DecidableEq, Repr, Inhabited

inductive ReservationStep where
  | none | requested | held | rejected | releaseRequested | released
  deriving DecidableEq, Repr, Inhabited

inductive AuthorizationStep where
  | notRequested | requested | unknown | authorized | declined | voidRequested | voided | captureRequested
  | captured
  deriving DecidableEq, Repr, Inhabited

inductive FailureReason where
  | none | outOfStock | authorizationDeclined
  deriving DecidableEq, Repr, Inhabited

/-- The outcome a result message carries. -/
inductive Outcome where
  | none | held | rejected | authorized | declined | unknown
  deriving DecidableEq, Repr, Inhabited

structure Order where
  status : OrderStatus
  cancelRequested : Bool
  reservationStep : ReservationStep
  authorizationStep : AuthorizationStep
  failureReason : FailureReason
  quantity : Int
  deriving DecidableEq, Repr, Inhabited

namespace Order

def canPlace (o : Order) : Bool := o.status == .unplaced

def place (o : Order) (q : Int) : Order :=
  { o with status := .reserving, reservationStep := .requested, quantity := q }

def canRequestCancel (o : Order) : Bool :=
  (o.status == .reserving || o.status == .authorizing || o.status == .authorized) && !o.cancelRequested &&
    o.failureReason == .none

def requestCancel (o : Order) : Order :=
  if o.status == .authorized then
    { o with cancelRequested := true, status := .compensating, authorizationStep := .voidRequested }
  else { o with cancelRequested := true }

def canRecordReservationResult (o : Order) : Bool := o.status == .reserving

def recordReservationResult (o : Order) (held : Bool) : Order :=
  if held then
    if o.cancelRequested then { o with status := .compensating, reservationStep := .releaseRequested }
    else { o with status := .authorizing, reservationStep := .held, authorizationStep := .requested }
  else if o.cancelRequested then { o with status := .cancelled, reservationStep := .rejected }
  else { o with status := .failed, reservationStep := .rejected, failureReason := .outOfStock }

def canRecordAuthorizationResult (o : Order) (out : Outcome) : Bool :=
  o.status == .authorizing && (if out == .unknown then o.authorizationStep == .requested else true)

def recordAuthorizationResult (o : Order) (out : Outcome) : Order :=
  if out == .unknown then { o with authorizationStep := .unknown }
  else if out == .authorized then
    if o.cancelRequested then { o with status := .compensating, authorizationStep := .voidRequested }
    else { o with status := .authorized, authorizationStep := .authorized }
  else
    { o with status := .compensating, authorizationStep := .declined, reservationStep := .releaseRequested,
             failureReason := if o.cancelRequested then .none else .authorizationDeclined }

def canConfirm (o : Order) : Bool := o.status == .authorized

def confirm (o : Order) : Order := { o with status := .confirmed, authorizationStep := .captureRequested }

def canRecordCaptured (o : Order) : Bool := o.authorizationStep == .captureRequested

def recordCaptured (o : Order) : Order := { o with authorizationStep := .captured }

def canRecordVoided (o : Order) : Bool := o.authorizationStep == .voidRequested

def recordVoided (o : Order) : Order :=
  { o with authorizationStep := .voided, reservationStep := .releaseRequested }

def canRecordReleased (o : Order) : Bool := o.reservationStep == .releaseRequested

def recordReleased (o : Order) : Order :=
  { o with reservationStep := .released, status := if o.cancelRequested then .cancelled else .failed }

end Order

/-! ## The saga: the command an order state asks for (transactional outbox) -/

inductive Command where
  | reserve (quantity : Int) | authorize | confirm | capture | void | release
  deriving DecidableEq, Repr

/-- `commandsFor` of the Quint model, for one order: at most one command. -/
def Saga.commandFor (o : Order) : Option Command :=
  if o.status == .reserving then some (.reserve o.quantity)
  else if o.status == .authorizing && o.authorizationStep == .requested then some .authorize
  else if o.status == .authorized then some .confirm
  else if o.authorizationStep == .captureRequested then some .capture
  else if o.authorizationStep == .voidRequested then some .void
  else if o.reservationStep == .releaseRequested then some .release
  else none

/-! ## Inventory: one reservation record of one order -/

inductive ReservationStatus where
  | noRecord | held | rejected | released
  deriving DecidableEq, Repr, Inhabited

structure Reservation where
  quantity : Int
  status : ReservationStatus
  deriving DecidableEq, Repr, Inhabited

namespace Inventory

/-- Idempotent: an order that already has a record keeps it. -/
def canReserve (r : Reservation) : Bool := r.status == .noRecord

/-- The record a reservation of `q` leaves, given the stock still available for the SKU. -/
def reserve (available q : Int) : Reservation :=
  { quantity := q, status := if available ≥ q then .held else .rejected }

/-- The outcome the inventory answers with. -/
def outcomeOf (r : Reservation) : Outcome := if r.status == .held then .held else .rejected

def canRelease (r : Reservation) : Bool := r.status == .held

def release (r : Reservation) : Reservation := { r with status := .released }

end Inventory

/-! ## Payment: one per order -/

inductive PaymentStatus where
  | noPayment | authPending | authUnknown | authorized | declined | voided | captured
  deriving DecidableEq, Repr, Inhabited

structure Payment where
  captureCount : Int
  status : PaymentStatus
  deriving DecidableEq, Repr, Inhabited

namespace Payment

def canAuthorize (p : Payment) : Bool := p.status == .noPayment

def authorize (p : Payment) : Payment := { p with status := .authPending }

/-- The gateway's answer (`approved`) reaches the payment while it waits for it. -/
def canRespond (p : Payment) : Bool := p.status == .authPending

def respond (p : Payment) (approved : Bool) : Payment :=
  { p with status := if approved then .authorized else .declined }

def outcomeOf (approved : Bool) : Outcome := if approved then .authorized else .declined

def canTimeout (p : Payment) : Bool := p.status == .authPending

def timeout (p : Payment) : Payment := { p with status := .authUnknown }

/-- A status query once the result is unknown answers as `respond` does. -/
def canQuery (p : Payment) : Bool := p.status == .authUnknown

def canCapture (p : Payment) : Bool := p.status == .authorized

def capture (p : Payment) : Payment := { status := .captured, captureCount := p.captureCount + 1 }

def canVoid (p : Payment) : Bool := p.status == .authorized

def void (p : Payment) : Payment := { p with status := .voided }

end Payment

end OrderSagaExec

end
