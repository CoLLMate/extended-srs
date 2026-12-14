import OrderSagaChain.Order
import OrderSagaChain.Payment
import OrderSagaChain.Available

/-! Every step of the executable saga is a step of the aggregates.

`Aggregates` is the system as the aggregate specs of `../../impl/lean` see it: an order and a payment per order ID
(`none` until they are created) and an inventory per SKU. `Sim w A` relates a world of the model to it: every order,
payment and reservation record of `w` is the aggregate's one read through the abstractions of `Order`, `Payment`
and `Inventory`, and every aggregate keeps the invariants of `srs.md` that `../../impl/lean` proves.

`aggStep` maps a command of `execStep` to one behaviour of one aggregate, with the arguments the command and the
world give (the outcome of a result message, the gateway's decision, the quantity). `gatewayDecide` and `idle` touch
no aggregate. What the model does not know, the customer, the amount and the payment ID, comes from `Env`.

* `sim_init`: the initial world of the model is related to "no orders, no payments, the stock on hand".
* `sim_step`: when `execStep` takes a step, the aggregate behaviour of `aggStep` takes the same step, and the
  relation holds again. With PR #3 (`execStep` refines the Veil embedding of `../../quint/order_saga.qnt` both ways)
  each step of the model is a step of the aggregate specs. -/

namespace OrderSagaChain.Saga

open Quint order_saga order_saga.Exec order_saga.Bridge

abbrev AggOrder := OrderSaga.Order.Order String
abbrev AggPayment := OrderSaga.Payment.Payment String
abbrev AggInventory := OrderSaga.Inventory.Inventory String

/-- The aggregates of the whole system. -/
structure Aggregates where
  orders : String → Option AggOrder
  payments : String → Option AggPayment
  inventories : String → AggInventory

/-- What the aggregates hold and the model does not. -/
structure Env where
  customerOf : String → String
  amountOf : String → Int
  paymentIdOf : String → String
  amount_pos : ∀ id, 1 ≤ amountOf id

/-- The world `w` of the model reads the aggregates `A`, which keep their invariants. -/
structure Sim (w : World) (A : Aggregates) : Prop where
  orders : ∀ id, orderAt w id = Order.abs (A.orders id)
  ordersInv : ∀ id o, A.orders id = some o → OrderSaga.Order.Inv o = true
  payments : ∀ id, paymentAt w id = Payment.abs (A.payments id)
  paymentsInv : ∀ id p, A.payments id = some p → OrderSaga.Payment.Inv p = true
  inventories : ∀ s, Available.Agrees (Map.get w.inventory s) (A.inventories s)
  inventoriesInv : ∀ s, OrderSaga.Inventory.Inv (A.inventories s) = true

/-! ### The aggregate step of each command -/

def update {α : Type} (f : String → α) (k : String) (v : α) : String → α := fun j => if j = k then v else f j

def updOrder (A : Aggregates) (id : String) (f : AggOrder → AggOrder) : Aggregates :=
  { A with orders := update A.orders id ((A.orders id).map f) }

def updPayment (A : Aggregates) (id : String) (f : AggPayment → AggPayment) : Aggregates :=
  { A with payments := update A.payments id ((A.payments id).map f) }

def updInventory (A : Aggregates) (s : String) (f : AggInventory → AggInventory) : Aggregates :=
  { A with inventories := update A.inventories s (f (A.inventories s)) }

/-- The argument of the order's `recordReservationResult` for the outcome of a result message. -/
def reservationResult (out : OrderSagaExec.Outcome) : OrderSaga.Order.ReservationResult :=
  if out == .held then .held else .rejected

/-- The argument of the order's `recordAuthorizationResult` for the outcome of a result message. -/
def authorizationOutcome : OrderSagaExec.Outcome → OrderSaga.Order.AuthorizationOutcome
  | .authorized => .authorized
  | .declined => .declined
  | _ => .unknown

/-- The payment's answer for the gateway's decision. -/
def gatewayResult (d : GatewayDecision) : OrderSaga.Payment.AuthorizationResult :=
  if d == .Approve then .authorized else .declined

def queryResult (d : GatewayDecision) : OrderSaga.Payment.QueryResult :=
  if d == .Approve then .authorized else .declined

/-- The order `place` creates, if it accepts the command. -/
def placed (env : Env) (SKU_OF : Std.ExtTreeMap String String compare) (A : Aggregates) (id : String) (q : Int) :
    Option AggOrder :=
  match OrderSaga.Order.place id (env.customerOf id) (Map.get SKU_OF id) q (env.amountOf id) with
  | some (o, _) => some o
  | none => A.orders id

/-- The payment `requestAuthorization` creates for the order's amount, when the order has none yet. -/
def authorizationRequested (env : Env) (A : Aggregates) (id : String) : Option AggPayment :=
  match A.payments id with
  | none => (OrderSaga.Payment.requestAuthorization (env.paymentIdOf id) id (env.amountOf id)).map (·.1)
  | some p => some p

/-- The step of the aggregates that a command of `execStep` is. -/
def aggStep (env : Env) (SKU_OF : Std.ExtTreeMap String String compare) (w : World) (A : Aggregates) : Cmd → Aggregates
  | .placeOrder id q => { A with orders := update A.orders id (placed env SKU_OF A id q) }
  | .cancelOrder id => updOrder A id (fun x => (OrderSaga.Order.requestCancel x).1)
  | .orderOnReservation id out => updOrder A id (fun x => (OrderSaga.Order.recordReservationResult x (reservationResult out)).1)
  | .orderOnAuthorization id out =>
    updOrder A id (fun x => (OrderSaga.Order.recordAuthorizationResult x (authorizationOutcome out)).1)
  | .orderConfirm id => updOrder A id (fun x => (OrderSaga.Order.confirm x).1)
  | .orderOnCaptured id => updOrder A id (fun x => (OrderSaga.Order.recordCaptured x).1)
  | .orderOnVoided id => updOrder A id (fun x => (OrderSaga.Order.recordVoided x).1)
  | .orderOnReleased id => updOrder A id (fun x => (OrderSaga.Order.recordReleased x).1)
  | .payAuthorize id => { A with payments := update A.payments id (authorizationRequested env A id) }
  | .payRespond id =>
    updPayment A id (fun x => (OrderSaga.Payment.recordAuthorizationResult x (gatewayResult (Map.get w.gateway id))).1)
  | .payTimeout id => updPayment A id (fun x => (OrderSaga.Payment.recordTimeout x).1)
  | .payQuery id => updPayment A id (fun x => (OrderSaga.Payment.recordQueryResult x (queryResult (Map.get w.gateway id))).1)
  | .payCapture id => updPayment A id (fun x => (OrderSaga.Payment.capture x).1)
  | .payVoid id => updPayment A id (fun x => (OrderSaga.Payment.void x).1)
  | .invReserve id q => updInventory A (Map.get SKU_OF id) (fun x => (OrderSaga.Inventory.reserve x id q).1)
  | .invRelease id => updInventory A (Map.get SKU_OF id) (fun x => (OrderSaga.Inventory.release x id).1)
  | .gatewayDecide _ _ => A
  | .idle => A

/-! ### The writers of the world -/

theorem if_pos' {α : Type} {c : Prop} [Decidable c] (h : c) {t e : α} : (if c then t else e) = t := by simp [h]

theorem concOrder_abs (o : OrderSagaExec.Order) : concOrder (absOrder o) = o := by
  rcases o with ⟨st, c, rs, az, fr, q⟩; cases st <;> cases rs <;> cases az <;> cases fr <;> rfl

theorem concPay_abs (p : OrderSagaExec.Payment) : concPay (absPay p) = p := by
  rcases p with ⟨c, st⟩; cases st <;> rfl

theorem concRes_abs (r : OrderSagaExec.Reservation) : concRes (absRes r) = r := by
  rcases r with ⟨q, st⟩; cases st <;> rfl

theorem get_put' {ν : Type} [Inhabited ν] (m : Std.ExtTreeMap String ν compare) (k j : String) (v : ν) :
    Map.get (Map.put m k v) j = if j = k then v else Map.get m j := by
  rw [Map.get_put]; by_cases h : j = k
  · simp [h]
  · simp [h, Ne.symm h]

theorem orderAt_setOrder (w : World) (id j : String) (o : OrderSagaExec.Order) :
    orderAt (setOrder w id o) j = if j = id then o else orderAt w j := by
  simp only [orderAt, setOrder, get_put']; split <;> simp [concOrder_abs]

theorem paymentAt_setPayment (w : World) (id j : String) (p : OrderSagaExec.Payment) (out : List Msg) :
    paymentAt (setPayment w id p out) j = if j = id then p else paymentAt w j := by
  simp only [paymentAt, setPayment, get_put']; split <;> simp [concPay_abs]

/-! ### Order commands -/

section
variable {w : World} {A : Aggregates}

theorem unplaced_abs : (Order.abs (none : Option AggOrder)) = Order.unplaced := rfl

/-- An order command whose model behaviour is `fe` under the guard `g`, and whose aggregate behaviour is `fa`. -/
theorem order_step (hs : Sim w A) (id : String) (g : OrderSagaExec.Order → Bool) (fe : OrderSagaExec.Order → OrderSagaExec.Order)
    (fa : AggOrder → AggOrder) (hnone : g Order.unplaced = false)
    (hlink : ∀ o, OrderSaga.Order.Inv o = true → g (Order.absOrder o) = true → Order.absOrder (fa o) = fe (Order.absOrder o))
    (hinv : ∀ o, OrderSaga.Order.Inv o = true → OrderSaga.Order.Inv (fa o) = true)
    (hg : g (orderAt w id) = true) :
    Sim (setOrder w id (fe (orderAt w id))) (updOrder A id fa) := by
  have ho := hs.orders id
  cases hA : A.orders id with
  | none => rw [ho, hA, unplaced_abs, hnone] at hg; contradiction
  | some o =>
    rw [hA] at ho
    have hio := hs.ordersInv id o hA
    refine ⟨?_, ?_, hs.payments, hs.paymentsInv, hs.inventories, hs.inventoriesInv⟩
    · intro j
      rw [orderAt_setOrder]
      simp only [updOrder, update]
      split
      · subst_vars; rw [hA, ho]; simp only [Option.map_some, Order.abs]
        rw [ho] at hg; exact (hlink o hio hg).symm
      · exact hs.orders j
    · intro j o' h
      simp only [updOrder, update] at h
      split at h
      · subst_vars; rw [hA] at h; cases h; exact hinv o hio
      · exact hs.ordersInv j o' h

end

/-! ### Payment commands -/

section
variable {w : World} {A : Aggregates}

theorem payment_step (hs : Sim w A) (id : String) (g : OrderSagaExec.Payment → Bool)
    (fe : OrderSagaExec.Payment → OrderSagaExec.Payment) (fa : AggPayment → AggPayment) (out : List Msg)
    (hnone : g Payment.none' = false)
    (hlink : ∀ p, g (Payment.absPayment p) = true → Payment.absPayment (fa p) = fe (Payment.absPayment p))
    (hinv : ∀ p, OrderSaga.Payment.Inv p = true → OrderSaga.Payment.Inv (fa p) = true)
    (hg : g (paymentAt w id) = true) :
    Sim (setPayment w id (fe (paymentAt w id)) out) (updPayment A id fa) := by
  have hp := hs.payments id
  cases hA : A.payments id with
  | none => rw [hp, hA] at hg; simp only [Payment.abs, hnone] at hg; contradiction
  | some p =>
    rw [hA] at hp
    have hip := hs.paymentsInv id p hA
    refine ⟨hs.orders, hs.ordersInv, ?_, ?_, hs.inventories, hs.inventoriesInv⟩
    · intro j
      rw [paymentAt_setPayment]
      simp only [updPayment, update]
      split
      · subst_vars; rw [hA, hp]; simp only [Option.map_some, Payment.abs]
        rw [hp] at hg; exact (hlink p hg).symm
      · exact hs.payments j
    · intro j p' h
      simp only [updPayment, update] at h
      split at h
      · subst_vars; rw [hA] at h; cases h; exact hinv p hip
      · exact hs.paymentsInv j p' h

end

/-! ### Inventory commands -/

section
variable {w : World} {A : Aggregates} {SKU_OF : Std.ExtTreeMap String String compare}

theorem reservationAt_eq (hs : Sim w A) (id : String) :
    reservationAt SKU_OF w id = Inventory.absAt (A.inventories (Map.get SKU_OF id)) id :=
  (hs.inventories (Map.get SKU_OF id)).2 id

theorem nodup_of_Inv {inv : AggInventory} (h : OrderSaga.Inventory.Inv inv = true) :
    (inv.reservations.map (·.orderId)).Nodup := by
  have := OrderSaga.Inventory.inv_inv_002_of_Inv h
  simpa [OrderSaga.Inventory.inv_inv_002] using this

theorem reserve_onHand (inv : AggInventory) (i : String) (q : Int) :
    (OrderSaga.Inventory.reserve inv i q).1.onHand = inv.onHand := by
  unfold OrderSaga.Inventory.reserve; split
  · rfl
  · split
    · rfl
    · split <;> rfl

theorem release_onHand (inv : AggInventory) (i : String) :
    (OrderSaga.Inventory.release inv i).1.onHand = inv.onHand := by
  unfold OrderSaga.Inventory.release; split
  · split <;> rfl
  · rfl

/-- A command that writes the record of order `id` as `fe` does, which the inventory of its SKU does as `fa` does. -/
theorem inventory_step (hs : Sim w A) (id : String) (r : OrderSagaExec.Reservation) (out : List Msg)
    (fa : AggInventory → AggInventory)
    (hon : (fa (A.inventories (Map.get SKU_OF id))).onHand = (A.inventories (Map.get SKU_OF id)).onHand)
    (hself : Inventory.absAt (fa (A.inventories (Map.get SKU_OF id))) id = r)
    (hframe : ∀ k, k ≠ id → Inventory.absAt (fa (A.inventories (Map.get SKU_OF id))) k =
      Inventory.absAt (A.inventories (Map.get SKU_OF id)) k)
    (hinv : OrderSaga.Inventory.Inv (fa (A.inventories (Map.get SKU_OF id))) = true) :
    Sim (setReservation SKU_OF w id r out) (updInventory A (Map.get SKU_OF id) fa) := by
  refine ⟨hs.orders, hs.ordersInv, hs.payments, hs.paymentsInv, ?_, ?_⟩
  · intro s
    simp only [setReservation, updInventory, update, get_put']
    split
    · rename_i hsk; subst hsk
      obtain ⟨hon0, hrec0⟩ := hs.inventories (Map.get SKU_OF id)
      refine ⟨by simp only [inventoryOf]; rw [hon0, hon], ?_⟩
      intro k
      rw [get_put']
      split
      · rename_i hk; subst hk; rw [concRes_abs, hself]
      · rename_i hk; rw [hframe k hk]; exact hrec0 k
    · exact hs.inventories s
  · intro s
    simp only [updInventory, update]
    split
    · rename_i hsk; subst hsk; exact hinv
    · exact hs.inventoriesInv s

end

/-! ### Every step of `execStep` is a step of the aggregates -/

section
variable {MAX_QTY : Int} {SKUS : Std.ExtTreeSet String compare} {SKU_OF : Std.ExtTreeMap String String compare}
  {ON_HAND : Std.ExtTreeMap String Int compare} {ORDERS : Std.ExtTreeSet String compare}
  {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS}

theorem sim_step (env : Env) {w w' : World} {A : Aggregates} {c : Cmd} (hs : Sim w A) (h : execStep th w c = some w') :
    Sim w' (aggStep env SKU_OF w A c) := by
  cases c with
  | placeOrder id q =>
    obtain ⟨⟨-, hq, -, hg⟩, rfl⟩ := when_some h
    have ho := hs.orders id
    cases hA : A.orders id with
    | some o => rw [ho, hA, Order.canPlace_some] at hg; contradiction
    | none =>
      have hsome := Order.place_some (i := id) (c := env.customerOf id) (s := Map.get SKU_OF id) (q := q)
        (a := env.amountOf id)
      simp only [hq, env.amount_pos id, decide_true, Bool.and_self, Option.isSome_iff_exists] at hsome
      obtain ⟨⟨o, e⟩, hpl⟩ := hsome
      obtain ⟨hlink, -⟩ := Order.place_link hpl
      refine ⟨?_, ?_, hs.payments, hs.paymentsInv, hs.inventories, hs.inventoriesInv⟩
      · intro j
        rw [orderAt_setOrder]
        simp only [aggStep, update, placed, hpl]
        split
        · subst_vars; rw [ho, hA, hlink]
        · exact hs.orders j
      · intro j o' h'
        simp only [aggStep, update, placed, hpl] at h'
        split at h'
        · cases h'; exact OrderSaga.Order.place_inv hpl
        · exact hs.ordersInv j o' h'
  | cancelOrder id =>
    obtain ⟨⟨-, -, hg⟩, rfl⟩ := when_some h
    exact order_step hs id OrderSagaExec.Order.canRequestCancel OrderSagaExec.Order.requestCancel
      (fun x => (OrderSaga.Order.requestCancel x).1) rfl
      (fun o _ hg => by rw [Order.requestCancel_link, Order.guarded, if_pos' hg])
      OrderSaga.Order.requestCancel_inv hg
  | orderOnReservation id out =>
    obtain ⟨⟨-, -, -, -, hg⟩, rfl⟩ := when_some h
    have hres : (Order.outOfReservation (reservationResult out) == .held) = (out == .held) := by
      cases out <;> rfl
    exact order_step hs id OrderSagaExec.Order.canRecordReservationResult (OrderSagaExec.Order.recordReservationResult · (out == .held))
      (fun x => (OrderSaga.Order.recordReservationResult x (reservationResult out)).1) rfl
      (fun o _ hg => by rw [Order.recordReservationResult_link, Order.guarded, if_pos' hg, hres])
      (fun o ho => OrderSaga.Order.recordReservationResult_inv o _ ho) hg
  | orderOnAuthorization id out =>
    obtain ⟨⟨-, -, hout, -, hg⟩, rfl⟩ := when_some h
    have hres : Order.outOfAuthorization (authorizationOutcome out) = out := by
      rcases hout with rfl | rfl | rfl <;> rfl
    exact order_step hs id (OrderSagaExec.Order.canRecordAuthorizationResult · out) (OrderSagaExec.Order.recordAuthorizationResult · out)
      (fun x => (OrderSaga.Order.recordAuthorizationResult x (authorizationOutcome out)).1) rfl
      (fun o hi hg => by rw [Order.recordAuthorizationResult_link _ _ hi, hres, Order.guarded, if_pos' (hres ▸ hg)])
      (fun o ho => OrderSaga.Order.recordAuthorizationResult_inv o _ ho) hg
  | orderConfirm id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact order_step hs id OrderSagaExec.Order.canConfirm OrderSagaExec.Order.confirm
      (fun x => (OrderSaga.Order.confirm x).1) rfl (fun o _ hg => by rw [Order.confirm_link, Order.guarded, if_pos' hg])
      OrderSaga.Order.confirm_inv hg
  | orderOnCaptured id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact order_step hs id OrderSagaExec.Order.canRecordCaptured OrderSagaExec.Order.recordCaptured
      (fun x => (OrderSaga.Order.recordCaptured x).1) rfl (fun o _ hg => by rw [Order.recordCaptured_link, Order.guarded, if_pos' hg])
      OrderSaga.Order.recordCaptured_inv hg
  | orderOnVoided id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact order_step hs id OrderSagaExec.Order.canRecordVoided OrderSagaExec.Order.recordVoided
      (fun x => (OrderSaga.Order.recordVoided x).1) rfl (fun o _ hg => by rw [Order.recordVoided_link, Order.guarded, if_pos' hg])
      OrderSaga.Order.recordVoided_inv hg
  | orderOnReleased id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact order_step hs id OrderSagaExec.Order.canRecordReleased OrderSagaExec.Order.recordReleased
      (fun x => (OrderSaga.Order.recordReleased x).1) rfl (fun o _ hg => by rw [Order.recordReleased_link, Order.guarded, if_pos' hg])
      OrderSaga.Order.recordReleased_inv hg
  | payAuthorize id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    have hp := hs.payments id
    cases hA : A.payments id with
    | some p => rw [hp, hA, Payment.canAuthorize_some] at hg; contradiction
    | none =>
      have hsome := Payment.requestAuthorization_some (i := env.paymentIdOf id) (o := id) (a := env.amountOf id)
      simp only [env.amount_pos id, decide_true, Option.isSome_iff_exists] at hsome
      obtain ⟨⟨p, e⟩, hra⟩ := hsome
      obtain ⟨hlink, -⟩ := Payment.requestAuthorization_link hra
      refine ⟨hs.orders, hs.ordersInv, ?_, ?_, hs.inventories, hs.inventoriesInv⟩
      · intro j
        rw [paymentAt_setPayment]
        simp only [aggStep, update, authorizationRequested, hA, hra, Option.map_some]
        split
        · subst_vars; rw [hp, hA, hlink]
        · exact hs.payments j
      · intro j p' h'
        simp only [aggStep, update, authorizationRequested, hA, hra, Option.map_some] at h'
        split at h'
        · cases h'; exact OrderSaga.Payment.requestAuthorization_inv hra
        · exact hs.paymentsInv j p' h'
  | gatewayDecide id approve =>
    obtain ⟨-, rfl⟩ := when_some h
    exact ⟨hs.orders, hs.ordersInv, hs.payments, hs.paymentsInv, hs.inventories, hs.inventoriesInv⟩
  | payRespond id =>
    obtain ⟨⟨-, -, hg, -⟩, rfl⟩ := when_some h
    have hd : Payment.approved (gatewayResult (Map.get w.gateway id)) = (Map.get w.gateway id == .Approve) := by
      generalize Map.get w.gateway id = d; cases d <;> rfl
    exact payment_step hs id OrderSagaExec.Payment.canRespond (OrderSagaExec.Payment.respond · (Map.get w.gateway id == .Approve))
      (fun x => (OrderSaga.Payment.recordAuthorizationResult x (gatewayResult (Map.get w.gateway id))).1) _ rfl
      (fun p hg => by rw [Payment.recordAuthorizationResult_link, Payment.guarded, if_pos' (by simp [hg]), hd])
      (fun p hp => OrderSaga.Payment.recordAuthorizationResult_inv p _ hp) hg
  | payTimeout id =>
    obtain ⟨⟨-, -, hg⟩, rfl⟩ := when_some h
    exact payment_step hs id OrderSagaExec.Payment.canTimeout OrderSagaExec.Payment.timeout
      (fun x => (OrderSaga.Payment.recordTimeout x).1) _ rfl
      (fun p hg => by rw [Payment.recordTimeout_link, Payment.guarded, if_pos' hg])
      OrderSaga.Payment.recordTimeout_inv hg
  | payQuery id =>
    obtain ⟨⟨-, -, hg, -⟩, rfl⟩ := when_some h
    refine payment_step hs id OrderSagaExec.Payment.canQuery (OrderSagaExec.Payment.respond · (Map.get w.gateway id == .Approve))
      (fun x => (OrderSaga.Payment.recordQueryResult x (queryResult (Map.get w.gateway id))).1) _ rfl ?_ (fun p hp => OrderSaga.Payment.recordQueryResult_inv p _ hp) hg
    intro p hg
    rw [Payment.recordQueryResult_link]
    generalize Map.get w.gateway id = d
    cases d <;> simp [queryResult, Payment.guarded, hg] <;> rfl
  | payCapture id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact payment_step hs id OrderSagaExec.Payment.canCapture OrderSagaExec.Payment.capture
      (fun x => (OrderSaga.Payment.capture x).1) _ rfl
      (fun p hg => by rw [Payment.capture_link, Payment.guarded, if_pos' hg])
      OrderSaga.Payment.capture_inv hg
  | payVoid id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    exact payment_step hs id OrderSagaExec.Payment.canVoid OrderSagaExec.Payment.void
      (fun x => (OrderSaga.Payment.void x).1) _ rfl
      (fun p hg => by rw [Payment.void_link, Payment.guarded, if_pos' hg])
      OrderSaga.Payment.void_inv hg
  | invReserve id q =>
    obtain ⟨⟨-, hq, -, -, hg⟩, rfl⟩ := when_some h
    let inv := A.inventories (Map.get SKU_OF id)
    have hi := hs.inventoriesInv (Map.get SKU_OF id)
    have havail : available (inventoryOf SKU_OF w id) = OrderSaga.Inventory.available inv :=
      Available.available_eq _ _ (hs.inventories _) (nodup_of_Inv hi)
    rw [reservationAt_eq hs] at hg
    refine inventory_step hs id _ _ (fun x => (OrderSaga.Inventory.reserve x id q).1) (reserve_onHand _ _ _) ?_
      (fun k hk => Inventory.reserve_frame _ _ _ hk) (OrderSaga.Inventory.reserve_inv _ _ _ hi)
    rw [Inventory.reserve_link, Inventory.guarded, if_pos' (by simp [hg, hq]), havail]
  | invRelease id =>
    obtain ⟨⟨-, -, -, hg⟩, rfl⟩ := when_some h
    have hi := hs.inventoriesInv (Map.get SKU_OF id)
    rw [reservationAt_eq hs] at hg ⊢
    refine inventory_step hs id _ _ (fun x => (OrderSaga.Inventory.release x id).1) (release_onHand _ _) ?_
      (fun k hk => Inventory.release_frame _ _ hk) (OrderSaga.Inventory.release_inv _ _ hi)
    rw [Inventory.release_link, Inventory.guarded, if_pos' hg]
  | idle =>
    obtain ⟨-, rfl⟩ := when_some h
    exact hs

end

/-! ### The initial state -/

/-- No orders, no payments, and the stock on hand of every SKU with no record. -/
def initAggregates (SKUS : Std.ExtTreeSet String compare) (ON_HAND : Std.ExtTreeMap String Int compare) : Aggregates :=
  { orders := fun _ => none, payments := fun _ => none,
    inventories := fun s => { sku := s, onHand := if s ∈ SKUS then Map.get ON_HAND s else 0, reservations := [] } }

theorem get_of_not_mem {ν : Type} [Inhabited ν] {m : Std.ExtTreeMap String ν compare} {k : String} (h : k ∉ m) :
    Map.get m k = default := by
  simp [Map.get, Std.ExtTreeMap.getD_eq_fallback h]

theorem get_mapBy' {ν : Type} [Inhabited ν] (S : Std.ExtTreeSet String compare) (f : String → ν) (k : String) :
    Map.get (Map.mapBy S f) k = if k ∈ S then f k else default := by
  split
  · exact Map.get_mapBy f ‹_›
  · exact get_of_not_mem (by simpa using ‹_›)

/-- The model's initial world reads the initial aggregates, when no SKU starts with negative stock (INV-INV-003;
the model does not assume it). -/
theorem sim_init {SKUS : Std.ExtTreeSet String compare} {ON_HAND : Std.ExtTreeMap String Int compare}
    {ORDERS : Std.ExtTreeSet String compare} (hON : ∀ s ∈ SKUS, 0 ≤ Map.get ON_HAND s) :
    Sim (execInit SKUS ON_HAND ORDERS) (initAggregates SKUS ON_HAND) := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_⟩
  · intro id; simp only [orderAt, execInit, get_mapBy']; split <;> rfl
  · intro id o h; cases h
  · intro id; simp only [paymentAt, execInit, get_mapBy']; split <;> rfl
  · intro id p h; cases h
  · intro s
    simp only [execInit, initAggregates, get_mapBy']
    split
    · refine ⟨by simp [*], fun k => ?_⟩
      simp only [get_mapBy']; split <;> rfl
    · exact ⟨by simp [*]; rfl, fun k => rfl⟩
  · intro s
    rw [OrderSaga.Inventory.Inv_iff]
    simp only [initAggregates]
    split
    · have := hON s ‹_›
      simp [OrderSaga.Inventory.heldQuantity]; omega
    · simp [OrderSaga.Inventory.heldQuantity]

/-! ### The chain: every reachable state of the model reads some aggregates -/

section
variable {MAX_QTY : Int} {SKUS : Std.ExtTreeSet String compare} {SKU_OF : Std.ExtTreeMap String String compare}
  {ON_HAND : Std.ExtTreeMap String Int compare} {ORDERS : Std.ExtTreeSet String compare}
  {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS}

/-- A step of the embedded spec is a step of the aggregates: PR #3's `step_complete` turns it into a step of
`execStep`, and `sim_step` into the aggregate behaviour of that command. -/
theorem model_step_sim (env : Env) {s t : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)} {A : Aggregates}
    (hs : Sim s.world A) (h : Step th s t) : ∃ c, Sim t.world (aggStep env SKU_OF s.world A c) := by
  obtain ⟨c, w', hc, rfl⟩ := step_complete h
  exact ⟨c, sim_step env hs hc⟩

theorem model_init_sim {t : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS)}
    (hON : ∀ s ∈ SKUS, 0 ≤ Map.get ON_HAND s) (h : Initial th t) : Sim t.world (initAggregates SKUS ON_HAND) := by
  rw [init_complete h]; exact sim_init hON

/-- The aggregates that the behaviours `aggStep` names reach from the initial aggregates. -/
inductive AggReachable (env : Env) (SKU_OF : Std.ExtTreeMap String String compare) (SKUS : Std.ExtTreeSet String compare)
    (ON_HAND : Std.ExtTreeMap String Int compare) : Aggregates → Prop where
  | init : AggReachable env SKU_OF SKUS ON_HAND (initAggregates SKUS ON_HAND)
  | step {A : Aggregates} (w : World) (c : Cmd) :
    AggReachable env SKU_OF SKUS ON_HAND A → AggReachable env SKU_OF SKUS ON_HAND (aggStep env SKU_OF w A c)

/-- Every state that Veil's transition system of `order_saga.qnt` reaches reads aggregates that the aggregate
behaviours reach from the initial aggregates, and that keep their invariants. -/
theorem reachable_sim (env : Env) (hON : ∀ s ∈ SKUS, 0 ≤ Map.get ON_HAND s)
    (st : State (FieldAbstractType MAX_QTY SKUS SKU_OF ON_HAND ORDERS))
    (hr : (relationalTransitionSystem MAX_QTY SKUS SKU_OF ON_HAND ORDERS).reachable th st) :
    ∃ A, AggReachable env SKU_OF SKUS ON_HAND A ∧ Sim st.world A :=
  reachable_induction (P := fun _ s => ∃ A, AggReachable env SKU_OF SKUS ON_HAND A ∧ Sim s.world A)
    (fun _ _ _ hi => ⟨_, .init, model_init_sim hON hi⟩)
    (fun _ s _ _ ⟨_, hr, hA⟩ hst => (model_step_sim env hA hst).elim fun _ h => ⟨_, .step s.world _ hr, h⟩) th st hr

end

/-- info: 'OrderSagaChain.Saga.sim_step' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms sim_step
/-- info: 'OrderSagaChain.Saga.sim_init' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms sim_init
/-- info: 'OrderSagaChain.Saga.reachable_sim' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms reachable_sim

end OrderSagaChain.Saga
