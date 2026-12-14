import OrderSagaRefine
import OrderSagaChain.Inventory

/-! The model's `available` of one SKU equals the aggregate's `available`, when the two agree record by record.

The model sums the HELD records over the keys of a map, in the map's key order; the aggregate sums them over its
list, in list order. Both are sums of integers over the same records: every order with a record in the list is a
key of the map (a key-less order reads as the model's default record, NO_RECORD), and the list has one record per
order (INV-INV-002). -/

namespace OrderSagaChain.Available

open Quint order_saga
open OrderSagaChain.Inventory (absAt absRecord absStatus)

abbrev AggInventory := OrderSaga.Inventory.Inventory String
abbrev AggRecord := OrderSaga.Inventory.Reservation String

/-- The model's inventory of a SKU and the aggregate's agree: same stock on hand, and the same record of every
order. -/
def Agrees (qi : order_saga.Inventory) (inv : AggInventory) : Prop :=
  qi.onHand = inv.onHand ∧ ∀ k, Bridge.concRes (Map.get qi.reservations k) = absAt inv k

theorem compare_eq_iff {a b : String} : compare a b = .eq ↔ a = b := Std.LawfulEqCmp.compare_eq_iff_eq

/-- The held quantity of an aggregate record, or none. -/
def heldOf : Option AggRecord → Int
  | some r => if r.status = .held then r.quantity else 0
  | none => 0

theorem foldl_sum {α : Type} (L : List α) (g : α → Int) (a : Int) :
    L.foldl (fun acc k => acc + g k) a = a + (L.map g).sum := by
  induction L generalizing a with
  | nil => simp
  | cons b L ih => simp only [List.foldl_cons, List.map_cons, List.sum_cons, ih]; omega

theorem sum_update (L : List String) (hL : L.Nodup) (a : String) (ha : a ∈ L) (x : Int) (f : String → Int) :
    (L.map (fun k => if k = a then x else f k)).sum = (L.map f).sum - f a + x := by
  induction L with
  | nil => simp at ha
  | cons b L ih =>
    rw [List.nodup_cons] at hL
    simp only [List.map_cons, List.sum_cons]
    by_cases hb : b = a
    · subst hb
      have : L.map (fun k => if k = b then x else f k) = L.map f :=
        List.map_congr_left (fun k hk => by simp [show k ≠ b from fun h => hL.1 (h ▸ hk)])
      rw [this]; simp; omega
    · have ha' : a ∈ L := by simpa [Ne.symm hb] using ha
      rw [ih hL.2 ha']; simp [hb]; omega

/-- Summing the records by order equals summing the list, for a list with one record per order whose orders are
all in `L`. -/
theorem sum_by_order (L : List String) (hL : L.Nodup) (rs : List AggRecord) (hn : (rs.map (·.orderId)).Nodup)
    (hs : ∀ r ∈ rs, r.orderId ∈ L) :
    (L.map (fun k => heldOf (OrderSaga.Inventory.findReservation rs k))).sum = OrderSaga.Inventory.heldQuantity rs := by
  induction rs with
  | nil =>
    simp only [OrderSaga.Inventory.findReservation, List.find?_nil, heldOf, OrderSaga.Inventory.heldQuantity,
      List.foldl_nil]
    clear hs hL; induction L <;> simp_all
  | cons r rs ih =>
    simp only [List.map_cons, List.nodup_cons, List.mem_map] at hn
    have hnone : OrderSaga.Inventory.findReservation rs r.orderId = none := by
      simp only [OrderSaga.Inventory.findReservation, List.find?_eq_none, decide_eq_true_eq]
      exact fun x hx he => hn.1 ⟨x, hx, he⟩
    have hf : (fun k => heldOf (OrderSaga.Inventory.findReservation (r :: rs) k)) =
        (fun k => if k = r.orderId then heldOf (some r) else heldOf (OrderSaga.Inventory.findReservation rs k)) := by
      funext k
      by_cases hk : k = r.orderId
      · subst hk; simp [OrderSaga.Inventory.findReservation]
      · simp [OrderSaga.Inventory.findReservation, Ne.symm hk, hk]
    rw [hf, sum_update L hL _ (hs r (by simp)) _ _, hnone, ih hn.2 (fun x hx => hs x (by simp [hx])),
      OrderSaga.Inventory.heldQuantity_cons]
    simp [heldOf]; omega

theorem find_some_of_mem {rs : List AggRecord} {r : AggRecord} (h : r ∈ rs) :
    ∃ r', OrderSaga.Inventory.findReservation rs r.orderId = some r' := by
  cases hf : OrderSaga.Inventory.findReservation rs r.orderId with
  | some r' => exact ⟨r', rfl⟩
  | none =>
    simp only [OrderSaga.Inventory.findReservation, List.find?_eq_none, decide_eq_true_eq] at hf
    exact absurd rfl (hf r h)

theorem available_eq (qi : order_saga.Inventory) (inv : AggInventory) (h : Agrees qi inv)
    (hn : (inv.reservations.map (·.orderId)).Nodup) : available qi = OrderSaga.Inventory.available inv := by
  obtain ⟨hon, hrec⟩ := h
  let L := (Set.ofList (Std.ExtTreeMap.keys qi.reservations) : Quint.Set String).toList
  have hLmem : ∀ k, k ∈ L ↔ k ∈ qi.reservations := by
    intro k
    simp [L, Set.toList, Set.ofList, Std.ExtTreeSet.mem_toList, Std.ExtTreeSet.mem_ofList, Std.ExtTreeMap.mem_keys]
  have hLnodup : L.Nodup := by
    have := (Std.ExtTreeSet.distinct_toList (t := (Set.ofList (Std.ExtTreeMap.keys qi.reservations) : Quint.Set String)))
    refine this.imp ?_
    intro a b hab; exact fun he => hab (compare_eq_iff.mpr he)
  -- every recorded order is a key: a missing key reads as NO_RECORD
  have hkeys : ∀ r ∈ inv.reservations, r.orderId ∈ L := by
    intro r hr
    rw [hLmem]
    obtain ⟨r', hr'⟩ := find_some_of_mem hr
    have := hrec r.orderId
    rw [absAt, hr'] at this
    by_contra hk
    have hd : Map.get qi.reservations r.orderId = ⟨0, .NoRecord⟩ := by
      simp [Map.get, Std.ExtTreeMap.getD_eq_fallback hk]; rfl
    rw [hd] at this
    rcases r' with ⟨_, _, st⟩; cases st <;> simp [Bridge.concRes, Bridge.concResStatus, absRecord, absStatus] at this
  -- the model's summand is the aggregate's, order by order
  have hterm : ∀ k, (if decide ((Map.get qi.reservations k).status = ReservationStatus.Held) = true then
      (Map.get qi.reservations k).quantity else 0) = heldOf (OrderSaga.Inventory.findReservation inv.reservations k) := by
    intro k
    have := hrec k
    rw [absAt] at this
    generalize Map.get qi.reservations k = x at this ⊢
    rcases x with ⟨q, st⟩
    cases hf : OrderSaga.Inventory.findReservation inv.reservations k with
    | none =>
      rw [hf] at this
      cases st <;> simp [Bridge.concRes, Bridge.concResStatus, absRecord, Inventory.noRecord, heldOf] at this ⊢
    | some r =>
      rw [hf] at this
      rcases r with ⟨_, rq, rst⟩
      cases st <;> cases rst <;> simp [Bridge.concRes, Bridge.concResStatus, absRecord, absStatus, heldOf] at this ⊢
      exact this
  unfold available heldQuantity OrderSaga.Inventory.available
  rw [hon]
  congr 1
  have hfold := foldl_sum L (fun k => if decide ((Map.get qi.reservations k).status = ReservationStatus.Held) = true then
      (Map.get qi.reservations k).quantity else 0) 0
  simp only [Map.keys, Set.fold]
  rw [← sum_by_order L hLnodup inv.reservations hn hkeys]
  have : (fun acc k => if decide ((Map.get qi.reservations k).status = ReservationStatus.Held) = true then
      acc + (Map.get qi.reservations k).quantity else acc) =
      (fun acc k => acc + (if decide ((Map.get qi.reservations k).status = ReservationStatus.Held) = true then
      (Map.get qi.reservations k).quantity else 0)) := by
    funext acc k; split <;> simp
  rw [this, hfold, Int.zero_add]
  exact congrArg List.sum (List.map_congr_left (fun k _ => hterm k))

end OrderSagaChain.Available
