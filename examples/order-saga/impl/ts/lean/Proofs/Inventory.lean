import LeanTsModel.inventory
import OrderSaga.InventoryProofs

/-! The TypeScript functions of `src/inventory.ts` refine `OrderSaga.Inventory` and keep INV-INV-001 to
INV-INV-003. The loops are shown equal to `List.foldl`, `List.find?`, `++` and `List.map` by induction
on the records; `reserve` and `release` then follow the spec case by case. -/

set_option linter.unusedSimpArgs false

namespace LeanTsModel.inventory

open OrderSaga.Inventory LeanTsEmbed.inventory.spec

/-! ## Loops -/

/-- A loop that returns from its first element that satisfies `p` and otherwise goes on. -/
theorem forIn_first {α β : Type} (xs : List α) (p : α → Bool) (g : α → β)
    (body : α → Id (ForInStep (Option β × Unit)))
    (hb : ∀ x, body x = if p x = true then pure (ForInStep.done (some (g x), ())) else
      pure (ForInStep.yield (none, ()))) :
    forIn (m := Id) xs ((none : Option β), ()) (fun x _ => body x) = ((xs.find? p).map g, ()) := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    rw [List.forIn_cons, hb x]
    by_cases hp : p x = true
    · simp [hp]; rfl
    · simp [hp, ih]

theorem foldl_snoc {α β : Type} (xs : List α) (acc : List β) (f : α → β) :
    xs.foldl (fun s x => s ++ [f x]) acc = acc ++ xs.map f := by
  induction xs generalizing acc with
  | nil => simp
  | cons x xs ih => simp [ih]

theorem foldl_snoc_id {α : Type} (xs acc : List α) : xs.foldl (fun s x => s ++ [x]) acc = acc ++ xs := by
  simpa using foldl_snoc xs acc id

theorem ite_yield {β : Type} (c : Prop) [Decidable c] (a b : β) :
    (if c then (pure (ForInStep.yield a) : Id (ForInStep β)) else pure (ForInStep.yield b)) =
      pure (ForInStep.yield (if c then a else b)) := by split <;> rfl

theorem ite_snoc {β : Type} (c : Prop) [Decidable c] (s : List β) (a b : β) :
    (if c then s ++ [a] else s ++ [b]) = s ++ [if c then a else b] := by split <;> rfl

/-! ## The conversions -/

def named (r : ReservationTs) : Prop := r.status = "HELD" ∨ r.status = "REJECTED" ∨ r.status = "RELEASED"

theorem recordToTs_recordOf {r : ReservationTs} (h : named r) : recordToTs (recordOf r) = r := by
  rcases r with ⟨o, q, s⟩
  rcases h with h | h | h <;> simp only at h <;> subst h <;> rfl

theorem statusOf_held (s : String) : (statusOf s = .held) = (s == "HELD") := by
  unfold statusOf; by_cases h : s = "HELD" <;> simp [h]; split <;> simp

theorem statusOf_rejected {s : String} (h : s = "HELD" ∨ s = "REJECTED" ∨ s = "RELEASED") :
    (statusOf s = .rejected) = (s == "REJECTED") := by
  rcases h with h | h | h <;> subst h <;> decide

theorem valid_named {inv : InventoryTs} (h : valid inv = true) : ∀ r ∈ inv.reservations, named r := by
  simp only [valid, Bool.and_eq_true, List.all_eq_true, Bool.or_eq_true, beq_iff_eq] at h
  exact fun r hr => by have := h.1 r hr; unfold named; rcases this with (h | h) | h <;> simp [h]

theorem toTs_ofTs {inv : InventoryTs} (h : ∀ r ∈ inv.reservations, named r) : toTs (ofTs inv) = inv := by
  rcases inv with ⟨s, n, rs⟩
  simp only [toTs, ofTs, List.map_map, InventoryTs.mk.injEq, true_and]
  conv => rhs; rw [← List.map_id rs]
  exact List.map_congr_left (fun r hr => recordToTs_recordOf (h r hr))

theorem ofTs_toTs (inv : Inventory String) : ofTs (toTs inv) = inv := by
  rcases inv with ⟨s, n, rs⟩
  simp only [ofTs, toTs, List.map_map, Inventory.mk.injEq, true_and]
  conv => rhs; rw [← List.map_id rs]
  apply List.map_congr_left
  intro r _
  rcases r with ⟨o, q, st⟩
  cases st <;> rfl

/-! ## Helper functions -/

theorem newOrderId.proof.refines : newOrderId.obligation.refines := by
  intro s
  simp only [newOrderId, newOrderIdSpec, OrderSaga.OrderId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newOrderId.proof.valid : newOrderId.obligation.valid := by
  intro s
  rw [newOrderId.proof.refines]
  simp only [newOrderIdValid, newOrderIdSpec]
  cases h : OrderSaga.OrderId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.OrderId.mk?_isValid h]

theorem newSku.proof.refines : newSku.obligation.refines := by
  intro s
  simp only [newSku, newSkuSpec, OrderSaga.Sku.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem newSku.proof.valid : newSku.obligation.valid := by
  intro s
  rw [newSku.proof.refines]
  simp only [newSkuValid, newSkuSpec]
  cases h : OrderSaga.Sku.mk? s with
  | none => rfl
  | some sku =>
    simp [OrderSaga.Sku.mk?_isValid h]

theorem newQuantity.proof.refines : newQuantity.obligation.refines := by
  intro n
  simp only [newQuantity, newQuantitySpec, OrderSaga.Quantity.mk?, Id.run]
  by_cases h : n < 1
  · simp [h]; rfl
  · simp [h]; rfl

theorem newQuantity.proof.valid : newQuantity.obligation.valid := by
  intro n
  rw [newQuantity.proof.refines]
  simp only [newQuantityValid, newQuantitySpec]
  cases h : OrderSaga.Quantity.mk? n with
  | none => rfl
  | some q =>
    simp [OrderSaga.Quantity.mk?_isValid h]

theorem heldQuantity.proof.refines : heldQuantity.obligation.refines := by
  intro rs
  simp only [heldQuantity, heldQuantitySpec, OrderSaga.Inventory.heldQuantity, Id.run, ite_yield,
    List.forIn_pure_yield_eq_foldl, pure_bind, List.foldl_map]
  congr
  funext acc r
  simp only [recordOf, statusOf_held]

theorem appendRecord.proof.refines : appendRecord.obligation.refines := by
  intro rs r
  simp only [appendRecord, appendRecordSpec, Id.run, List.forIn_pure_yield_eq_foldl, pure_bind,
    foldl_snoc_id, List.nil_append]
  rfl

theorem releaseRecords.proof.refines : releaseRecords.obligation.refines := by
  intro rs o
  simp only [releaseRecords, releaseRecordsSpec, Id.run, ite_yield, ite_snoc, List.forIn_pure_yield_eq_foldl,
    pure_bind]
  exact (foldl_snoc rs [] _).trans (List.nil_append _)

/-! ## The behaviours -/

theorem records_roundtrip {rs : List ReservationTs} (h : ∀ r ∈ rs, named r) :
    (rs.map recordOf).map recordToTs = rs := by
  rw [List.map_map]
  conv => rhs; rw [← List.map_id rs]
  exact List.map_congr_left (fun r hr => recordToTs_recordOf (h r hr))

theorem find_recordOf (rs : List ReservationTs) (o : OrderIdTs) :
    findReservation (rs.map recordOf) o.value = (rs.find? (fun r => r.orderId.value == o.value)).map recordOf := by
  simp only [findReservation, List.find?_map]
  congr 2

theorem reserve.proof.refines : reserve.obligation.refines := by
  intro inv o q h
  have hn := valid_named (by simpa only [validForQuantity] using h)
  simp only [reserve, Id.run]
  rw [forIn_first inv.reservations (fun r => r.orderId.value == o.value)
    (fun r => (inv, some (if (r.status == "REJECTED") = true then
      InventoryEventTs.stockReservationRejected inv.sku r.orderId
      else InventoryEventTs.stockReserved inv.sku r.orderId r.quantity))) _
    (fun x => by split <;> (try split) <;> rfl)]
  simp only [reserveSpec, OrderSaga.Inventory.reserve]
  rw [show (ofTs inv).reservations = inv.reservations.map recordOf from rfl, find_recordOf]
  cases hf : inv.reservations.find? (fun r => r.orderId.value == o.value) with
  | some r =>
    have hr : named r := hn r (List.mem_of_find?_eq_some hf)
    simp only [Option.map_some, toTs_ofTs hn, pure_bind]
    rcases r with ⟨ro, rq, rs⟩
    rcases hr with hr | hr | hr <;> simp only at hr <;> subst hr <;>
      simp [recordedResult, recordOf, statusOf, eventToTs] <;> rfl
  | none =>
    simp only [Option.map_none, pure_bind, heldQuantity.proof.refines, appendRecord.proof.refines]
    have ha : available (ofTs inv) = inv.onHand - heldQuantitySpec inv.reservations := rfl
    rw [ha]
    by_cases h1 : q.value < 1
    · simp [h1, toTs_ofTs hn]; rfl
    · by_cases h2 : q.value ≤ inv.onHand - heldQuantitySpec inv.reservations
      · simp [h1, h2, toTs, ofTs, records_roundtrip hn, recordToTs, statusName, eventToTs]; rfl
      · simp [h1, h2, toTs, ofTs, records_roundtrip hn, recordToTs, statusName, eventToTs]; rfl

theorem release_roundtrip {rs : List ReservationTs} (o : OrderIdTs) (h : ∀ r ∈ rs, named r) :
    ((rs.map recordOf).map (releaseRecord o.value)).map recordToTs = releaseRecordsSpec rs o := by
  simp only [releaseRecordsSpec, List.map_map]
  apply List.map_congr_left
  intro r hr
  rcases r with ⟨⟨ro⟩, rq, rs⟩
  rcases h _ hr with hs | hs | hs <;> simp only at hs <;> subst hs <;>
    by_cases ho : ro = o.value <;> simp [releaseRecord, recordOf, recordToTs, statusOf, statusName, ho]

theorem release.proof.refines : release.obligation.refines := by
  intro inv o h
  have hn := valid_named (by simpa only [validFor] using h)
  simp only [release, Id.run]
  rw [forIn_first inv.reservations (fun r => r.orderId.value == o.value)
    (fun r => if (r.status == "REJECTED") = true then (inv, none) else
      ({ sku := inv.sku, onHand := inv.onHand, reservations := releaseRecords inv.reservations o },
        some (InventoryEventTs.stockReleased inv.sku o))) _
    (fun x => by split <;> (try split) <;> rfl)]
  simp only [releaseSpec, OrderSaga.Inventory.release]
  rw [show (ofTs inv).reservations = inv.reservations.map recordOf from rfl, find_recordOf]
  cases hf : inv.reservations.find? (fun r => r.orderId.value == o.value) with
  | some r =>
    have hr : named r := hn r (List.mem_of_find?_eq_some hf)
    simp only [Option.map_some, pure_bind, releaseRecords.proof.refines]
    rcases r with ⟨ro, rq, rs⟩
    rcases hr with hs | hs | hs <;> simp only at hs <;> subst hs <;>
      simp [recordOf, statusOf, eventToTs, toTs, ofTs, release_roundtrip o hn, records_roundtrip hn,
        -List.map_map] <;> rfl
  | none => simp [toTs_ofTs hn]; rfl

theorem reserve.proof.inv_inv_001 : reserve.obligation.inv_inv_001 := by
  intro inv o q h
  rw [reserve.proof.refines inv o q h]
  simp only [validForQuantity, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [reserveInvInv001, reserveSpec]
  rw [ofTs_toTs]
  exact inv_inv_001_of_Inv (reserve_inv (ofTs inv) o.value q.value h.2)

theorem reserve.proof.inv_inv_002 : reserve.obligation.inv_inv_002 := by
  intro inv o q h
  rw [reserve.proof.refines inv o q h]
  simp only [validForQuantity, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [reserveInvInv002, reserveSpec]
  rw [ofTs_toTs]
  exact inv_inv_002_of_Inv (reserve_inv (ofTs inv) o.value q.value h.2)

theorem reserve.proof.inv_inv_003 : reserve.obligation.inv_inv_003 := by
  intro inv o q h
  rw [reserve.proof.refines inv o q h]
  simp only [validForQuantity, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [reserveInvInv003, reserveSpec]
  rw [ofTs_toTs]
  exact inv_inv_003_of_Inv (reserve_inv (ofTs inv) o.value q.value h.2)

theorem release.proof.inv_inv_001 : release.obligation.inv_inv_001 := by
  intro inv o h
  rw [release.proof.refines inv o h]
  simp only [validFor, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [releaseInvInv001, releaseSpec]
  rw [ofTs_toTs]
  exact inv_inv_001_of_Inv (release_inv (ofTs inv) o.value h.2)

theorem release.proof.inv_inv_002 : release.obligation.inv_inv_002 := by
  intro inv o h
  rw [release.proof.refines inv o h]
  simp only [validFor, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [releaseInvInv002, releaseSpec]
  rw [ofTs_toTs]
  exact inv_inv_002_of_Inv (release_inv (ofTs inv) o.value h.2)

theorem release.proof.inv_inv_003 : release.obligation.inv_inv_003 := by
  intro inv o h
  rw [release.proof.refines inv o h]
  simp only [validFor, valid, Bool.and_eq_true] at h
  have hn := valid_named (inv := inv) (by simp only [valid, Bool.and_eq_true]; exact h)
  simp only [releaseInvInv003, releaseSpec]
  rw [ofTs_toTs]
  exact inv_inv_003_of_Inv (release_inv (ofTs inv) o.value h.2)

end LeanTsModel.inventory
