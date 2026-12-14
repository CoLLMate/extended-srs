import OrderSagaExec
import OrderSaga

/-! The Inventory aggregate of `../../impl/lean` against the reservation records of `OrderSagaExec`.

The aggregate keeps the records of one SKU in a list; the saga keeps one record per order. `absAt inv k` is the
record of order `k` as the saga sees it: the first record of `k` in the list, or the model's NO_RECORD when there is
none. The model's `reserve` takes the available stock as an argument; here it is the aggregate's own
`available`, and `OrderSagaChain.Saga` shows that this is the model's `available` too. Each behaviour changes the
record of its order as the model does when the model's guard holds (and the quantity is at least 1, as every
`reserve` of the saga is), leaves it as it is otherwise, and leaves the records of the other orders alone. -/

namespace OrderSagaChain.Inventory

open OrderSaga.Inventory
abbrev E := OrderSagaExec.Reservation

variable {Id : Type} [DecidableEq Id]

def absStatus : ReservationStatus → OrderSagaExec.ReservationStatus
  | .held => .held | .rejected => .rejected | .released => .released

/-- The model's record of an order that has none. -/
def noRecord : E := { quantity := 0, status := .noRecord }

def absRecord : Option (Reservation Id) → E
  | none => noRecord
  | some r => { quantity := r.quantity, status := absStatus r.status }

/-- The record of order `k` as the saga sees it. -/
def absAt (inv : Inventory Id) (k : Id) : E := absRecord (findReservation inv.reservations k)

def guarded (b : Bool) (next r : E) : E := if b then next else r

theorem find_append_of_none {rs : List (Reservation Id)} {k : Id} (x : Reservation Id)
    (h : findReservation rs k = none) (hx : x.orderId = k) : findReservation (rs ++ [x]) k = some x := by
  unfold findReservation at *; simp [List.find?_append, h, hx]

theorem find_append_ne (rs : List (Reservation Id)) {k : Id} (x : Reservation Id) (hx : x.orderId ≠ k) :
    findReservation (rs ++ [x]) k = findReservation rs k := by
  simp [findReservation, List.find?_append, hx]

theorem find_map_release (rs : List (Reservation Id)) (i k : Id) :
    findReservation (rs.map (releaseRecord i)) k = (findReservation rs k).map (releaseRecord i) := by
  have hp : ((fun r : Reservation Id => decide (r.orderId = k)) ∘ releaseRecord i) =
      (fun r => decide (r.orderId = k)) := by
    funext r; simp only [Function.comp, releaseRecord]; split <;> rfl
  simp only [findReservation, List.find?_map, hp]

theorem find_orderId {rs : List (Reservation Id)} {k : Id} {r : Reservation Id}
    (h : findReservation rs k = some r) : r.orderId = k := by
  simpa [findReservation] using List.find?_some h

theorem reserve_link (inv : Inventory Id) (i : Id) (q : Int) :
    absAt (reserve inv i q).1 i =
      guarded ((OrderSagaExec.Inventory.canReserve (absAt inv i)) && decide (1 ≤ q))
        (OrderSagaExec.Inventory.reserve (available inv) q) (absAt inv i) := by
  unfold reserve absAt
  cases hf : findReservation inv.reservations i with
  | some r =>
    rcases r with ⟨_, _, st⟩; cases st <;> simp [hf, guarded, absRecord, absStatus, OrderSagaExec.Inventory.canReserve]
  | none =>
    by_cases hq : q < 1
    · simp [hq, hf, guarded]; omega
    · by_cases ha : q ≤ available inv
      · have h1 : 1 ≤ q := by omega
        simp [hq, ha, h1, find_append_of_none (k := i) { orderId := i, quantity := q, status := .held } hf rfl,
          guarded, absRecord, absStatus, noRecord, OrderSagaExec.Inventory.canReserve, OrderSagaExec.Inventory.reserve]
      · have h1 : 1 ≤ q := by omega
        simp [hq, ha, h1, find_append_of_none (k := i) { orderId := i, quantity := q, status := .rejected } hf rfl,
          guarded, absRecord, absStatus, noRecord, OrderSagaExec.Inventory.canReserve, OrderSagaExec.Inventory.reserve]

theorem reserve_frame (inv : Inventory Id) (i : Id) (q : Int) {k : Id} (hk : k ≠ i) :
    absAt (reserve inv i q).1 k = absAt inv k := by
  unfold reserve absAt
  split
  · rfl
  · split
    · rfl
    · have hk' : i ≠ k := fun h => hk h.symm
      split <;> exact congrArg absRecord (find_append_ne _ _ hk')

theorem release_link (inv : Inventory Id) (i : Id) :
    absAt (release inv i).1 i =
      guarded (OrderSagaExec.Inventory.canRelease (absAt inv i)) (OrderSagaExec.Inventory.release (absAt inv i))
        (absAt inv i) := by
  unfold release absAt
  cases hf : findReservation inv.reservations i with
  | none => simp [hf, guarded, absRecord, noRecord, OrderSagaExec.Inventory.canRelease]
  | some r =>
    have hid := find_orderId hf
    rcases r with ⟨oid, _, st⟩
    simp only at hid; subst hid
    cases st <;> simp [hf, find_map_release, releaseRecord, guarded, absRecord, absStatus,
      OrderSagaExec.Inventory.canRelease, OrderSagaExec.Inventory.release]

theorem release_frame (inv : Inventory Id) (i : Id) {k : Id} (hk : k ≠ i) :
    absAt (release inv i).1 k = absAt inv k := by
  unfold release absAt
  split
  · split
    · rfl
    · simp only [find_map_release]
      cases hf : findReservation inv.reservations k with
      | none => rfl
      | some r =>
        have hid := find_orderId hf
        simp [releaseRecord, hid, hk]
  · rfl

end OrderSagaChain.Inventory
