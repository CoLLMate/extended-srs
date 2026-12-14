module
public import OrderSagaExec
public import SafetyProof

/-! Step 3 of the chain on the real model: an executable step of the whole saga, built from the behaviours of
`OrderSagaExec.lean`, refines the transition relation that `../quint/order_saga.qnt` gets through Quint's Lean
embedding.

1. **Bridge.** `abs*` reads a value of `OrderSagaExec` as the value of the embedded spec, `conc*` the other way;
   they are inverse. Each `*_spec` lemma states that a behaviour of `OrderSagaExec` computes what the Quint
   definition of the same name computes. These are the per-aggregate link points (see `OrderSagaExec.lean`).
2. **The executable step.** `execStep` takes a command and the world and returns the next world, or `none` when
   the command is refused. It keeps the world in the embedded spec's own containers (`Std.ExtTreeMap`,
   `Std.ExtTreeSet`); every aggregate decision and the saga's choice of command go through `OrderSagaExec`.
3. **Refinement.** `step_refines`: every step of `execStep` is a `Step` of the spec. `step_complete`: every `Step`
   is a step of `execStep`, so `execStep` refuses nothing that the spec allows. `init_*` do the same for the
   initial state, and `step_veil` carries `step_refines` to Veil's own transition relation of the module. -/

open OrderSagaExec (Command Saga.commandFor)

veil module order_saga

open Quint

namespace Bridge

/-! ### Values -/

def absStatus : OrderSagaExec.OrderStatus → OrderStatus
  | .unplaced => .Unplaced | .reserving => .Reserving | .authorizing => .Authorizing
  | .authorized => .Authorized | .confirmed => .Confirmed | .compensating => .Compensating
  | .cancelled => .Cancelled | .failed => .Failed

def concStatus : OrderStatus → OrderSagaExec.OrderStatus
  | .Unplaced => .unplaced | .Reserving => .reserving | .Authorizing => .authorizing
  | .Authorized => .authorized | .Confirmed => .confirmed | .Compensating => .compensating
  | .Cancelled => .cancelled | .Failed => .failed

def absRs : OrderSagaExec.ReservationStep → ReservationStep
  | .none => .RsNone | .requested => .RsRequested | .held => .RsHeld | .rejected => .RsRejected
  | .releaseRequested => .RsReleaseRequested | .released => .RsReleased

def concRs : ReservationStep → OrderSagaExec.ReservationStep
  | .RsNone => .none | .RsRequested => .requested | .RsHeld => .held | .RsRejected => .rejected
  | .RsReleaseRequested => .releaseRequested | .RsReleased => .released

def absAz : OrderSagaExec.AuthorizationStep → AuthorizationStep
  | .notRequested => .AzNotRequested | .requested => .AzRequested | .unknown => .AzUnknown
  | .authorized => .AzAuthorized | .declined => .AzDeclined | .voidRequested => .AzVoidRequested
  | .voided => .AzVoided | .captureRequested => .AzCaptureRequested | .captured => .AzCaptured

def concAz : AuthorizationStep → OrderSagaExec.AuthorizationStep
  | .AzNotRequested => .notRequested | .AzRequested => .requested | .AzUnknown => .unknown
  | .AzAuthorized => .authorized | .AzDeclined => .declined | .AzVoidRequested => .voidRequested
  | .AzVoided => .voided | .AzCaptureRequested => .captureRequested | .AzCaptured => .captured

def absFr : OrderSagaExec.FailureReason → FailureReason
  | .none => .NoFailure | .outOfStock => .OutOfStock | .authorizationDeclined => .AuthorizationDeclined

def concFr : FailureReason → OrderSagaExec.FailureReason
  | .NoFailure => .none | .OutOfStock => .outOfStock | .AuthorizationDeclined => .authorizationDeclined

def absOut : OrderSagaExec.Outcome → Outcome
  | .none => .NoOutcome | .held => .OutHeld | .rejected => .OutRejected | .authorized => .OutAuthorized
  | .declined => .OutDeclined | .unknown => .OutUnknown

def concOut : Outcome → OrderSagaExec.Outcome
  | .NoOutcome => .none | .OutHeld => .held | .OutRejected => .rejected | .OutAuthorized => .authorized
  | .OutDeclined => .declined | .OutUnknown => .unknown

def absOrder (o : OrderSagaExec.Order) : Order :=
  { status := absStatus o.status, cancelRequested := o.cancelRequested, reservationStep := absRs o.reservationStep,
    authorizationStep := absAz o.authorizationStep, failureReason := absFr o.failureReason, quantity := o.quantity }

def concOrder (o : Order) : OrderSagaExec.Order :=
  { status := concStatus o.status, cancelRequested := o.cancelRequested, reservationStep := concRs o.reservationStep,
    authorizationStep := concAz o.authorizationStep, failureReason := concFr o.failureReason, quantity := o.quantity }

def absResStatus : OrderSagaExec.ReservationStatus → ReservationStatus
  | .noRecord => .NoRecord | .held => .Held | .rejected => .Rejected | .released => .Released

def concResStatus : ReservationStatus → OrderSagaExec.ReservationStatus
  | .NoRecord => .noRecord | .Held => .held | .Rejected => .rejected | .Released => .released

def absRes (r : OrderSagaExec.Reservation) : Reservation := { quantity := r.quantity, status := absResStatus r.status }

def concRes (r : Reservation) : OrderSagaExec.Reservation := { quantity := r.quantity, status := concResStatus r.status }

def absPayStatus : OrderSagaExec.PaymentStatus → PaymentStatus
  | .noPayment => .NoPayment | .authPending => .AuthPending | .authUnknown => .AuthUnknown
  | .authorized => .PayAuthorized | .declined => .PayDeclined | .voided => .PayVoided | .captured => .PayCaptured

def concPayStatus : PaymentStatus → OrderSagaExec.PaymentStatus
  | .NoPayment => .noPayment | .AuthPending => .authPending | .AuthUnknown => .authUnknown
  | .PayAuthorized => .authorized | .PayDeclined => .declined | .PayVoided => .voided | .PayCaptured => .captured

def absPay (p : OrderSagaExec.Payment) : Payment := { captureCount := p.captureCount, status := absPayStatus p.status }

def concPay (p : Payment) : OrderSagaExec.Payment := { captureCount := p.captureCount, status := concPayStatus p.status }

theorem absOrder_conc (o : Order) : absOrder (concOrder o) = o := by
  -- the embedding orders a record's fields by name
  rcases o with ⟨az, c, fr, q, rs, st⟩
  cases az <;> cases fr <;> cases rs <;> cases st <;> rfl

theorem absRes_conc (r : Reservation) : absRes (concRes r) = r := by
  rcases r with ⟨q, st⟩; cases st <;> rfl

theorem absPay_conc (p : Payment) : absPay (concPay p) = p := by
  rcases p with ⟨c, st⟩; cases st <;> rfl

/-! ### Behaviours: each one computes what its Quint definition computes -/

section order
variable (o : OrderSagaExec.Order)

macro "bridge" : tactic => `(tactic| (rcases o with ⟨st, c, rs, az, fr, q⟩; cases st <;> cases c <;> cases rs <;>
  cases az <;> rfl))

theorem canPlace_spec : o.canPlace = order_saga.canPlace (absOrder o) := by bridge
theorem place_spec (q' : Int) : absOrder (o.place q') = order_saga.place (absOrder o) q' := by bridge
theorem canRequestCancel_spec : o.canRequestCancel = order_saga.canRequestCancel (absOrder o) := by
  rcases o with ⟨st, c, rs, az, fr, q⟩; cases st <;> cases c <;> cases fr <;> rfl
theorem requestCancel_spec : absOrder (o.requestCancel) = order_saga.requestCancel (absOrder o) := by bridge
theorem canRecordReservationResult_spec :
    o.canRecordReservationResult = order_saga.canRecordReservationResult (absOrder o) := by bridge
theorem recordReservationResult_spec (held : Bool) :
    absOrder (o.recordReservationResult held) = order_saga.recordReservationResult (absOrder o) held := by
  cases held <;> bridge
theorem canRecordAuthorizationResult_spec (out : OrderSagaExec.Outcome) :
    o.canRecordAuthorizationResult out = order_saga.canRecordAuthorizationResult (absOrder o) (absOut out) := by
  cases out <;> bridge
theorem recordAuthorizationResult_spec (out : OrderSagaExec.Outcome) :
    absOrder (o.recordAuthorizationResult out) = order_saga.recordAuthorizationResult (absOrder o) (absOut out) := by
  cases out <;> bridge
theorem canConfirm_spec : o.canConfirm = order_saga.canConfirm (absOrder o) := by bridge
theorem confirm_spec : absOrder (o.confirm) = order_saga.confirm (absOrder o) := by bridge
theorem canRecordCaptured_spec : o.canRecordCaptured = order_saga.canRecordCaptured (absOrder o) := by bridge
theorem recordCaptured_spec : absOrder (o.recordCaptured) = order_saga.recordCaptured (absOrder o) := by bridge
theorem canRecordVoided_spec : o.canRecordVoided = order_saga.canRecordVoided (absOrder o) := by bridge
theorem recordVoided_spec : absOrder (o.recordVoided) = order_saga.recordVoided (absOrder o) := by bridge
theorem canRecordReleased_spec : o.canRecordReleased = order_saga.canRecordReleased (absOrder o) := by bridge
theorem recordReleased_spec : absOrder (o.recordReleased) = order_saga.recordReleased (absOrder o) := by bridge

end order

/-- The messages a command of the saga is sent as. -/
def commandMsgs (id : String) : Option Command → Quint.Set Msg
  | some (.reserve q) => Set.ofList [msg .MReserve id .NoOutcome q]
  | some .authorize => Set.ofList [msg .MAuthorize id .NoOutcome 0]
  | some .confirm => Set.ofList [msg .MConfirm id .NoOutcome 0]
  | some .capture => Set.ofList [msg .MCapture id .NoOutcome 0]
  | some .void => Set.ofList [msg .MVoid id .NoOutcome 0]
  | some .release => Set.ofList [msg .MRelease id .NoOutcome 0]
  | none => Set.ofList []

theorem commandFor_spec (id : String) (o : OrderSagaExec.Order) :
    commandMsgs id (Saga.commandFor o) = commandsFor id (absOrder o) := by
  rcases o with ⟨st, c, rs, az, fr, q⟩; cases st <;> cases rs <;> cases az <;> rfl

theorem reserve_spec (a q : Int) :
    absRes (OrderSagaExec.Inventory.reserve a q) =
      { quantity := q, status := if decide (a ≥ q) = true then .Held else .Rejected } := by
  simp only [OrderSagaExec.Inventory.reserve, absRes]; split <;> simp_all [absResStatus]

theorem canReserve_spec (r : OrderSagaExec.Reservation) :
    OrderSagaExec.Inventory.canReserve r = decide ((absRes r).status = .NoRecord) := by
  rcases r with ⟨q, st⟩; cases st <;> rfl

theorem release_spec (r : OrderSagaExec.Reservation) :
    absRes (OrderSagaExec.Inventory.release r) = { absRes r with status := .Released } := rfl

theorem canRelease_spec (r : OrderSagaExec.Reservation) :
    OrderSagaExec.Inventory.canRelease r = decide ((absRes r).status = .Held) := by
  rcases r with ⟨q, st⟩; cases st <;> rfl

theorem outcomeOf_reserve_spec (a q : Int) :
    absOut (OrderSagaExec.Inventory.outcomeOf (OrderSagaExec.Inventory.reserve a q)) =
      if decide ((absRes (OrderSagaExec.Inventory.reserve a q)).status = .Held) = true then .OutHeld
      else .OutRejected := by
  simp only [OrderSagaExec.Inventory.outcomeOf, OrderSagaExec.Inventory.reserve, absRes]
  split <;> simp_all [absResStatus, absOut]

section payment
variable (p : OrderSagaExec.Payment)

macro "pbridge" : tactic => `(tactic| (rcases p with ⟨c, st⟩; cases st <;> rfl))

theorem canAuthorize_spec : p.canAuthorize = decide ((absPay p).status = .NoPayment) := by pbridge
theorem authorize_spec : absPay (p.authorize) = { absPay p with status := .AuthPending } := rfl
theorem canRespond_spec : p.canRespond = decide ((absPay p).status = .AuthPending) := by pbridge
theorem respond_spec (d : GatewayDecision) :
    absPay (p.respond (d == .Approve)) = { absPay p with status := resultOf d } := by cases d <;> rfl
theorem outcomeOf_spec (d : GatewayDecision) : absOut (OrderSagaExec.Payment.outcomeOf (d == .Approve)) = order_saga.outcomeOf d := by
  cases d <;> rfl
theorem canTimeout_spec : p.canTimeout = decide ((absPay p).status = .AuthPending) := by pbridge
theorem timeout_spec : absPay (p.timeout) = { absPay p with status := .AuthUnknown } := rfl
theorem canQuery_spec : p.canQuery = decide ((absPay p).status = .AuthUnknown) := by pbridge
theorem canCapture_spec : p.canCapture = decide ((absPay p).status = .PayAuthorized) := by pbridge
theorem capture_spec : absPay (p.capture) = order_saga.capture (absPay p) := rfl
theorem canVoid_spec : p.canVoid = decide ((absPay p).status = .PayAuthorized) := by pbridge
theorem void_spec : absPay (p.void) = { absPay p with status := .PayVoided } := rfl

end payment

end Bridge

/-! ### The executable step of the saga -/

namespace Exec
open Bridge

/-- A command to the saga: the step of one aggregate, of the gateway, or nothing left to do. -/
inductive Cmd where
  | placeOrder (id : String) (q : Int)
  | cancelOrder (id : String)
  | invReserve (id : String) (q : Int)
  | orderOnReservation (id : String) (out : OrderSagaExec.Outcome)
  | payAuthorize (id : String)
  | gatewayDecide (id : String) (approve : Bool)
  | payRespond (id : String)
  | payTimeout (id : String)
  | payQuery (id : String)
  | orderOnAuthorization (id : String) (out : OrderSagaExec.Outcome)
  | orderConfirm (id : String)
  | payCapture (id : String)
  | orderOnCaptured (id : String)
  | payVoid (id : String)
  | orderOnVoided (id : String)
  | invRelease (id : String)
  | orderOnReleased (id : String)
  | idle

def orderAt (w : World) (id : String) : OrderSagaExec.Order := concOrder (Map.get w.orders id)
def paymentAt (w : World) (id : String) : OrderSagaExec.Payment := concPay (Map.get w.payments id)
def inventoryOf (SKU_OF : Std.ExtTreeMap String String compare) (w : World) (id : String) : Inventory :=
  Map.get w.inventory (Map.get SKU_OF id)
def reservationAt (SKU_OF : Std.ExtTreeMap String String compare) (w : World) (id : String) :
    OrderSagaExec.Reservation :=
  concRes (Map.get (inventoryOf SKU_OF w id).reservations id)

/-- The order `id` becomes `o`, and the command the saga asks for is sent in the same step. -/
def setOrder (w : World) (id : String) (o : OrderSagaExec.Order) : World :=
  { w with orders := Map.put w.orders id (absOrder o),
           «network» := Set.union w.network (commandMsgs id (Saga.commandFor o)) }

def setPayment (w : World) (id : String) (p : OrderSagaExec.Payment) (out : List Msg) : World :=
  { w with payments := Map.put w.payments id (absPay p), «network» := Set.union w.network (Set.ofList out) }

def setReservation (SKU_OF : Std.ExtTreeMap String String compare) (w : World) (id : String)
    (r : OrderSagaExec.Reservation) (out : List Msg) : World :=
  { w with inventory := Map.put w.inventory (Map.get SKU_OF id)
             { inventoryOf SKU_OF w id with
               reservations := Map.put (inventoryOf SKU_OF w id).reservations id (absRes r) },
           «network» := Set.union w.network (Set.ofList out) }

def when (b : Prop) [Decidable b] (w : World) : Option World := if b then some w else none

/-- The executable step. The constants are those of the spec's `Theory`; `1 ≤ MAX_QTY` guards every command
but `idle`, because every branch of the spec's `step` chooses a quantity from `1.to(MAX_QTY)`. -/
def execStep {MAX_QTY : Int} {SKUS : Std.ExtTreeSet String compare} {SKU_OF : Std.ExtTreeMap String String compare}
    {ON_HAND : Std.ExtTreeMap String Int compare} {ORDERS : Std.ExtTreeSet String compare}
    (th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS) (w : World) : Cmd → Option World
  | .placeOrder id q =>
    when (id ∈ ORDERS ∧ 1 ≤ q ∧ q ≤ MAX_QTY ∧ (orderAt w id).canPlace = true) (setOrder w id ((orderAt w id).place q))
  | .cancelOrder id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (orderAt w id).canRequestCancel = true)
      (setOrder w id (orderAt w id).requestCancel)
  | .invReserve id q =>
    let r := OrderSagaExec.Inventory.reserve (available (inventoryOf SKU_OF w id)) q
    when (id ∈ ORDERS ∧ 1 ≤ q ∧ q ≤ MAX_QTY ∧ msg .MReserve id .NoOutcome q ∈ w.network ∧
        OrderSagaExec.Inventory.canReserve (reservationAt SKU_OF w id) = true)
      (setReservation SKU_OF w id r [msg .MReserveResult id (absOut (OrderSagaExec.Inventory.outcomeOf r)) 0])
  | .orderOnReservation id out =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (out = .held ∨ out = .rejected) ∧
        msg .MReserveResult id (absOut out) 0 ∈ w.network ∧ (orderAt w id).canRecordReservationResult = true)
      (setOrder w id ((orderAt w id).recordReservationResult (out == .held)))
  | .payAuthorize id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MAuthorize id .NoOutcome 0 ∈ w.network ∧
        (paymentAt w id).canAuthorize = true)
      (setPayment w id (paymentAt w id).authorize [])
  | .gatewayDecide id approve =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ canGatewayDecide w id = true)
      (doGatewayDecide w id (if approve then .Approve else .Decline))
  | .payRespond id =>
    let d := Map.get w.gateway id
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (paymentAt w id).canRespond = true ∧ d ≠ .Undecided)
      (setPayment w id ((paymentAt w id).respond (d == .Approve))
        [msg .MAuthResult id (absOut (OrderSagaExec.Payment.outcomeOf (d == .Approve))) 0])
  | .payTimeout id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (paymentAt w id).canTimeout = true)
      (setPayment w id (paymentAt w id).timeout [msg .MAuthResult id .OutUnknown 0])
  | .payQuery id =>
    let d := Map.get w.gateway id
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (paymentAt w id).canQuery = true ∧ d ≠ .Undecided)
      (setPayment w id ((paymentAt w id).respond (d == .Approve))
        [msg .MAuthResult id (absOut (OrderSagaExec.Payment.outcomeOf (d == .Approve))) 0])
  | .orderOnAuthorization id out =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ (out = .authorized ∨ out = .declined ∨ out = .unknown) ∧
        msg .MAuthResult id (absOut out) 0 ∈ w.network ∧ (orderAt w id).canRecordAuthorizationResult out = true)
      (setOrder w id ((orderAt w id).recordAuthorizationResult out))
  | .orderConfirm id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MConfirm id .NoOutcome 0 ∈ w.network ∧ (orderAt w id).canConfirm = true)
      (setOrder w id (orderAt w id).confirm)
  | .payCapture id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MCapture id .NoOutcome 0 ∈ w.network ∧
        (paymentAt w id).canCapture = true)
      (setPayment w id (paymentAt w id).capture [msg .MCaptured id .NoOutcome 0])
  | .orderOnCaptured id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MCaptured id .NoOutcome 0 ∈ w.network ∧
        (orderAt w id).canRecordCaptured = true)
      (setOrder w id (orderAt w id).recordCaptured)
  | .payVoid id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MVoid id .NoOutcome 0 ∈ w.network ∧ (paymentAt w id).canVoid = true)
      (setPayment w id (paymentAt w id).void [msg .MVoided id .NoOutcome 0])
  | .orderOnVoided id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MVoided id .NoOutcome 0 ∈ w.network ∧
        (orderAt w id).canRecordVoided = true)
      (setOrder w id (orderAt w id).recordVoided)
  | .invRelease id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MRelease id .NoOutcome 0 ∈ w.network ∧
        OrderSagaExec.Inventory.canRelease (reservationAt SKU_OF w id) = true)
      (setReservation SKU_OF w id (OrderSagaExec.Inventory.release (reservationAt SKU_OF w id))
        [msg .MReleased id .NoOutcome 0])
  | .orderOnReleased id =>
    when (id ∈ ORDERS ∧ 1 ≤ MAX_QTY ∧ msg .MReleased id .NoOutcome 0 ∈ w.network ∧
        (orderAt w id).canRecordReleased = true)
      (setOrder w id (orderAt w id).recordReleased)
  | .idle => when (∀ id ∈ ORDERS, ¬ systemEnabledFor w id th = true) w

end Exec

/-! ### The executable step computes the spec's step -/

namespace Exec
open Bridge

theorem setOrder_spec (w : World) (id : String) (f : OrderSagaExec.Order → OrderSagaExec.Order) (g : Order → Order)
    (hf : ∀ e, absOrder (f e) = g (absOrder e)) :
    setOrder w id (f (orderAt w id)) = withOrder w id (g (Map.get w.orders id)) := by
  simp only [setOrder, withOrder, orderAt, commandFor_spec, hf, absOrder_conc]

theorem setPayment_spec (w : World) (id : String) (f : OrderSagaExec.Payment → OrderSagaExec.Payment)
    (g : Payment → Payment) (hf : ∀ e, absPay (f e) = g (absPay e)) (out : List Msg) :
    setPayment w id (f (paymentAt w id)) out = withPayment w id (g (Map.get w.payments id)) (Set.ofList out) := by
  simp only [setPayment, withPayment, paymentAt, hf, absPay_conc]

theorem order_guard (w : World) (id : String) (f : OrderSagaExec.Order → Bool) (g : Order → Bool)
    (hf : ∀ e, f e = g (absOrder e)) : f (orderAt w id) = g (Map.get w.orders id) := by
  rw [hf, orderAt, absOrder_conc]

theorem payment_status (w : World) (id : String) : (absPay (paymentAt w id)).status = (Map.get w.payments id).status := by
  rw [paymentAt, absPay_conc]

theorem reservation_status (SKU_OF) (w : World) (id : String) :
    (absRes (reservationAt SKU_OF w id)).status =
      (Map.get (Map.get w.inventory (Map.get SKU_OF id)).reservations id).status := by
  rw [reservationAt, absRes_conc]; rfl

theorem put_put {ν : Type} [Inhabited ν] (m : Std.ExtTreeMap String ν compare) (k : String) (a b : ν) :
    Map.put (Map.put m k a) k b = Map.put m k b := by
  apply Std.ExtTreeMap.ext_getElem?
  intro j
  simp only [Map.put, Std.ExtTreeMap.getElem?_insert]
  split <;> rfl

/-- `payQuery` of the spec sets the payment pending and then answers; the executable step answers at once. -/
theorem payQuery_spec (w : World) (id : String) :
    setPayment w id ((paymentAt w id).respond (Map.get w.gateway id == .Approve))
        [msg .MAuthResult id (absOut (OrderSagaExec.Payment.outcomeOf (Map.get w.gateway id == .Approve))) 0] =
      doPayQuery w id := by
  simp only [setPayment, doPayQuery, doPayRespond, withPayment, respond_spec, outcomeOf_spec, Map.setBy, put_put,
    paymentAt, absPay_conc, Map.get_put_self]

end Exec

/-! ### Refinement -/

open Bridge Exec


section
variable {MAX_QTY : Int} {SKUS : Std.ExtTreeSet String compare} {SKU_OF : Std.ExtTreeMap String String compare}
  {ON_HAND : Std.ExtTreeMap String Int compare} {ORDERS : Std.ExtTreeSet String compare}
  {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS}

theorem one_mem (h : 1 ≤ MAX_QTY) : (1 : Int) ∈ Set.to 1 MAX_QTY := by simp; omega
theorem held_mem : Outcome.OutHeld ∈ RESERVATION_OUTCOMES := by simp [RESERVATION_OUTCOMES]
theorem authorized_mem : Outcome.OutAuthorized ∈ AUTHORIZATION_OUTCOMES := by simp [AUTHORIZATION_OUTCOMES]
theorem approve_mem : GatewayDecision.Approve ∈ Set.ofList [GatewayDecision.Approve, GatewayDecision.Decline] := by simp

theorem when_some {b : Prop} [Decidable b] {w w' : World} (h : when b w = some w') : b ∧ w = w' := by
  unfold when at h; split at h
  · exact ⟨‹_›, Option.some.inj h⟩
  · contradiction

theorem step_refines {s : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)} {c : Cmd} {w' : World}
    (h : execStep th s.world c = some w') : Step th s { world := w' } := by
  cases c with
  | placeOrder x q =>
    obtain ⟨⟨hx, h1, h2, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canPlace_spec] at hg
    rw [setOrder_spec _ _ (·.place q) (order_saga.place · q) (place_spec · q)]
    exact Step.placeOrder x hx q (by simp; omega) (by simp [canDoPlace, hg]; omega)
  | cancelOrder x =>
    obtain ⟨⟨hx, hq, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canRequestCancel_spec] at hg
    rw [setOrder_spec _ _ _ _ requestCancel_spec]
    exact Step.cancelOrder x hx 1 (one_mem hq) hg
  | orderOnReservation x out =>
    obtain ⟨⟨hx, hq, hout, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canRecordReservationResult_spec] at hg
    have hheld : (out == .held) = decide (absOut out = .OutHeld) := by cases out <;> rfl
    rw [hheld, setOrder_spec _ _ (·.recordReservationResult _) (recordReservationResult · _)
      (recordReservationResult_spec · _)]
    refine Step.systemStepFor_orderOnReservation x hx 1 (one_mem hq) (absOut out) ?_ _ authorized_mem _ approve_mem ?_
    · rcases hout with rfl | rfl <;> simp [RESERVATION_OUTCOMES, absOut]
    · simp only [canOrderOnReservation, Bool.and_eq_true, Set.mem_eq_true, sent]
      refine ⟨⟨?_, hm⟩, hg⟩; rcases hout with rfl | rfl <;> simp [RESERVATION_OUTCOMES, absOut]
  | orderOnAuthorization x out =>
    obtain ⟨⟨hx, hq, hout, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ (·.canRecordAuthorizationResult out) (canRecordAuthorizationResult · (absOut out))
      (canRecordAuthorizationResult_spec · out)] at hg
    rw [setOrder_spec _ _ (·.recordAuthorizationResult out) (recordAuthorizationResult · (absOut out))
      (recordAuthorizationResult_spec · out)]
    have hmem : absOut out ∈ AUTHORIZATION_OUTCOMES := by
      rcases hout with rfl | rfl | rfl <;> simp [AUTHORIZATION_OUTCOMES, absOut]
    refine Step.systemStepFor_orderOnAuthorization x hx 1 (one_mem hq) _ held_mem (absOut out) hmem _ approve_mem ?_
    simp only [canOrderOnAuthorization, Bool.and_eq_true, Set.mem_eq_true, sent]
    exact ⟨⟨hmem, hm⟩, hg⟩
  | orderConfirm x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canConfirm_spec] at hg
    rw [setOrder_spec _ _ _ _ confirm_spec]
    exact Step.systemStepFor_orderConfirm x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp [canOrderConfirm, sent, hm, hg])
  | orderOnCaptured x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canRecordCaptured_spec] at hg
    rw [setOrder_spec _ _ _ _ recordCaptured_spec]
    exact Step.systemStepFor_orderOnCaptured x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp [canOrderOnCaptured, sent, hm, hg])
  | orderOnVoided x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canRecordVoided_spec] at hg
    rw [setOrder_spec _ _ _ _ recordVoided_spec]
    exact Step.systemStepFor_orderOnVoided x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp [canOrderOnVoided, sent, hm, hg])
  | orderOnReleased x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [order_guard _ _ _ _ canRecordReleased_spec] at hg
    rw [setOrder_spec _ _ _ _ recordReleased_spec]
    exact Step.systemStepFor_orderOnReleased x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp [canOrderOnReleased, sent, hm, hg])
  | payAuthorize x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [canAuthorize_spec, payment_status] at hg
    rw [setPayment_spec _ _ _ (fun p => { p with status := .AuthPending }) authorize_spec]
    exact Step.systemStepFor_payAuthorize x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayAuthorize, sent])
  | payRespond x =>
    obtain ⟨⟨hx, hq, hg, hd⟩, rfl⟩ := when_some h
    rw [canRespond_spec, payment_status] at hg
    rw [setPayment_spec _ _ _ (fun p => { p with status := resultOf (Map.get s.world.gateway x) })
      (respond_spec · _), outcomeOf_spec]
    exact Step.systemStepFor_payRespond x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayRespond])
  | payTimeout x =>
    obtain ⟨⟨hx, hq, hg⟩, rfl⟩ := when_some h
    rw [canTimeout_spec, payment_status] at hg
    rw [setPayment_spec _ _ _ (fun p => { p with status := .AuthUnknown }) timeout_spec]
    exact Step.systemStepFor_payTimeout x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayTimeout])
  | payQuery x =>
    obtain ⟨⟨hx, hq, hg, hd⟩, rfl⟩ := when_some h
    rw [canQuery_spec, payment_status] at hg
    rw [payQuery_spec]
    exact Step.systemStepFor_payQuery x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayQuery])
  | payCapture x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [canCapture_spec, payment_status] at hg
    rw [setPayment_spec _ _ _ _ capture_spec]
    exact Step.systemStepFor_payCapture x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayCapture, sent])
  | payVoid x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [canVoid_spec, payment_status] at hg
    rw [setPayment_spec _ _ _ (fun p => { p with status := .PayVoided }) void_spec]
    exact Step.systemStepFor_payVoid x hx 1 (one_mem hq) _ held_mem _ authorized_mem _ approve_mem
      (by simp_all [canPayVoid, sent])
  | gatewayDecide x approve =>
    obtain ⟨⟨hx, hq, hg⟩, rfl⟩ := when_some h
    refine Step.systemStepFor_gatewayDecide x hx 1 (one_mem hq) _ held_mem _ authorized_mem
      (if approve then .Approve else .Decline) (by cases approve <;> simp) hg (by cases approve <;> simp)
  | invReserve x q =>
    obtain ⟨⟨hx, h1, h2, hm, hg⟩, rfl⟩ := when_some h
    rw [canReserve_spec, reservation_status] at hg
    have hs := Step.systemStepFor_invReserve (th := th) (s := s) x hx q (by simp; omega) _ held_mem _ authorized_mem
      _ approve_mem (by dsimp only [canInvReserve, invOf, readFrom]; simp_all [sent, canReserve])
    refine (congrArg (fun w : World => Step th s { world := w }) ?_).mpr hs
    dsimp only [doInvReserve, withInventory, invOf, readFrom, setReservation, inventoryOf]
    simp only [reserve_spec, outcomeOf_reserve_spec, reserve, Map.get_put_self]
  | invRelease x =>
    obtain ⟨⟨hx, hq, hm, hg⟩, rfl⟩ := when_some h
    rw [canRelease_spec, reservation_status] at hg
    have hs := Step.systemStepFor_invRelease (th := th) (s := s) x hx 1 (one_mem hq) _ held_mem _ authorized_mem
      _ approve_mem (by dsimp only [canInvRelease, invOf, readFrom]; simp_all [sent, canRelease])
    refine (congrArg (fun w : World => Step th s { world := w }) ?_).mpr hs
    dsimp only [doInvRelease, withInventory, invOf, readFrom, setReservation, inventoryOf]
    simp only [release_spec, reservationAt, inventoryOf, absRes_conc, release, Map.setBy]
  | idle =>
    obtain ⟨hq, rfl⟩ := when_some h
    exact Step.idle hq


theorem when_pos {b : Prop} [Decidable b] {w : World} (hb : b) : when b w = some w := by simp [when, hb]

theorem one_le {x : Int} (h : x ∈ Set.to 1 MAX_QTY) : 1 ≤ MAX_QTY := by simp at h; omega

theorem absOut_concOut (o : Outcome) : absOut (concOut o) = o := by cases o <;> rfl

theorem step_complete {s t : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)} (h : Step th s t) :
    ∃ c w', execStep th s.world c = some w' ∧ t = { world := w' } := by
  cases h with
  | placeOrder x hx q hq hg =>
    refine ⟨.placeOrder x q, _, ?_, rfl⟩
    simp only [canDoPlace, Bool.and_eq_true, decide_eq_true_eq] at hg
    simp only [Set.mem_to] at hq
    simp only [execStep]
    rw [setOrder_spec _ _ (·.place q) (order_saga.place · q) (place_spec · q)]
    exact when_pos ⟨hx, hq.1, hq.2, by rw [order_guard _ _ _ _ canPlace_spec]; exact hg.1⟩
  | cancelOrder x hx _ hq hg =>
    refine ⟨.cancelOrder x, _, ?_, rfl⟩
    simp only [execStep]
    rw [setOrder_spec _ _ _ _ requestCancel_spec]
    exact when_pos ⟨hx, one_le hq, by rw [order_guard _ _ _ _ canRequestCancel_spec]; exact hg⟩
  | systemStepFor_orderOnReservation x hx _ hq out hout _ _ _ _ hg =>
    refine ⟨.orderOnReservation x (concOut out), _, ?_, rfl⟩
    simp only [canOrderOnReservation, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [RESERVATION_OUTCOMES, Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at hout
    simp only [execStep]
    have hheld : (concOut out == .held) = decide (out = .OutHeld) := by rcases hout with rfl | rfl <;> rfl
    rw [hheld, setOrder_spec _ _ (·.recordReservationResult _) (recordReservationResult · _)
      (recordReservationResult_spec · _)]
    refine when_pos ⟨hx, one_le hq, by rcases hout with rfl | rfl <;> simp [concOut], by rw [absOut_concOut]; exact hg.1.2,
      by rw [order_guard _ _ _ _ canRecordReservationResult_spec]; exact hg.2⟩
  | systemStepFor_orderOnAuthorization x hx _ hq _ _ out hout _ _ hg =>
    refine ⟨.orderOnAuthorization x (concOut out), _, ?_, rfl⟩
    simp only [canOrderOnAuthorization, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [AUTHORIZATION_OUTCOMES, Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at hout
    simp only [execStep]
    rw [setOrder_spec _ _ (·.recordAuthorizationResult _) (recordAuthorizationResult · _)
      (recordAuthorizationResult_spec · _), absOut_concOut]
    refine when_pos ⟨hx, one_le hq, by rcases hout with rfl | rfl | rfl <;> simp [concOut],
      by simpa [absOut_concOut] using hg.1.2, ?_⟩
    rw [order_guard _ _ (·.canRecordAuthorizationResult _) (canRecordAuthorizationResult · _)
      (canRecordAuthorizationResult_spec · _), absOut_concOut]
    exact hg.2
  | systemStepFor_orderConfirm x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.orderConfirm x, _, ?_, rfl⟩
    simp only [canOrderConfirm, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [execStep]
    rw [setOrder_spec _ _ _ _ confirm_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [order_guard _ _ _ _ canConfirm_spec]; exact hg.2⟩
  | systemStepFor_orderOnCaptured x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.orderOnCaptured x, _, ?_, rfl⟩
    simp only [canOrderOnCaptured, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [execStep]
    rw [setOrder_spec _ _ _ _ recordCaptured_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [order_guard _ _ _ _ canRecordCaptured_spec]; exact hg.2⟩
  | systemStepFor_orderOnVoided x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.orderOnVoided x, _, ?_, rfl⟩
    simp only [canOrderOnVoided, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [execStep]
    rw [setOrder_spec _ _ _ _ recordVoided_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [order_guard _ _ _ _ canRecordVoided_spec]; exact hg.2⟩
  | systemStepFor_orderOnReleased x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.orderOnReleased x, _, ?_, rfl⟩
    simp only [canOrderOnReleased, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    simp only [execStep]
    rw [setOrder_spec _ _ _ _ recordReleased_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [order_guard _ _ _ _ canRecordReleased_spec]; exact hg.2⟩
  | systemStepFor_payAuthorize x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payAuthorize x, _, ?_, rfl⟩
    simp only [canPayAuthorize, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [setPayment_spec _ _ _ (fun p => { p with status := .AuthPending }) authorize_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [canAuthorize_spec, payment_status]; simp [hg.2]⟩
  | systemStepFor_payRespond x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payRespond x, _, ?_, rfl⟩
    simp only [canPayRespond, Bool.and_eq_true, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [setPayment_spec _ _ _ (fun p => { p with status := resultOf (Map.get s.world.gateway x) })
      (respond_spec · _), outcomeOf_spec]
    exact when_pos ⟨hx, one_le hq, by rw [canRespond_spec, payment_status]; simp [hg.1], hg.2⟩
  | systemStepFor_payTimeout x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payTimeout x, _, ?_, rfl⟩
    simp only [canPayTimeout, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [setPayment_spec _ _ _ (fun p => { p with status := .AuthUnknown }) timeout_spec]
    exact when_pos ⟨hx, one_le hq, by rw [canTimeout_spec, payment_status]; simp [hg]⟩
  | systemStepFor_payQuery x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payQuery x, _, ?_, rfl⟩
    simp only [canPayQuery, Bool.and_eq_true, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [payQuery_spec]
    exact when_pos ⟨hx, one_le hq, by rw [canQuery_spec, payment_status]; simp [hg.1], hg.2⟩
  | systemStepFor_payCapture x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payCapture x, _, ?_, rfl⟩
    simp only [canPayCapture, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [setPayment_spec _ _ _ _ capture_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [canCapture_spec, payment_status]; simp [hg.2]⟩
  | systemStepFor_payVoid x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.payVoid x, _, ?_, rfl⟩
    simp only [canPayVoid, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    simp only [execStep]
    rw [setPayment_spec _ _ _ (fun p => { p with status := .PayVoided }) void_spec]
    exact when_pos ⟨hx, one_le hq, hg.1, by rw [canVoid_spec, payment_status]; simp [hg.2]⟩
  | systemStepFor_gatewayDecide x hx _ hq _ _ _ _ d hd hg hnd =>
    simp only [Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at hd
    refine ⟨.gatewayDecide x (d == .Approve), _, ?_, rfl⟩
    simp only [execStep]
    have : (if (d == .Approve) = true then GatewayDecision.Approve else .Decline) = d := by
      rcases hd with rfl | rfl <;> rfl
    rw [this]
    exact when_pos ⟨hx, one_le hq, hg⟩
  | systemStepFor_invReserve x hx q hq _ _ _ _ _ _ hg =>
    refine ⟨.invReserve x q, _, ?_, rfl⟩
    dsimp only [canInvReserve, invOf, readFrom] at hg
    simp only [Bool.and_eq_true, Set.mem_eq_true, sent, canReserve, decide_eq_true_eq] at hg
    simp only [Set.mem_to] at hq
    dsimp only [execStep, doInvReserve, withInventory, invOf, readFrom, setReservation, inventoryOf]
    simp only [reserve_spec, outcomeOf_reserve_spec, reserve, Map.get_put_self]
    exact when_pos ⟨hx, hq.1, hq.2, hg.1, by rw [canReserve_spec, reservation_status]; simp [hg.2]⟩
  | systemStepFor_invRelease x hx _ hq _ _ _ _ _ _ hg =>
    refine ⟨.invRelease x, _, ?_, rfl⟩
    dsimp only [canInvRelease, invOf, readFrom] at hg
    simp only [Bool.and_eq_true, Set.mem_eq_true, sent, canRelease, decide_eq_true_eq] at hg
    dsimp only [execStep, doInvRelease, withInventory, invOf, readFrom, setReservation, inventoryOf]
    simp only [release_spec, reservationAt, inventoryOf, absRes_conc, release, Map.setBy]
    exact when_pos ⟨hx, one_le hq, hg.1, by simp [canRelease_spec, absRes_conc, hg.2]⟩
  | idle hq =>
    exact ⟨.idle, s.world, when_pos hq, rfl⟩

/-! ### Initial states -/

/-- The initial world, built from the default values of `OrderSagaExec`. -/
def execInit (SKUS : Std.ExtTreeSet String compare) (ON_HAND : Std.ExtTreeMap String Int compare)
    (ORDERS : Std.ExtTreeSet String compare) : World :=
  { gateway := Map.mapBy ORDERS fun _ => .Undecided,
    inventory := Map.mapBy SKUS fun s =>
      { onHand := Map.get ON_HAND s, reservations := Map.mapBy ORDERS fun _ => absRes default },
    «network» := Set.ofList [],
    orders := Map.mapBy ORDERS fun _ => absOrder default,
    payments := Map.mapBy ORDERS fun _ => absPay default }

theorem init_refines : Initial th { world := execInit SKUS ON_HAND ORDERS } := Initial.init

theorem init_complete {t : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)} (h : Initial th t) :
    t = { world := execInit SKUS ON_HAND ORDERS } := by
  cases h; rfl

end

/-! ### Against Veil's own transition relation

`#gen_steps` proves that each of Veil's transitions is a `Step` (in `reachable_induction`), not the converse.
`step_is_veil_tr` closes that gap for this spec: the unfolded transition of each action is the arguments of its
`Step` constructor followed by the equation of the next state. -/


macro "unfold_tr " a:ident : tactic => `(tactic| (
  simp only [relationalTransitionSystem, Next, NextAct, $(Lean.mkIdent (a.getId ++ `ext ++ `derived_eq)):ident,
    $(Lean.mkIdent (a.getId ++ `ext ++ `tr)):ident]
  dsimp -failIfUnchanged +instances only [Veil.FieldRepresentation.get, Veil.FieldRepresentation.setSingle, getFrom,
    setIn, id, Veil.CanonicalField.set, Veil.IteratedArrow.curry, Veil.IteratedArrow.uncurry, Veil.FieldUpdatePat.match,
    Veil.IteratedProd.patCmp, Option.elim, ↓reduceIte]
  simp -failIfUnchanged only [ite_true, eq_self_iff_true]))

theorem step_is_veil_tr {MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {s s'}
    (h : Step th s s') : ∃ l, (relationalTransitionSystem MAX_QTY SKUS SKU_OF ON_HAND ORDERS).tr th s l s' := by
  cases h with
  | placeOrder x hx q hq hg =>
    refine ⟨Label.placeOrder, ?_⟩; unfold_tr placeOrder; exact ⟨x, hx, q, hq, hg, rfl⟩
  | cancelOrder x hx q hq hg =>
    refine ⟨Label.cancelOrder, ?_⟩; unfold_tr cancelOrder; exact ⟨x, hx, q, hq, hg, rfl⟩
  | systemStepFor_invReserve x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_invReserve, ?_⟩; unfold_tr systemStepFor_invReserve; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderOnReservation x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderOnReservation, ?_⟩; unfold_tr systemStepFor_orderOnReservation; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payAuthorize x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payAuthorize, ?_⟩; unfold_tr systemStepFor_payAuthorize; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payRespond x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payRespond, ?_⟩; unfold_tr systemStepFor_payRespond; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payTimeout x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payTimeout, ?_⟩; unfold_tr systemStepFor_payTimeout; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payQuery x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payQuery, ?_⟩; unfold_tr systemStepFor_payQuery; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderOnAuthorization x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderOnAuthorization, ?_⟩; unfold_tr systemStepFor_orderOnAuthorization; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderConfirm x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderConfirm, ?_⟩; unfold_tr systemStepFor_orderConfirm; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payCapture x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payCapture, ?_⟩; unfold_tr systemStepFor_payCapture; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderOnCaptured x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderOnCaptured, ?_⟩; unfold_tr systemStepFor_orderOnCaptured; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_payVoid x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_payVoid, ?_⟩; unfold_tr systemStepFor_payVoid; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderOnVoided x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderOnVoided, ?_⟩; unfold_tr systemStepFor_orderOnVoided; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_invRelease x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_invRelease, ?_⟩; unfold_tr systemStepFor_invRelease; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_orderOnReleased x hx q hq a ha b hb d hd hg =>
    refine ⟨Label.systemStepFor_orderOnReleased, ?_⟩; unfold_tr systemStepFor_orderOnReleased; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, rfl⟩
  | systemStepFor_gatewayDecide x hx q hq a ha b hb d hd hg hnd =>
    refine ⟨Label.systemStepFor_gatewayDecide, ?_⟩; unfold_tr systemStepFor_gatewayDecide; exact ⟨x, hx, q, hq, a, ha, b, hb, d, hd, hg, hnd, rfl⟩
  | idle hq =>
    refine ⟨Label.idle, ?_⟩; unfold_tr idle; exact ⟨hq, trivial⟩

/-- Step 3 against Veil's own semantics: a step of the executable saga is a transition of the embedded spec. -/
theorem step_veil {MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS}
    {s : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)} {c : Cmd} {w' : World}
    (h : execStep th s.world c = some w') :
    ∃ l, (relationalTransitionSystem MAX_QTY SKUS SKU_OF ON_HAND ORDERS).tr th s l { world := w' } :=
  step_is_veil_tr (step_refines h)

/-- info: 'order_saga.step_veil' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms step_veil
/-- info: 'order_saga.step_complete' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms step_complete
/-- info: 'order_saga.init_refines' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms init_refines
/-- info: 'order_saga.init_complete' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms init_complete

end order_saga
