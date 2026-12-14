import OrderSagaExec
import OrderSaga

/-! The Payment aggregate of `../../impl/lean` against the payment of `OrderSagaExec`.

`abs` drops the identifiers and the amount, maps the status one to one and the capture count from `Nat` to
`Int`; "no payment yet" (`none`) is the model's NO_PAYMENT. The model answers the gateway in two steps that the
aggregate does not tell apart: the response while the result is pending (`respond` under `canRespond`), and the
answer to a status query once it is unknown (`respond` under `canQuery`). The aggregate's
`recordAuthorizationResult` and `recordQueryResult` both settle a pending or unknown payment, so each of them is
the model's `respond` under `canRespond || canQuery`. -/

namespace OrderSagaChain.Payment

open OrderSaga.Payment
abbrev E := OrderSagaExec.Payment

variable {Id : Type}

def absStatus : PaymentStatus → OrderSagaExec.PaymentStatus
  | .authPending => .authPending | .authUnknown => .authUnknown | .authorized => .authorized
  | .declined => .declined | .voided => .voided | .captured => .captured

/-- The model's payment before authorization is requested. -/
def none' : E := { captureCount := 0, status := .noPayment }

def absPayment (p : Payment Id) : E := { captureCount := p.captureCount, status := absStatus p.status }

def abs : Option (Payment Id) → E
  | none => none'
  | some p => absPayment p

/-- Whether a definite result approves. -/
def approved : AuthorizationResult → Bool
  | .authorized => true | .declined => false

def guarded (b : Bool) (next p : E) : E := if b then next else p

macro "payment_cases" p:ident : tactic =>
  `(tactic| (rcases $p:ident with ⟨_, _, _, st, n⟩; cases st <;> rfl))

theorem requestAuthorization_some {i o : Id} {a : Int} : (requestAuthorization i o a).isSome = decide (1 ≤ a) := by
  unfold requestAuthorization; by_cases ha : 1 ≤ a <;> simp [ha]

theorem requestAuthorization_link {i o : Id} {a : Int} {p : Payment Id} {e : PaymentEvent Id}
    (h : requestAuthorization i o a = some (p, e)) :
    abs (some p) = (abs (none : Option (Payment Id))).authorize ∧
      (abs (none : Option (Payment Id))).canAuthorize = true := by
  unfold requestAuthorization at h
  split at h
  · cases h; exact ⟨rfl, rfl⟩
  · contradiction

/-- A payment that exists cannot be authorized again in the model. -/
theorem canAuthorize_some (p : Payment Id) : (abs (some p)).canAuthorize = false := by
  rcases p with ⟨_, _, _, st, _⟩; cases st <;> rfl

theorem recordAuthorizationResult_link (p : Payment Id) (r : AuthorizationResult) :
    absPayment (recordAuthorizationResult p r).1 =
      guarded ((absPayment p).canRespond || (absPayment p).canQuery) ((absPayment p).respond (approved r))
        (absPayment p) := by
  cases r <;> payment_cases p

/-- A definite answer to a query settles the payment as a result does; UNKNOWN is no step. -/
theorem recordQueryResult_link (p : Payment Id) (r : QueryResult) :
    absPayment (recordQueryResult p r).1 =
      match r with
      | .authorized => guarded ((absPayment p).canRespond || (absPayment p).canQuery) ((absPayment p).respond true)
          (absPayment p)
      | .declined => guarded ((absPayment p).canRespond || (absPayment p).canQuery) ((absPayment p).respond false)
          (absPayment p)
      | .unknown => absPayment p := by
  cases r <;> payment_cases p

theorem recordTimeout_link (p : Payment Id) :
    absPayment (recordTimeout p).1 = guarded (absPayment p).canTimeout (absPayment p).timeout (absPayment p) := by
  payment_cases p

theorem capture_link (p : Payment Id) :
    absPayment (capture p).1 = guarded (absPayment p).canCapture (absPayment p).capture (absPayment p) := by
  payment_cases p

theorem void_link (p : Payment Id) :
    absPayment (void p).1 = guarded (absPayment p).canVoid (absPayment p).void (absPayment p) := by
  payment_cases p

end OrderSagaChain.Payment
