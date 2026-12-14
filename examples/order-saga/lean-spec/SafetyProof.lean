module
public import Quint

/-! Step 2 of the chain on the real model: SAF-001..SAF-004 of `../quint/order_saga.qnt`, proved for every
value of the constants (`ORDERS`, `SKUS`, `SKU_OF`, `ON_HAND`, `MAX_QTY`) over the steps that `#gen_steps` states.

`quint verify ../quint/order_saga.qnt --main order_saga --backend veil --proofs SafetyProof.lean
  --invariants SAF_001,SAF_002,SAF_003,SAF_004` checks it.

None of the four is inductive on its own. `Inv` strengthens them with one fact per order (`Loc`) and one fact
per message that was ever sent (`MsgOK`); `order_saga_inductive.qnt` states the same facts in Quint, where TLC
checks them on the model's instances. The proof is laid out in four parts:

1. the invariant, its initial states, and `inv_change`, the frame for a step that changes one order's view;
2. per action, the facts about that order's own view, closed by `grind`;
3. one lemma per writer of the world (`withOrder`, payments, inventory, gateway), and `inv_step`;
4. SAF-001..SAF-004 read off `Inv`. -/

quint_module "../quint/order_saga.qnt" (main := order_saga)
  (invariants := [SAF_001, SAF_002, SAF_003, SAF_004])

#gen_steps

open Quint

/-! ### The per-order view of the world -/

def ordOf (w : World) (id : String) : Order := Map.get w.orders id
def payOf (w : World) (id : String) : Payment := Map.get w.payments id
def resOf (SKU_OF : Std.ExtTreeMap String String compare) (w : World) (id : String) : Reservation :=
  Map.get (Map.get w.inventory (Map.get SKU_OF id)).reservations id

/-- The facts about one order, its reservation and its payment that make SAF-001..SAF-004 inductive.
`order_saga_inductive.qnt` states the same facts in Quint (`ind`), where TLC checks them. -/
structure Loc (o : Order) (r : Reservation) (p : Payment) : Prop where
  unplaced : o.status = .Unplaced → o.reservationStep = .RsNone ∧ o.authorizationStep = .AzNotRequested
  reserving : o.status = .Reserving →
    o.reservationStep = .RsRequested ∧ o.authorizationStep = .AzNotRequested
  authorizing : o.status = .Authorizing → o.reservationStep = .RsHeld ∧
    (o.authorizationStep = .AzRequested ∨ o.authorizationStep = .AzUnknown)
  authorized : o.status = .Authorized → o.reservationStep = .RsHeld ∧
    o.authorizationStep = .AzAuthorized ∧ o.cancelRequested = false
  confirmed : o.status = .Confirmed → o.reservationStep = .RsHeld ∧
    (o.authorizationStep = .AzCaptureRequested ∨ o.authorizationStep = .AzCaptured)
  compensating : o.status = .Compensating →
    (o.reservationStep = .RsHeld ∧ o.authorizationStep = .AzVoidRequested ∧ o.cancelRequested = true) ∨
    (o.reservationStep = .RsReleaseRequested ∧ o.authorizationStep = .AzNotRequested ∧
      o.cancelRequested = true) ∨
    (o.reservationStep = .RsReleaseRequested ∧ o.authorizationStep = .AzVoided ∧ o.cancelRequested = true) ∨
    (o.reservationStep = .RsReleaseRequested ∧ o.authorizationStep = .AzDeclined)
  cancelled : o.status = .Cancelled →
    (o.reservationStep = .RsRejected ∧ o.authorizationStep = .AzNotRequested) ∨
    (o.reservationStep = .RsReleased ∧ (o.authorizationStep = .AzNotRequested ∨
      o.authorizationStep = .AzDeclined ∨ o.authorizationStep = .AzVoided))
  failed : o.status = .Failed →
    (o.reservationStep = .RsRejected ∧ o.authorizationStep = .AzNotRequested) ∨
    (o.reservationStep = .RsReleased ∧ o.authorizationStep = .AzDeclined)
  rsNone : o.reservationStep = .RsNone → r.status = .NoRecord
  rsRequested : o.reservationStep = .RsRequested → r.status ≠ .Released
  rsHeld : o.reservationStep = .RsHeld → r.status = .Held
  rsRejected : o.reservationStep = .RsRejected → r.status = .Rejected
  rsReleaseRequested : o.reservationStep = .RsReleaseRequested → r.status = .Held ∨ r.status = .Released
  rsReleased : o.reservationStep = .RsReleased → r.status = .Released
  qty : r.status ≠ .NoRecord → r.quantity = o.quantity
  azNot : o.authorizationStep = .AzNotRequested → p.status = .NoPayment
  azPending : o.authorizationStep = .AzRequested ∨ o.authorizationStep = .AzUnknown →
    p.status ≠ .PayVoided ∧ p.status ≠ .PayCaptured
  azAuthorized : o.authorizationStep = .AzAuthorized → p.status = .PayAuthorized
  azVoidRequested : o.authorizationStep = .AzVoidRequested →
    p.status = .PayAuthorized ∨ p.status = .PayVoided
  azVoided : o.authorizationStep = .AzVoided → p.status = .PayVoided
  azDeclined : o.authorizationStep = .AzDeclined → p.status = .PayDeclined
  azCaptureRequested : o.authorizationStep = .AzCaptureRequested →
    p.status = .PayAuthorized ∨ p.status = .PayCaptured
  azCaptured : o.authorizationStep = .AzCaptured → p.status = .PayCaptured
  captureCount : p.captureCount = if p.status = .PayCaptured then 1 else 0
  captured : p.status = .PayCaptured → o.status = .Confirmed

/-- What a message that was sent still says about the order it is about: the network never forgets. -/
def MsgOK (m : Msg) (o : Order) (r : Reservation) (p : Payment) : Prop :=
  o.status ≠ .Unplaced ∧
  match m.kind with
  | .MReserve => m.quantity = o.quantity
  | .MReserveResult => (m.outcome = .OutHeld → r.status = .Held ∨ r.status = .Released) ∧
      (m.outcome = .OutRejected → r.status = .Rejected)
  | .MAuthorize => o.authorizationStep ≠ .AzNotRequested
  | .MAuthResult =>
      (m.outcome = .OutAuthorized → p.status = .PayAuthorized ∨ p.status = .PayVoided ∨ p.status = .PayCaptured) ∧
      (m.outcome = .OutDeclined → p.status = .PayDeclined)
  | .MConfirm => True
  | .MCapture => o.status = .Confirmed
  | .MCaptured => p.status = .PayCaptured
  | .MVoid => o.authorizationStep = .AzVoidRequested ∨ o.authorizationStep = .AzVoided
  | .MVoided => p.status = .PayVoided
  | .MRelease => o.reservationStep = .RsReleaseRequested ∨ o.reservationStep = .RsReleased
  | .MReleased => r.status = .Released

/-- The inductive invariant: every order is in a consistent local state, and every message is true of its order. -/
structure Inv (SKU_OF : Std.ExtTreeMap String String compare) (w : World) : Prop where
  loc : ∀ id, Loc (ordOf w id) (resOf SKU_OF w id) (payOf w id)
  msgs : ∀ m ∈ w.network, MsgOK m (ordOf w m.order) (resOf SKU_OF w m.order) (payOf w m.order)

/-! ### Initial states -/

theorem get_mapBy_eq {ν : Type} [Inhabited ν] (s : Quint.Set String) (f : String → ν) (k : String) :
    Map.get (Map.mapBy s f) k = if k ∈ s then f k else default := by
  split
  · exact Map.get_mapBy f ‹_›
  · unfold Map.get
    apply Std.ExtTreeMap.getD_eq_fallback
    simpa [Map.mem_mapBy] using ‹_›

theorem get_default {ν : Type} [Inhabited ν] (k : String) :
    Map.get (default : Std.ExtTreeMap String ν compare) k = default := by
  unfold Map.get
  apply Std.ExtTreeMap.getD_eq_fallback
  exact Std.ExtTreeMap.not_mem_empty

theorem loc_default : Loc (default : Order) (default : Reservation) (default : Payment) := by
  constructor <;> decide

theorem init_order_eq : INIT_ORDER = default := rfl

theorem inv_init {MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {s}
    (h : Initial th s) : Inv SKU_OF s.world := by
  cases h
  constructor
  · intro id
    generalize hw : World.mk _ _ _ _ _ = w
    have ho : ordOf w id = default := by
      subst hw; simp only [ordOf, get_mapBy_eq, init_order_eq]; split <;> rfl
    have hp : payOf w id = default := by
      subst hw; simp only [payOf, get_mapBy_eq]; split <;> rfl
    have hr : resOf SKU_OF w id = default := by
      subst hw; simp only [resOf, get_mapBy_eq]
      split
      · simp only [get_mapBy_eq]; split <;> rfl
      · exact get_default id
    rw [ho, hp, hr]; exact loc_default
  · intro m hm
    simp at hm

/-! ### A step that changes one order's view -/

theorem inv_change {SKU_OF : Std.ExtTreeMap String String compare} {w : World} (h : Inv SKU_OF w)
    (x : String) (w' : World)
    (hord : ∀ id, id ≠ x → ordOf w' id = ordOf w id)
    (hres : ∀ id, id ≠ x → resOf SKU_OF w' id = resOf SKU_OF w id)
    (hpay : ∀ id, id ≠ x → payOf w' id = payOf w id)
    (hloc : Loc (ordOf w' x) (resOf SKU_OF w' x) (payOf w' x))
    (hold : ∀ m ∈ w.network, m.order = x → MsgOK m (ordOf w x) (resOf SKU_OF w x) (payOf w x) →
      MsgOK m (ordOf w' x) (resOf SKU_OF w' x) (payOf w' x))
    (hnet : ∀ m ∈ w'.network, m ∈ w.network ∨
      (m.order = x ∧ MsgOK m (ordOf w' x) (resOf SKU_OF w' x) (payOf w' x))) :
    Inv SKU_OF w' := by
  constructor
  · intro id
    by_cases hid : id = x
    · subst hid; exact hloc
    · rw [hord id hid, hres id hid, hpay id hid]; exact h.loc id
  · intro m hm
    rcases hnet m hm with hm | ⟨hx, hok⟩
    · by_cases hid : m.order = x
      · rw [hid]; exact hold m hm hid (hid ▸ h.msgs m hm)
      · rw [hord _ hid, hres _ hid, hpay _ hid]; exact h.msgs m hm
    · rw [hx]; exact hok

/-! ### Exhaustiveness of the enumerations, which `grind` does not split on by itself -/

theorem status_cases (s : OrderStatus) : s = .Unplaced ∨ s = .Reserving ∨ s = .Authorizing ∨ s = .Authorized ∨
    s = .Confirmed ∨ s = .Compensating ∨ s = .Cancelled ∨ s = .Failed := by cases s <;> simp

theorem rs_cases (s : ReservationStep) : s = .RsNone ∨ s = .RsRequested ∨ s = .RsHeld ∨ s = .RsRejected ∨
    s = .RsReleaseRequested ∨ s = .RsReleased := by cases s <;> simp

theorem az_cases (s : AuthorizationStep) : s = .AzNotRequested ∨ s = .AzRequested ∨ s = .AzUnknown ∨
    s = .AzAuthorized ∨ s = .AzDeclined ∨ s = .AzVoidRequested ∨ s = .AzVoided ∨ s = .AzCaptureRequested ∨
    s = .AzCaptured := by cases s <;> simp

theorem res_cases (s : ReservationStatus) : s = .NoRecord ∨ s = .Held ∨ s = .Rejected ∨ s = .Released := by
  cases s <;> simp

theorem pay_cases (s : PaymentStatus) : s = .NoPayment ∨ s = .AuthPending ∨ s = .AuthUnknown ∨
    s = .PayAuthorized ∨ s = .PayDeclined ∨ s = .PayVoided ∨ s = .PayCaptured := by cases s <;> simp

set_option hygiene false in
macro "enum_facts" : tactic => `(tactic| (
  have := status_cases o.status; have := rs_cases o.reservationStep; have := az_cases o.authorizationStep
  have := res_cases r.status; have := pay_cases p.status))

/-! ### The saga's commands -/

theorem commandsFor_order {x : String} {o : Order} {m : Msg} (hm : m ∈ commandsFor x o) : m.order = x := by
  unfold commandsFor at hm
  repeat' split at hm
  all_goals simp_all [msg]

theorem commandsFor_ok {x : String} {o r p} (l : Loc o r p) {m : Msg} (hm : m ∈ commandsFor x o) :
    MsgOK m o r p := by
  cases l
  enum_facts
  unfold commandsFor at hm
  repeat' split at hm
  all_goals simp_all [msg, MsgOK]

/-! ### Each action on the view of its own order

`loc_by f` proves that the action keeps `Loc`, `msg_by f` that a message that was true of the order stays true. -/

set_option hygiene false in
macro "loc_by " f:ident : tactic =>
  `(tactic| (cases l; enum_facts; constructor <;> (try simp only [$f:ident]) <;> grind))

set_option hygiene false in
macro "msg_by " f:ident : tactic =>
  `(tactic| (cases l; enum_facts; rcases m with ⟨k, _, _, _⟩; cases k <;> simp only [MsgOK] at hm ⊢ <;>
    (try simp only [$f:ident]) <;> grind))

section order
variable {o : Order} {r : Reservation} {p : Payment} {m : Msg}

theorem place_loc {q : Int} (l : Loc o r p) (hg : canPlace o = true) : Loc (place o q) r p := by
  simp only [canPlace, decide_eq_true_eq] at hg; loc_by place

theorem place_msg {q : Int} (hg : canPlace o = true) (hm : MsgOK m o r p) : MsgOK m (place o q) r p := by
  simp only [canPlace, decide_eq_true_eq] at hg; exact absurd hg hm.1

theorem cancel_loc (l : Loc o r p) (hg : canRequestCancel o = true) : Loc (requestCancel o) r p := by
  simp only [canRequestCancel] at hg; loc_by requestCancel

theorem cancel_msg (l : Loc o r p) (hg : canRequestCancel o = true) (hm : MsgOK m o r p) :
    MsgOK m (requestCancel o) r p := by
  simp only [canRequestCancel] at hg; msg_by requestCancel

theorem resv_loc {x : String} {out : Outcome} (l : Loc o r p) (hg : canRecordReservationResult o = true)
    (hout : out ∈ RESERVATION_OUTCOMES) (hm : MsgOK (msg .MReserveResult x out 0) o r p) :
    Loc (recordReservationResult o (decide (out = .OutHeld))) r p := by
  simp only [canRecordReservationResult, decide_eq_true_eq] at hg
  simp [RESERVATION_OUTCOMES] at hout
  simp only [MsgOK, msg] at hm
  loc_by recordReservationResult

theorem resv_msg {out : Outcome} (l : Loc o r p) (hg : canRecordReservationResult o = true) (hm : MsgOK m o r p) :
    MsgOK m (recordReservationResult o (decide (out = .OutHeld))) r p := by
  simp only [canRecordReservationResult, decide_eq_true_eq] at hg; msg_by recordReservationResult

theorem auth_loc {x : String} {out : Outcome} (l : Loc o r p) (hg : canRecordAuthorizationResult o out = true)
    (hout : out ∈ AUTHORIZATION_OUTCOMES) (hm : MsgOK (msg .MAuthResult x out 0) o r p) :
    Loc (recordAuthorizationResult o out) r p := by
  simp only [canRecordAuthorizationResult] at hg
  simp only [MsgOK, msg] at hm
  simp [AUTHORIZATION_OUTCOMES] at hout
  loc_by recordAuthorizationResult

theorem auth_msg {out : Outcome} (l : Loc o r p) (hg : canRecordAuthorizationResult o out = true)
    (hm : MsgOK m o r p) : MsgOK m (recordAuthorizationResult o out) r p := by
  simp only [canRecordAuthorizationResult] at hg
  msg_by recordAuthorizationResult

theorem confirm_loc (l : Loc o r p) (hg : canConfirm o = true) : Loc (confirm o) r p := by
  simp only [canConfirm, decide_eq_true_eq] at hg; loc_by confirm

theorem confirm_msg (l : Loc o r p) (hg : canConfirm o = true) (hm : MsgOK m o r p) : MsgOK m (confirm o) r p := by
  simp only [canConfirm, decide_eq_true_eq] at hg; msg_by confirm

theorem captured_loc {x} (l : Loc o r p) (hm : MsgOK (msg .MCaptured x .NoOutcome 0) o r p) :
    Loc (recordCaptured o) r p := by
  simp only [MsgOK, msg] at hm
  loc_by recordCaptured

theorem captured_msg (l : Loc o r p) (hg : canRecordCaptured o = true) (hm : MsgOK m o r p) :
    MsgOK m (recordCaptured o) r p := by
  simp only [canRecordCaptured, decide_eq_true_eq] at hg; msg_by recordCaptured

theorem voided_loc {x} (l : Loc o r p) (hg : canRecordVoided o = true)
    (hm : MsgOK (msg .MVoided x .NoOutcome 0) o r p) : Loc (recordVoided o) r p := by
  simp only [canRecordVoided, decide_eq_true_eq] at hg
  simp only [MsgOK, msg] at hm
  loc_by recordVoided

theorem voided_msg (l : Loc o r p) (hg : canRecordVoided o = true) (hm : MsgOK m o r p) :
    MsgOK m (recordVoided o) r p := by
  simp only [canRecordVoided, decide_eq_true_eq] at hg; msg_by recordVoided

theorem released_loc {x} (l : Loc o r p) (hg : canRecordReleased o = true)
    (hm : MsgOK (msg .MReleased x .NoOutcome 0) o r p) : Loc (recordReleased o) r p := by
  simp only [canRecordReleased, decide_eq_true_eq] at hg
  simp only [MsgOK, msg] at hm
  loc_by recordReleased

theorem released_msg (l : Loc o r p) (hg : canRecordReleased o = true) (hm : MsgOK m o r p) :
    MsgOK m (recordReleased o) r p := by
  simp only [canRecordReleased, decide_eq_true_eq] at hg; msg_by recordReleased

end order

section payment
variable {o : Order} {r : Reservation} {p : Payment} {m : Msg}

/-- A payment step that only changes the status from `a` to `b` keeps every message true, when nothing
that a message says depends on the payment being `a`. -/
theorem payAuth_loc (l : Loc o r p) (hp : p.status = .NoPayment) (ha : o.authorizationStep ≠ .AzNotRequested) :
    Loc o r { captureCount := p.captureCount, status := .AuthPending } := by loc_by id

theorem payAuth_msg (l : Loc o r p) (hp : p.status = .NoPayment) (hm : MsgOK m o r p) :
    MsgOK m o r { captureCount := p.captureCount, status := .AuthPending } := by msg_by id

theorem payRespond_loc {d : GatewayDecision} (l : Loc o r p) (hp : p.status = .AuthPending) :
    Loc o r { captureCount := p.captureCount, status := resultOf d } := by
  simp only [resultOf]; split <;> loc_by id

theorem payRespond_msg {d : GatewayDecision} (l : Loc o r p) (hp : p.status = .AuthPending) (hm : MsgOK m o r p) :
    MsgOK m o r { captureCount := p.captureCount, status := resultOf d } := by
  simp only [resultOf]; split <;> msg_by id

theorem payRespond_new {x : String} {d : GatewayDecision} (l : Loc o r p)
    (hp : p.status = .AuthPending ∨ p.status = .AuthUnknown) :
    MsgOK (msg .MAuthResult x (outcomeOf d) 0) o r { captureCount := p.captureCount, status := resultOf d } := by
  cases l; enum_facts
  simp only [resultOf, outcomeOf, MsgOK, msg]; split <;> simp <;> grind

theorem payTimeout_loc (l : Loc o r p) (hp : p.status = .AuthPending) :
    Loc o r { captureCount := p.captureCount, status := .AuthUnknown } := by loc_by id

theorem payTimeout_msg (l : Loc o r p) (hp : p.status = .AuthPending) (hm : MsgOK m o r p) :
    MsgOK m o r { captureCount := p.captureCount, status := .AuthUnknown } := by msg_by id

theorem payTimeout_new {x : String} (l : Loc o r p) (hp : p.status = .AuthPending) :
    MsgOK (msg .MAuthResult x .OutUnknown 0) o r { captureCount := p.captureCount, status := .AuthUnknown } := by
  cases l; enum_facts; simp only [MsgOK, msg]; grind

theorem payQuery_loc {d : GatewayDecision} (l : Loc o r p) (hp : p.status = .AuthUnknown) :
    Loc o r { captureCount := p.captureCount, status := resultOf d } := by
  simp only [resultOf]; split <;> loc_by id

theorem payQuery_msg {d : GatewayDecision} (l : Loc o r p) (hp : p.status = .AuthUnknown) (hm : MsgOK m o r p) :
    MsgOK m o r { captureCount := p.captureCount, status := resultOf d } := by
  simp only [resultOf]; split <;> msg_by id

theorem payCapture_loc (l : Loc o r p) (hp : p.status = .PayAuthorized) (hc : o.status = .Confirmed) :
    Loc o r (capture p) := by loc_by capture

theorem payCapture_msg (l : Loc o r p) (hp : p.status = .PayAuthorized) (hm : MsgOK m o r p) :
    MsgOK m o r (capture p) := by msg_by capture

theorem payCapture_new {x : String} (l : Loc o r p) (hc : o.status = .Confirmed) :
    MsgOK (msg .MCaptured x .NoOutcome 0) o r (capture p) := by
  cases l; enum_facts; simp only [MsgOK, msg, capture]; grind

theorem payVoid_loc (l : Loc o r p) (hp : p.status = .PayAuthorized)
    (ha : o.authorizationStep = .AzVoidRequested ∨ o.authorizationStep = .AzVoided) :
    Loc o r { captureCount := p.captureCount, status := .PayVoided } := by loc_by id

theorem payVoid_msg (l : Loc o r p) (hp : p.status = .PayAuthorized) (hm : MsgOK m o r p) :
    MsgOK m o r { captureCount := p.captureCount, status := .PayVoided } := by msg_by id

theorem payVoid_new {x : String} (l : Loc o r p) (hp : p.status = .PayAuthorized) :
    MsgOK (msg .MVoided x .NoOutcome 0) o r { captureCount := p.captureCount, status := .PayVoided } := by
  cases l; enum_facts; simp only [MsgOK, msg]; grind

end payment

section inventory
variable {o : Order} {r : Reservation} {p : Payment} {m : Msg}

theorem invReserve_loc {q : Int} {st : ReservationStatus} (l : Loc o r p) (hr : r.status = .NoRecord)
    (hq : q = o.quantity) (hs : o.status ≠ .Unplaced) (hst : st = .Held ∨ st = .Rejected) :
    Loc o { quantity := q, status := st } p := by loc_by id

theorem invReserve_msg {q : Int} {st : ReservationStatus} (l : Loc o r p) (hr : r.status = .NoRecord)
    (hm : MsgOK m o r p) : MsgOK m o { quantity := q, status := st } p := by msg_by id

theorem invReserve_new {x : String} {q : Int} {st : ReservationStatus} (hs : o.status ≠ .Unplaced)
    (hst : st = .Held ∨ st = .Rejected) :
    MsgOK (msg .MReserveResult x (if decide (st = .Held) = true then .OutHeld else .OutRejected) 0) o { quantity := q, status := st } p := by
  simp only [MsgOK, msg]; split <;> simp_all

theorem invRelease_loc (l : Loc o r p) (hr : r.status = .Held)
    (hrs : o.reservationStep = .RsReleaseRequested ∨ o.reservationStep = .RsReleased) :
    Loc o { r with status := .Released } p := by loc_by id

theorem invRelease_msg (l : Loc o r p) (hr : r.status = .Held) (hm : MsgOK m o r p) :
    MsgOK m o { r with status := .Released } p := by msg_by id

theorem invRelease_new {x : String} (l : Loc o r p) (hr : r.status = .Held) :
    MsgOK (msg .MReleased x .NoOutcome 0) o { r with status := .Released } p := by
  cases l; enum_facts; simp only [MsgOK, msg]; grind

end inventory


/-! ### One lemma per writer: a step that writes one aggregate of order `x` keeps `Inv`

Each lemma does the frame once (the views of the other orders do not change, and the messages it sends are
about `x`), and leaves the facts about `x`'s own view, which the lemmas of `SagaLocal.lean` prove. -/

theorem inv_withOrder {SKU_OF} {w : World} (h : Inv SKU_OF w) (x : String) (o' : Order)
    (hloc : Loc o' (resOf SKU_OF w x) (payOf w x))
    (hold : ∀ m, MsgOK m (ordOf w x) (resOf SKU_OF w x) (payOf w x) → MsgOK m o' (resOf SKU_OF w x) (payOf w x)) :
    Inv SKU_OF (withOrder w x o') := by
  have ho : ordOf (withOrder w x o') x = o' := by simp [ordOf, withOrder]
  have hr : ∀ id, resOf SKU_OF (withOrder w x o') id = resOf SKU_OF w id := fun _ => rfl
  have hp : ∀ id, payOf (withOrder w x o') id = payOf w id := fun _ => rfl
  apply inv_change h x _ (fun id hid => by simp [ordOf, withOrder, Ne.symm hid]) (fun id _ => hr id)
    (fun id _ => hp id)
  · rw [ho, hr, hp]; exact hloc
  · intro m _ _ hm; rw [ho, hr, hp]; exact hold m hm
  · intro m hm
    simp only [withOrder, Set.mem_union] at hm
    rcases hm with hm | hm
    · exact .inl hm
    · refine .inr ⟨commandsFor_order hm, ?_⟩
      rw [ho, hr, hp]; exact commandsFor_ok hloc hm

theorem inv_payment {SKU_OF} {w : World} (h : Inv SKU_OF w) (x : String) (w' : World) (p' : Payment)
    (out : Quint.Set Msg) (hord : w'.orders = w.orders) (hinv : w'.inventory = w.inventory)
    (hpay : ∀ id, id ≠ x → Map.get w'.payments id = Map.get w.payments id) (hpx : Map.get w'.payments x = p')
    (hnet : w'.network = Set.union w.network out)
    (hloc : Loc (ordOf w x) (resOf SKU_OF w x) p')
    (hold : ∀ m, MsgOK m (ordOf w x) (resOf SKU_OF w x) (payOf w x) → MsgOK m (ordOf w x) (resOf SKU_OF w x) p')
    (hout : ∀ m ∈ out, m.order = x ∧ MsgOK m (ordOf w x) (resOf SKU_OF w x) p') :
    Inv SKU_OF w' := by
  have ho : ∀ id, ordOf w' id = ordOf w id := fun id => by simp [ordOf, hord]
  have hr : ∀ id, resOf SKU_OF w' id = resOf SKU_OF w id := fun id => by simp [resOf, hinv]
  have hp : payOf w' x = p' := hpx
  apply inv_change h x w' (fun id _ => ho id) (fun id _ => hr id) (fun id hid => hpay id hid)
  · rw [ho, hr, hp]; exact hloc
  · intro m _ _ hm; rw [ho, hr, hp]; exact hold m hm
  · intro m hm
    rw [hnet, Set.mem_union] at hm
    rcases hm with hm | hm
    · exact .inl hm
    · obtain ⟨hx, hok⟩ := hout m hm
      exact .inr ⟨hx, by rw [ho, hr, hp]; exact hok⟩

theorem inv_inventory {SKU_OF} {w : World} (h : Inv SKU_OF w) (x : String) (w' : World) (inv' : Inventory)
    (out : Quint.Set Msg) (hord : w'.orders = w.orders) (hpay : w'.payments = w.payments)
    (hinv : w'.inventory = Map.put w.inventory (Map.get SKU_OF x) inv')
    (hnet : w'.network = Set.union w.network out)
    (hother : ∀ id, id ≠ x →
      Map.get inv'.reservations id = Map.get (Map.get w.inventory (Map.get SKU_OF x)).reservations id)
    (hloc : Loc (ordOf w x) (Map.get inv'.reservations x) (payOf w x))
    (hold : ∀ m, MsgOK m (ordOf w x) (resOf SKU_OF w x) (payOf w x) →
      MsgOK m (ordOf w x) (Map.get inv'.reservations x) (payOf w x))
    (hout : ∀ m ∈ out, m.order = x ∧ MsgOK m (ordOf w x) (Map.get inv'.reservations x) (payOf w x)) :
    Inv SKU_OF w' := by
  have ho : ∀ id, ordOf w' id = ordOf w id := fun id => by simp [ordOf, hord]
  have hp : ∀ id, payOf w' id = payOf w id := fun id => by simp [payOf, hpay]
  have hrx : resOf SKU_OF w' x = Map.get inv'.reservations x := by simp [resOf, hinv]
  apply inv_change h x w' (fun id _ => ho id) _ (fun id _ => hp id)
  · rw [ho, hp, hrx]; exact hloc
  · intro m _ _ hm; rw [ho, hp, hrx]; exact hold m hm
  · intro m hm
    rw [hnet, Set.mem_union] at hm
    rcases hm with hm | hm
    · exact .inl hm
    · obtain ⟨hx, hok⟩ := hout m hm
      exact .inr ⟨hx, by rw [ho, hp, hrx]; exact hok⟩
  · intro id hid
    simp only [resOf, hinv, Map.get_put]
    split
    · rename_i hs; rw [hother id hid, hs]
    · rfl

theorem inv_gateway {SKU_OF} {w : World} (h : Inv SKU_OF w) (x : String) (d : GatewayDecision) :
    Inv SKU_OF (doGatewayDecide w x d) :=
  ⟨fun id => h.loc id, fun m hm => h.msgs m hm⟩

/-! ### Every step keeps `Inv` -/

theorem msg_of_sent {SKU_OF} {w : World} (h : Inv SKU_OF w) {k : MsgKind} {x : String} {out : Outcome} {q : Int}
    (hs : msg k x out q ∈ w.network) :
    MsgOK (msg k x out q) (ordOf w x) (resOf SKU_OF w x) (payOf w x) :=
  h.msgs _ hs

theorem inv_step {MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS} {s s'}
    (h : Inv SKU_OF s.world) (hs : Step th s s') : Inv SKU_OF s'.world := by
  cases hs with
  | placeOrder x _ q _ hg =>
    simp only [canDoPlace, Bool.and_eq_true] at hg
    exact inv_withOrder h x _ (place_loc (h.loc x) hg.1) (fun m hm => place_msg hg.1 hm)
  | cancelOrder x _ _ _ hg =>
    exact inv_withOrder h x _ (cancel_loc (h.loc x) hg) (fun m hm => cancel_msg (h.loc x) hg hm)
  | systemStepFor_orderOnReservation x _ _ _ out _ _ _ _ _ hg =>
    simp only [canOrderOnReservation, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    obtain ⟨⟨hout, hsent⟩, hc⟩ := hg
    exact inv_withOrder h x _ (resv_loc (h.loc x) hc hout (msg_of_sent h hsent))
      (fun m hm => resv_msg (h.loc x) hc hm)
  | systemStepFor_orderOnAuthorization x _ _ _ _ _ out _ _ _ hg =>
    simp only [canOrderOnAuthorization, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    obtain ⟨⟨hout, hsent⟩, hc⟩ := hg
    exact inv_withOrder h x _ (auth_loc (h.loc x) hc hout (msg_of_sent h hsent))
      (fun m hm => auth_msg (h.loc x) hc hm)
  | systemStepFor_orderConfirm x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canOrderConfirm, Bool.and_eq_true] at hg
    exact inv_withOrder h x _ (confirm_loc (h.loc x) hg.2) (fun m hm => confirm_msg (h.loc x) hg.2 hm)
  | systemStepFor_orderOnCaptured x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canOrderOnCaptured, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    exact inv_withOrder h x _ (captured_loc (h.loc x) (msg_of_sent h hg.1))
      (fun m hm => captured_msg (h.loc x) hg.2 hm)
  | systemStepFor_orderOnVoided x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canOrderOnVoided, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    exact inv_withOrder h x _ (voided_loc (h.loc x) hg.2 (msg_of_sent h hg.1))
      (fun m hm => voided_msg (h.loc x) hg.2 hm)
  | systemStepFor_orderOnReleased x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canOrderOnReleased, Bool.and_eq_true, Set.mem_eq_true, sent] at hg
    exact inv_withOrder h x _ (released_loc (h.loc x) hg.2 (msg_of_sent h hg.1))
      (fun m hm => released_msg (h.loc x) hg.2 hm)
  | systemStepFor_gatewayDecide x _ _ _ _ _ _ _ d _ _ _ =>
    exact inv_gateway h x d
  | systemStepFor_payAuthorize x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayAuthorize, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    have hm := (msg_of_sent h hg.1).2
    refine inv_payment h x _ ⟨(payOf s.world x).captureCount, .AuthPending⟩ _ rfl rfl
      (fun id hid => by simp [doPayAuthorize, withPayment, Ne.symm hid])
      (by simp [doPayAuthorize, withPayment, payOf]) rfl (payAuth_loc (h.loc x) hg.2 hm) (fun m hm => payAuth_msg (h.loc x) hg.2 hm) ?_
    simp
  | systemStepFor_payRespond x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayRespond, Bool.and_eq_true, decide_eq_true_eq] at hg
    refine inv_payment h x _ ⟨(payOf s.world x).captureCount, resultOf (Map.get s.world.gateway x)⟩ _ rfl rfl
      (fun id hid => by simp [doPayRespond, withPayment, Ne.symm hid])
      (by simp [doPayRespond, withPayment, payOf]) rfl (payRespond_loc (h.loc x) hg.1) (fun m hm => payRespond_msg (h.loc x) hg.1 hm) ?_
    intro m hm
    simp only [Set.mem_ofList, List.mem_singleton] at hm
    subst hm
    exact ⟨rfl, payRespond_new (h.loc x) (.inl hg.1)⟩
  | systemStepFor_payTimeout x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayTimeout, decide_eq_true_eq] at hg
    refine inv_payment h x _ ⟨(payOf s.world x).captureCount, .AuthUnknown⟩ _ rfl rfl
      (fun id hid => by simp [doPayTimeout, withPayment, Ne.symm hid])
      (by simp [doPayTimeout, withPayment, payOf]) rfl (payTimeout_loc (h.loc x) hg) (fun m hm => payTimeout_msg (h.loc x) hg hm) ?_
    intro m hm
    simp only [Set.mem_ofList, List.mem_singleton] at hm
    subst hm
    exact ⟨rfl, payTimeout_new (h.loc x) hg⟩
  | systemStepFor_payQuery x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayQuery, Bool.and_eq_true, decide_eq_true_eq] at hg
    refine inv_payment h x _ ⟨(payOf s.world x).captureCount, resultOf (Map.get s.world.gateway x)⟩ _ rfl rfl
      (fun id hid => by simp [doPayQuery, doPayRespond, withPayment, Ne.symm hid])
      (by simp [doPayQuery, doPayRespond, withPayment, payOf]) rfl
      (payQuery_loc (h.loc x) hg.1) (fun m hm => payQuery_msg (h.loc x) hg.1 hm) ?_
    intro m hm
    simp only [Set.mem_ofList, List.mem_singleton] at hm
    subst hm
    exact ⟨rfl, payRespond_new (h.loc x) (.inr hg.1)⟩
  | systemStepFor_payCapture x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayCapture, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    have hc := (msg_of_sent h hg.1).2
    refine inv_payment h x _ (capture (payOf s.world x)) _ rfl rfl
      (fun id hid => by simp [doPayCapture, withPayment, Ne.symm hid])
      (by simp [doPayCapture, withPayment, payOf]) rfl (payCapture_loc (h.loc x) hg.2 hc)
      (fun m hm => payCapture_msg (h.loc x) hg.2 hm) ?_
    intro m hm
    simp only [Set.mem_ofList, List.mem_singleton] at hm
    subst hm
    exact ⟨rfl, payCapture_new (h.loc x) hc⟩
  | systemStepFor_payVoid x _ _ _ _ _ _ _ _ _ hg =>
    simp only [canPayVoid, Bool.and_eq_true, Set.mem_eq_true, sent, decide_eq_true_eq] at hg
    have ha := (msg_of_sent h hg.1).2
    refine inv_payment h x _ ⟨(payOf s.world x).captureCount, .PayVoided⟩ _ rfl rfl
      (fun id hid => by simp [doPayVoid, withPayment, Ne.symm hid])
      (by simp [doPayVoid, withPayment, payOf]) rfl (payVoid_loc (h.loc x) hg.2 ha)
      (fun m hm => payVoid_msg (h.loc x) hg.2 hm) ?_
    intro m hm
    simp only [Set.mem_ofList, List.mem_singleton] at hm
    subst hm
    exact ⟨rfl, payVoid_new (h.loc x) hg.2⟩
  | systemStepFor_invReserve x _ q _ _ _ _ _ _ _ hg =>
    dsimp only [canInvReserve, invOf, readFrom] at hg
    simp only [Bool.and_eq_true, Set.mem_eq_true, sent, canReserve, decide_eq_true_eq] at hg
    obtain ⟨hsent, hr⟩ := hg
    have ⟨hs, hq⟩ := msg_of_sent h hsent
    dsimp only [doInvReserve, withInventory, invOf, readFrom]
    have hst : (if decide (available (Map.get s.world.inventory (Map.get SKU_OF x)) ≥ q) = true then
        ReservationStatus.Held else .Rejected) = .Held ∨
        (if decide (available (Map.get s.world.inventory (Map.get SKU_OF x)) ≥ q) = true then
        ReservationStatus.Held else .Rejected) = .Rejected := by split <;> simp
    refine inv_inventory h x _ (reserve (Map.get s.world.inventory (Map.get SKU_OF x)) x q) _ rfl rfl rfl rfl
      (fun id hid => by simp [reserve, Ne.symm hid]) ?_ ?_ ?_
    · simp only [reserve, Map.get_put_self]
      exact invReserve_loc (h.loc x) hr hq hs hst
    · intro m hm
      simp only [reserve, Map.get_put_self]
      exact invReserve_msg (h.loc x) hr hm
    · intro m hm
      simp only [Set.mem_ofList, List.mem_singleton] at hm
      subst hm
      refine ⟨rfl, ?_⟩
      simp only [reserve, Map.get_put_self]
      exact invReserve_new hs hst
  | systemStepFor_invRelease x _ _ _ _ _ _ _ _ _ hg =>
    dsimp only [canInvRelease, invOf, readFrom] at hg
    simp only [Bool.and_eq_true, Set.mem_eq_true, sent, canRelease, decide_eq_true_eq] at hg
    obtain ⟨hsent, hr⟩ := hg
    have hrs := (msg_of_sent h hsent).2
    dsimp only [doInvRelease, withInventory, invOf, readFrom]
    refine inv_inventory h x _ (release (Map.get s.world.inventory (Map.get SKU_OF x)) x) _ rfl rfl rfl rfl
      (fun id hid => by simp [release, Ne.symm hid]) ?_ ?_ ?_
    · simp only [release, Map.get_setBy_self]
      exact invRelease_loc (h.loc x) hr hrs
    · intro m hm
      simp only [release, Map.get_setBy_self]
      exact invRelease_msg (h.loc x) hr hm
    · intro m hm
      simp only [Set.mem_ofList, List.mem_singleton] at hm
      subst hm
      refine ⟨rfl, ?_⟩
      simp only [release, Map.get_setBy_self]
      exact invRelease_new (h.loc x) hr
  | idle _ => exact h


/-! ### From the invariant to SAF-001..SAF-004 -/

theorem saf1_of_inv {SKU_OF} {w : World} (h : Inv SKU_OF w) (id : String) :
    ((Map.get w.payments id).captureCount ≥ 1 → (Map.get w.orders id).status = .Confirmed) ∧
      (Map.get w.payments id).captureCount ≤ 1 := by
  have l := h.loc id
  simp only [ordOf, payOf] at l
  have hc := l.captureCount
  have hcap := l.captured
  constructor
  · intro h1; apply hcap; split at hc <;> simp_all
  · split at hc <;> omega


theorem inv_reachable {MAX_QTY SKUS SKU_OF ON_HAND ORDERS} (th : Theory MAX_QTY SKUS SKU_OF ON_HAND ORDERS) (st)
    (hr : (relationalTransitionSystem MAX_QTY SKUS SKU_OF ON_HAND ORDERS).reachable th st) : Inv SKU_OF st.world :=
  reachable_induction (P := fun _ s => Inv SKU_OF s.world) (fun _ _ _ hi => inv_init hi)
    (fun _ _ _ _ hP hst => inv_step hP hst) th st hr

theorem saf2_of_inv {SKU_OF} {w : World} (h : Inv SKU_OF w) (id : String) :
    (ordOf w id).status = .Confirmed →
      ((resOf SKU_OF w id).status = .Held ∧ (resOf SKU_OF w id).quantity = (ordOf w id).quantity) ∧
        (payOf w id).status ∈ (Set.ofList [PaymentStatus.PayAuthorized, .PayCaptured]) := by
  have l := h.loc id
  generalize ordOf w id = o, resOf SKU_OF w id = r, payOf w id = p at *
  cases l; enum_facts
  intro hc; simp only [Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]; grind

theorem saf3_of_inv {SKU_OF} {w : World} (h : Inv SKU_OF w) (id : String) :
    (payOf w id).status ∈ LIVE_OR_PENDING → (resOf SKU_OF w id).status = .Held := by
  have l := h.loc id
  generalize ordOf w id = o, resOf SKU_OF w id = r, payOf w id = p at *
  cases l; enum_facts
  simp only [LIVE_OR_PENDING, Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]; grind

theorem saf4_of_inv {SKU_OF} {w : World} (h : Inv SKU_OF w) (id : String) :
    (ordOf w id).status ∈ Set.ofList [OrderStatus.Cancelled, .Failed] →
      Set.mem (resOf SKU_OF w id).status (Set.ofList [ReservationStatus.NoRecord, .Rejected, .Released]) = true ∧
        Set.mem (payOf w id).status (Set.ofList [PaymentStatus.NoPayment, .PayDeclined, .PayVoided]) = true := by
  have l := h.loc id
  generalize ordOf w id = o, resOf SKU_OF w id = r, payOf w id = p at *
  cases l; enum_facts
  simp only [Set.mem_eq_true, Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]; grind

theorem SAF_001_holds : holds% SAF_001 := by
  intro _ _ _ _ _ th st hr
  exact fun id _ => saf1_of_inv (inv_reachable th st hr) id

theorem SAF_002_holds : holds% SAF_002 := by
  intro _ _ _ _ _ th st hr
  exact fun id _ => saf2_of_inv (inv_reachable th st hr) id

theorem SAF_003_holds : holds% SAF_003 := by
  intro _ _ _ _ _ th st hr
  exact fun id _ => saf3_of_inv (inv_reachable th st hr) id

theorem SAF_004_holds : holds% SAF_004 := by
  intro _ _ _ _ _ th st hr
  exact fun id _ => saf4_of_inv (inv_reachable th st hr) id

/-- info: 'order_saga.SAF_004_holds' depends on axioms: [propext, Classical.choice, Quot.sound] -/
#guard_msgs in #print axioms SAF_004_holds

end order_saga
