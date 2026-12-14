import OrderSagaExec
import OrderSaga

/-! The Order aggregate of `../../impl/lean` against the order of `OrderSagaExec`.

`abs` reads an aggregate order as the order the saga keeps: the identifiers and the amount drop out, the enums map
one to one, and "no order yet" (`none`) is the model's UNPLACED order. Each `*_link` states that the aggregate
behaviour, read through `abs`, is the `OrderSagaExec` behaviour when the latter's guard holds, and leaves the
order as it is when the guard does not hold. So the aggregate takes exactly the steps the saga takes, and
otherwise stutters. Only `recordAuthorizationResult` needs the aggregate's invariants (INV-ORD-003): the aggregate
accepts an UNKNOWN result at any AUTHORIZING order, the model only while the authorization is REQUESTED. -/

namespace OrderSagaChain.Order

open OrderSaga.Order
abbrev E := OrderSagaExec.Order

variable {Id : Type}

def absStatus : OrderStatus → OrderSagaExec.OrderStatus
  | .reserving => .reserving | .authorizing => .authorizing | .authorized => .authorized
  | .confirmed => .confirmed | .compensating => .compensating | .cancelled => .cancelled | .failed => .failed

def absRs : ReservationStep → OrderSagaExec.ReservationStep
  | .requested => .requested | .held => .held | .rejected => .rejected
  | .releaseRequested => .releaseRequested | .released => .released

def absAz : AuthorizationStep → OrderSagaExec.AuthorizationStep
  | .notRequested => .notRequested | .requested => .requested | .unknown => .unknown | .authorized => .authorized
  | .declined => .declined | .voidRequested => .voidRequested | .voided => .voided
  | .captureRequested => .captureRequested | .captured => .captured

def absFr : FailureReason → OrderSagaExec.FailureReason
  | .none => .none | .outOfStock => .outOfStock | .authorizationDeclined => .authorizationDeclined

/-- The model's order before `place`. -/
def unplaced : E :=
  { status := .unplaced, cancelRequested := false, reservationStep := .none, authorizationStep := .notRequested,
    failureReason := .none, quantity := 0 }

/-- An aggregate order as the saga sees it. -/
def absOrder (o : Order Id) : E :=
  { status := absStatus o.status, cancelRequested := o.cancelRequested, reservationStep := absRs o.reservationStep,
    authorizationStep := absAz o.authorizationStep, failureReason := absFr o.failureReason, quantity := o.quantity }

def abs : Option (Order Id) → E
  | none => unplaced
  | some o => absOrder o

/-- The outcome a reservation result carries in the model. -/
def outOfReservation : ReservationResult → OrderSagaExec.Outcome
  | .held => .held | .rejected => .rejected

/-- The outcome an authorization result carries in the model. -/
def outOfAuthorization : AuthorizationOutcome → OrderSagaExec.Outcome
  | .authorized => .authorized | .declined => .declined | .unknown => .unknown

/-- The order a step leaves when the guard holds, and the order as it is otherwise. -/
def guarded (b : Bool) (next o : E) : E := if b then next else o

macro "order_cases" o:ident : tactic =>
  `(tactic| (rcases $o:ident with ⟨_, _, _, _, _, st, c, rs, az, fr⟩;
             cases st <;> cases c <;> cases rs <;> cases az <;> cases fr <;> rfl))

/-! ### `place`: a new order is the model's UNPLACED order after `place` -/

theorem place_some {i c s : Id} {q a : Int} :
    (place i c s q a).isSome = (decide (1 ≤ q) && decide (1 ≤ a)) := by
  unfold place; by_cases hq : 1 ≤ q <;> by_cases ha : 1 ≤ a <;> simp [hq, ha]

theorem place_link {i c s : Id} {q a : Int} {o : Order Id} {e : OrderEvent Id} (h : place i c s q a = some (o, e)) :
    abs (some o) = (abs (none : Option (Order Id))).place q ∧ (abs (none : Option (Order Id))).canPlace = true := by
  unfold place at h
  split at h
  · cases h; exact ⟨rfl, rfl⟩
  · contradiction

/-- An order that exists cannot be placed again in the model. -/
theorem canPlace_some (o : Order Id) : (abs (some o)).canPlace = false := by
  rcases o with ⟨_, _, _, _, _, st, _, _, _, _⟩; cases st <;> rfl

/-! ### The other behaviours -/

theorem requestCancel_link (o : Order Id) :
    absOrder (requestCancel o).1 = guarded (absOrder o).canRequestCancel (absOrder o).requestCancel (absOrder o) := by
  order_cases o

theorem recordReservationResult_link (o : Order Id) (r : ReservationResult) :
    absOrder (recordReservationResult o r).1 =
      guarded (absOrder o).canRecordReservationResult
        ((absOrder o).recordReservationResult (outOfReservation r == .held)) (absOrder o) := by
  cases r <;> order_cases o

theorem recordAuthorizationResult_link (o : Order Id) (r : AuthorizationOutcome) (h : Inv o = true) :
    absOrder (recordAuthorizationResult o r).1 =
      guarded ((absOrder o).canRecordAuthorizationResult (outOfAuthorization r))
        ((absOrder o).recordAuthorizationResult (outOfAuthorization r)) (absOrder o) := by
  have h3 := OrderSaga.Order.inv_ord_003_of_Inv h
  rcases o with ⟨_, _, _, _, _, st, c, rs, az, fr⟩
  cases st
  case authorizing =>
    simp only [inv_ord_003, decide_eq_true_eq, forall_const] at h3
    obtain ⟨-, haz, -⟩ := h3
    rcases haz with rfl | rfl <;> cases r <;> cases c <;> cases rs <;> cases fr <;> rfl
  all_goals cases r <;> rfl

theorem confirm_link (o : Order Id) :
    absOrder (confirm o).1 = guarded (absOrder o).canConfirm (absOrder o).confirm (absOrder o) := by
  order_cases o

theorem recordCaptured_link (o : Order Id) :
    absOrder (recordCaptured o).1 = guarded (absOrder o).canRecordCaptured (absOrder o).recordCaptured (absOrder o) := by
  order_cases o

theorem recordVoided_link (o : Order Id) :
    absOrder (recordVoided o).1 = guarded (absOrder o).canRecordVoided (absOrder o).recordVoided (absOrder o) := by
  order_cases o

theorem recordReleased_link (o : Order Id) :
    absOrder (recordReleased o).1 = guarded (absOrder o).canRecordReleased (absOrder o).recordReleased (absOrder o) := by
  order_cases o

end OrderSagaChain.Order
