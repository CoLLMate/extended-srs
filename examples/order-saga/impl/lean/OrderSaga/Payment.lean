/-! The Payment aggregate of `srs.md` (domain-model, aggregate `payment`) as pure functions.

One payment per order. Each behaviour takes the state (and its arguments) and returns the next state
with the domain event it emits, if any. The identifiers are a type parameter `Id`, so that each host
language picks its own identifier type (`String` in TypeScript and Go, `u64` in Rust); the behaviours
only copy them. Money is its value in the smallest unit of the currency: no behaviour and no
invariant reads the currency, so it is left out. -/

namespace OrderSaga.Payment

/-- `PaymentStatus` of `srs.md`. -/
inductive PaymentStatus where
  | authPending
  | authUnknown
  | authorized
  | declined
  | voided
  | captured
  deriving DecidableEq, Repr, Inhabited

/-- A definite result of the gateway: the argument of `recordAuthorizationResult`. -/
inductive AuthorizationResult where
  | authorized
  | declined
  deriving DecidableEq, Repr, Inhabited

/-- The result of a status query, which may still be unknown: the argument of `recordQueryResult`. -/
inductive QueryResult where
  | authorized
  | declined
  | unknown
  deriving DecidableEq, Repr, Inhabited

/-- The root entity `Payment`. `captureCount` is a natural number, as a count is. -/
structure Payment (Id : Type) where
  paymentId : Id
  orderId : Id
  amount : Int
  status : PaymentStatus
  captureCount : Nat
  deriving DecidableEq, Repr

/-- The domain events EV-PAY-001 to EV-PAY-006. -/
inductive PaymentEvent (Id : Type) where
  /-- EV-PAY-001 -/
  | authorizationRequested (orderId : Id) (amount : Int)
  /-- EV-PAY-002 -/
  | paymentAuthorized (orderId : Id)
  /-- EV-PAY-003 -/
  | authorizationDeclined (orderId : Id)
  /-- EV-PAY-004 -/
  | authorizationTimedOut (orderId : Id)
  /-- EV-PAY-005 -/
  | authorizationVoided (orderId : Id)
  /-- EV-PAY-006 -/
  | paymentCaptured (orderId : Id) (amount : Int)
  deriving DecidableEq, Repr

variable {Id : Type}

/-! ## Invariants -/

/-- INV-PAY-001: the amount is at least 1. -/
def inv_pay_001 (p : Payment Id) : Bool := decide (1 ≤ p.amount)

/-- INV-PAY-002: the payment is captured at most once. -/
def inv_pay_002 (p : Payment Id) : Bool := decide (p.captureCount ≤ 1)

/-- INV-PAY-003: the status is CAPTURED exactly when the payment was captured once. -/
def inv_pay_003 (p : Payment Id) : Bool := decide (p.status = .captured ↔ p.captureCount = 1)

/-- All invariants of the aggregate. -/
def Inv (p : Payment Id) : Bool := inv_pay_001 p && inv_pay_002 p && inv_pay_003 p

/-! ## Behaviours -/

/-- `requestAuthorization(orderId, amount)`: a new payment in AUTH_PENDING. An amount below 1 is not
a `Money` the payment may hold (INV-PAY-001), so the request is refused with `none`. -/
def requestAuthorization (paymentId orderId : Id) (amount : Int) :
    Option (Payment Id × PaymentEvent Id) :=
  if 1 ≤ amount then
    some ({ paymentId, orderId, amount, status := .authPending, captureCount := 0 },
      .authorizationRequested orderId amount)
  else none

/-- The status and event of a definite result. -/
def settle (p : Payment Id) : AuthorizationResult → Payment Id × Option (PaymentEvent Id)
  | .authorized => ({ p with status := .authorized }, some (.paymentAuthorized p.orderId))
  | .declined => ({ p with status := .declined }, some (.authorizationDeclined p.orderId))

/-- `recordAuthorizationResult(result)`: the gateway's answer. It counts while the result is not
known yet (AUTH_PENDING, or AUTH_UNKNOWN when the answer comes after the timeout); after a definite
result it changes nothing. -/
def recordAuthorizationResult (p : Payment Id) (r : AuthorizationResult) :
    Payment Id × Option (PaymentEvent Id) :=
  match p.status with
  | .authPending | .authUnknown => settle p r
  | _ => (p, none)

/-- `recordTimeout()`: AUTH_PENDING → AUTH_UNKNOWN. -/
def recordTimeout (p : Payment Id) : Payment Id × Option (PaymentEvent Id) :=
  match p.status with
  | .authPending => ({ p with status := .authUnknown }, some (.authorizationTimedOut p.orderId))
  | _ => (p, none)

/-- `recordQueryResult(result)`: the answer to a status query. A definite answer settles a payment
whose result is not known yet, UNKNOWN changes nothing. -/
def recordQueryResult (p : Payment Id) (r : QueryResult) : Payment Id × Option (PaymentEvent Id) :=
  match p.status, r with
  | .authPending, .authorized | .authUnknown, .authorized => settle p .authorized
  | .authPending, .declined | .authUnknown, .declined => settle p .declined
  | _, _ => (p, none)

/-- `capture()`: AUTHORIZED → CAPTURED, counting the capture. A repeated capture of a CAPTURED
payment changes nothing and answers with the same event (idempotent); other states change nothing. -/
def capture (p : Payment Id) : Payment Id × Option (PaymentEvent Id) :=
  match p.status with
  | .authorized =>
    ({ p with status := .captured, captureCount := p.captureCount + 1 },
      some (.paymentCaptured p.orderId p.amount))
  | .captured => (p, some (.paymentCaptured p.orderId p.amount))
  | _ => (p, none)

/-- `void()`: AUTHORIZED → VOIDED. A repeated void of a VOIDED payment changes nothing and answers
with the same event (idempotent); other states change nothing. -/
def void (p : Payment Id) : Payment Id × Option (PaymentEvent Id) :=
  match p.status with
  | .authorized => ({ p with status := .voided }, some (.authorizationVoided p.orderId))
  | .voided => (p, some (.authorizationVoided p.orderId))
  | _ => (p, none)

end OrderSaga.Payment
