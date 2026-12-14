import LeanRustGen.Obligation.order_saga_aggregates.inventory
import OrderSaga.InventoryProofs

/-! The Rust function `held_quantity` of `src/inventory.rs`, as Charon and Aeneas translate it, refines
`OrderSaga.Inventory.heldQuantity`. The loop is shown by induction on the records it has not read;
positive quantities and a held quantity below `2^63` keep every partial sum in an `i64`. -/

open Aeneas Aeneas.Std Result OrderSaga.Inventory

namespace RustInventory

theorem next_eq {T : Type} (it : core.slice.iter.Iter T) :
    core.slice.iter.IteratorSliceIter.next it =
      match it.slice.val.drop it.i with
      | [] => ok (none, it)
      | y :: _ => ok (some y, { it with i := it.i + 1 }) := by
  unfold core.slice.iter.IteratorSliceIter.next
  split
  · rename_i h
    have h' : it.i < it.slice.val.length := by scalar_tac
    rw [List.drop_eq_getElem_cons h']
    simp only [ok.injEq, Prod.mk.injEq, Option.some.injEq, and_true]
    exact Slice.getElem_Nat_eq _ _ h'
  · rename_i h
    have h' : it.slice.val.length ≤ it.i := by scalar_tac
    simp [List.drop_eq_nil_of_le h']

theorem i64_val (x : Std.I64) : inventory_spec.i64 x.val = x := by
  simp only [inventory_spec.i64, IScalar.val]
  cases x; simp

theorem add_ok (x y : Std.I64) (h1 : -2^63 ≤ x.val + y.val) (h2 : x.val + y.val < 2^63) :
    x + y = ok (inventory_spec.i64 (x.val + y.val)) := by
  have hs := IScalar.add_equiv x y
  split at hs
  · rename_i z hz
    rw [Result.match.isOk.mp hz]
    congr 1
    rw [← i64_val z, hs.2.1]
  all_goals simp_all [IScalar.inBounds]

/-- The loop `'sum`: it adds the held quantity of the records it has not read to `total`. -/
theorem sum_eq (iter : core.slice.iter.Iter order_saga_aggregates.inventory.Reservation) (total : Std.I64)
    (hpos : ∀ r ∈ iter.slice.val.drop iter.i, 1 ≤ r.quantity.value.val) (h0 : 0 ≤ total.val)
    (hb : total.val + heldQuantity ((iter.slice.val.drop iter.i).map inventory_spec.recordOf) < 2^63) :
    order_saga_aggregates.inventory.held_quantity_loop iter total =
      ok (inventory_spec.i64 (total.val + heldQuantity ((iter.slice.val.drop iter.i).map inventory_spec.recordOf))) := by
  rw [order_saga_aggregates.inventory.held_quantity_loop, next_eq]
  cases hd : List.drop iter.i iter.slice.val with
  | nil => simp [heldQuantity, i64_val]
  | cons y ys =>
    have hlen : iter.i < iter.slice.val.length := by
      by_contra hc
      simp [List.drop_eq_nil_of_le (by omega : iter.slice.val.length ≤ iter.i)] at hd
    have hys : List.drop (iter.i + 1) iter.slice.val = ys := by
      rw [← List.tail_drop, hd]; rfl
    rw [hd] at hpos hb
    have hy := hpos y (by simp)
    have hrest : ∀ r ∈ ys, 1 ≤ r.quantity.value.val := fun r hr => hpos r (by simp [hr])
    have hn := heldQuantity_nonneg (ys.map inventory_spec.recordOf)
      (fun r hr => by
        simp only [List.mem_map] at hr
        obtain ⟨x, hx, rfl⟩ := hr
        have := hrest x hx; simp [inventory_spec.recordOf]; omega)
    simp only [List.map_cons, heldQuantity_cons] at hb ⊢
    have ih := fun t ht0 htb => sum_eq ⟨iter.slice, iter.i + 1⟩ t (by simpa [hys] using hrest) ht0 (by simpa [hys] using htb)
    simp only [hys] at ih
    rcases y with ⟨o, ⟨q⟩, st⟩
    cases st <;> simp only [bind_ok, inventory_spec.recordOf, inventory_spec.statusOf, reduceCtorEq, ↓reduceIte,
      zero_add] at hb ⊢
    · show (do let total1 ← total + q; order_saga_aggregates.inventory.held_quantity_loop ⟨iter.slice, iter.i + 1⟩ total1) = _
      have hq : 1 ≤ q.val := by simpa using hy
      rw [add_ok total q (by omega) (by omega)]
      simp only [bind_tc_ok]
      have hv : (inventory_spec.i64 (total.val + q.val)).val = total.val + q.val := by
        simp only [inventory_spec.i64, IScalar.val]
        exact BitVec.toInt_ofInt_eq_self (w := 64) (by decide) (by simpa using (by omega : -2^63 ≤ total.val + q.val))
          (by simpa using (by omega : total.val + q.val < 2^63))
      rw [ih _ (by omega) (by rw [hv]; omega), hv]
      congr 2; omega
    · exact (ih total h0 hb :)
    · exact (ih total h0 hb :)
termination_by iter.slice.val.length - iter.i
decreasing_by all_goals omega

/-- The loop `'scan`: the first record of the order among those it has not read. -/
theorem scan_eq (iter : core.slice.iter.Iter order_saga_aggregates.inventory.Reservation)
    (o : order_saga_aggregates.order.OrderId) :
    order_saga_aggregates.inventory.find_loop iter o =
      ok (((iter.slice.val.drop iter.i).find? (·.order_id.value == o.value)).map fun r => (r.status, r.quantity)) := by
  rw [order_saga_aggregates.inventory.find_loop, next_eq]
  cases hd : List.drop iter.i iter.slice.val with
  | nil => simp
  | cons y ys =>
    have hlen : iter.i < iter.slice.val.length := by
      by_contra hc
      simp [List.drop_eq_nil_of_le (by omega : iter.slice.val.length ≤ iter.i)] at hd
    have hys : List.drop (iter.i + 1) iter.slice.val = ys := by
      rw [← List.tail_drop, hd]; rfl
    have ih := scan_eq ⟨iter.slice, iter.i + 1⟩ o
    simp only [hys] at ih
    simp only [alloc.string.String.Insts.CoreCmpPartialEqString.eq, List.find?_cons]
    by_cases hy : y.order_id.value = o.value
    · simp [hy]
    · have hb : (y.order_id.value == o.value) = false := by simp [hy]
      simpa [hy, hb] using ih
termination_by iter.slice.val.length - iter.i
decreasing_by all_goals omega

@[simp] theorem clone_order_id (o : order_saga_aggregates.order.OrderId) :
    order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone o = ok o := by
  rcases o with ⟨v⟩
  simp [order_saga_aggregates.order.OrderId.Insts.CoreCloneClone.clone,
    alloc.string.String.Insts.CoreCloneClone.clone]

@[simp] theorem clone_quantity (q : order_saga_aggregates.order.Quantity) :
    order_saga_aggregates.order.Quantity.Insts.CoreCloneClone.clone q = ok q := by
  rcases q with ⟨v⟩
  simp [order_saga_aggregates.order.Quantity.Insts.CoreCloneClone.clone]

theorem clone_reservation (r : order_saga_aggregates.inventory.Reservation) :
    order_saga_aggregates.inventory.Reservation.Insts.CoreCloneClone.clone r = ok r := by
  rcases r with ⟨o, q, s⟩
  unfold order_saga_aggregates.inventory.Reservation.Insts.CoreCloneClone.clone
  cases s <;> simp [clone_order_id, clone_quantity, alloc.string.String.Insts.CoreCloneClone.clone, lift,
    order_saga_aggregates.inventory.ReservationStatus.Insts.CoreCloneClone.clone] <;> rfl

theorem push_ok {α : Type} (v : alloc.vec.Vec α) (x : α) (h : v.val.length < Usize.max) :
    ∃ v1, v.push x = ok v1 ∧ v1.val = v.val ++ [x] := by
  unfold alloc.vec.Vec.push
  dsimp only
  split
  · exact ⟨_, rfl, by rw [alloc.vec.Vec.from_val]; simp⟩
  · rename_i hc; simp at hc; omega

/-- The loop `'mark`: it appends the released form of the records it has not read to `out`. -/
theorem mark_eq (iter : core.slice.iter.Iter order_saga_aggregates.inventory.Reservation)
    (o : order_saga_aggregates.order.OrderId)
    (out : alloc.vec.Vec order_saga_aggregates.inventory.Reservation)
    (hb : out.val.length + (iter.slice.val.length - iter.i) ≤ Usize.max) :
    ∃ v, order_saga_aggregates.inventory.release_records_loop iter o out = ok v ∧
      v.val = out.val ++ (iter.slice.val.drop iter.i).map (inventory_spec.releaseRecordR o) := by
  rw [order_saga_aggregates.inventory.release_records_loop, next_eq]
  cases hd : List.drop iter.i iter.slice.val with
  | nil => exact ⟨out, by simp, by simp⟩
  | cons y ys =>
    have hlen : iter.i < iter.slice.val.length := by
      by_contra hc
      simp [List.drop_eq_nil_of_le (by omega : iter.slice.val.length ≤ iter.i)] at hd
    have hys : List.drop (iter.i + 1) iter.slice.val = ys := by
      rw [← List.tail_drop, hd]; rfl
    have hroom : out.val.length < Usize.max := by omega
    simp only [bind_tc_ok, alloc.string.String.Insts.CoreCmpPartialEqString.eq, clone_reservation,
      clone_order_id, alloc.string.String.Insts.CoreCloneClone.clone]
    have step : ∀ z : order_saga_aggregates.inventory.Reservation, z = inventory_spec.releaseRecordR o y →
        ∃ v, (do let out1 ← out.push z; order_saga_aggregates.inventory.release_records_loop ⟨iter.slice, iter.i + 1⟩ o out1) = ok v ∧
          v.val = out.val ++ (y :: ys).map (inventory_spec.releaseRecordR o) := by
      intro z hz
      obtain ⟨o1, h1, h1v⟩ := push_ok out z hroom
      obtain ⟨v, hv, hvv⟩ := mark_eq ⟨iter.slice, iter.i + 1⟩ o o1 (by simp [h1v]; omega)
      refine ⟨v, by simp [h1, hv], ?_⟩
      rw [hvv, h1v, hys, hz]; simp
    rcases y with ⟨yo, yq, st⟩
    by_cases hy : yo.value = o.value
    · cases st <;> simp [hy] <;> exact step _ (by simp [inventory_spec.releaseRecordR, hy])
    · simp [hy]
      exact step _ (by simp [inventory_spec.releaseRecordR, hy])
termination_by iter.slice.val.length - iter.i
decreasing_by all_goals omega

@[simp] theorem clone_sku (s : order_saga_aggregates.order.Sku) :
    order_saga_aggregates.order.Sku.Insts.CoreCloneClone.clone s = ok s := by
  rcases s with ⟨v⟩
  simp [order_saga_aggregates.order.Sku.Insts.CoreCloneClone.clone,
    alloc.string.String.Insts.CoreCloneClone.clone]

end RustInventory

open RustInventory

theorem order_saga_aggregates.inventory.held_quantity.proof.refines :
    order_saga_aggregates.inventory.held_quantity.obligation.refines := by
  intro rs h
  simp only [inventory_spec.held_fits, Bool.and_eq_true, List.all_eq_true, decide_eq_true_eq] at h
  unfold order_saga_aggregates.inventory.held_quantity
  simp only [alloc.vec.Vec.deref, core.slice.Slice.iter, bind_ok]
  rw [sum_eq _ _ (by
      intro r hr
      have := h.1 (inventory_spec.recordOf r) (by simp [inventory_spec.records]; exact ⟨r, by simpa using hr, rfl⟩)
      simpa [inventory_spec.recordOf] using this)
    (by simp) (by simpa [inventory_spec.records] using h.2)]
  simp [inventory_spec.held_quantity, inventory_spec.records]

theorem order_saga_aggregates.inventory.find.proof.refines :
    order_saga_aggregates.inventory.find.obligation.refines := by
  intro rs o
  unfold order_saga_aggregates.inventory.find
  simp only [alloc.vec.Vec.deref, core.slice.Slice.iter, bind_tc_ok, scan_eq]
  simp [inventory_spec.find]

theorem order_saga_aggregates.inventory.release_records.proof.same :
    order_saga_aggregates.inventory.release_records.obligation.same := by
  intro rs o h
  simp only [inventory_spec.short, decide_eq_true_eq] at h
  unfold order_saga_aggregates.inventory.release_records
  simp only [core.slice.Slice.iter, bind_tc_ok]
  obtain ⟨v, hv, hvv⟩ := mark_eq ⟨alloc.vec.Vec.deref rs, 0⟩ o (alloc.vec.Vec.new _)
    (by simp [alloc.vec.Vec.deref] <;> omega)
  simp only [alloc.vec.Vec.deref] at hv hvv
  simp [hv, WP.spec_ok, inventory_spec.released_as_spec, inventory_spec.release_records, hvv,
    alloc.vec.Vec.deref]

namespace RustInventory

theorem val_i64 {a : Int} (h1 : -2^63 ≤ a) (h2 : a < 2^63) : (inventory_spec.i64 a).val = a := by
  simp only [inventory_spec.i64, IScalar.val]
  exact BitVec.toInt_ofInt_eq_self (w := 64) (by decide) (by simpa using h1) (by simpa using h2)

theorem range (x : Std.I64) : -2^63 ≤ x.val ∧ x.val < 2^63 := by
  have := x.hBounds
  have hn : IScalarTy.I64.numBits = 64 := rfl
  simp only [hn] at this
  exact this

theorem sub_ok (x y : Std.I64) (h1 : -2^63 ≤ x.val - y.val) (h2 : x.val - y.val < 2^63) :
    x - y = ok (inventory_spec.i64 (x.val - y.val)) := by
  have hs := IScalar.sub_equiv x y
  split at hs
  · rename_i z hz
    rw [Result.match.isOk.mp hz]
    congr 1
    rw [← i64_val z, hs.2.1]
  all_goals simp_all [IScalar.inBounds]

theorem find_records (rs : alloc.vec.Vec order_saga_aggregates.inventory.Reservation)
    (o : order_saga_aggregates.order.OrderId) :
    findReservation (inventory_spec.records rs) o.value =
      (rs.val.find? (·.order_id.value == o.value)).map inventory_spec.recordOf := by
  simp only [findReservation, inventory_spec.records, List.find?_map]
  congr 2

theorem records_release (rs : List order_saga_aggregates.inventory.Reservation)
    (o : order_saga_aggregates.order.OrderId) :
    (rs.map (inventory_spec.releaseRecordR o)).map inventory_spec.recordOf =
      (rs.map inventory_spec.recordOf).map (releaseRecord o.value) := by
  simp only [List.map_map]
  apply List.map_congr_left
  intro r _
  rcases r with ⟨ro, rq, st⟩
  by_cases h : ro.value = o.value <;> cases st <;>
    simp [inventory_spec.releaseRecordR, releaseRecord, inventory_spec.recordOf, inventory_spec.statusOf, h]

theorem release_records_ok (rs : alloc.vec.Vec order_saga_aggregates.inventory.Reservation)
    (o : order_saga_aggregates.order.OrderId) (h : rs.val.length < Usize.max) :
    ∃ v, order_saga_aggregates.inventory.release_records rs o = ok v ∧
      v.val = rs.val.map (inventory_spec.releaseRecordR o) := by
  unfold order_saga_aggregates.inventory.release_records
  simp only [core.slice.Slice.iter, bind_tc_ok]
  obtain ⟨v, hv, hvv⟩ := mark_eq ⟨alloc.vec.Vec.deref rs, 0⟩ o (alloc.vec.Vec.new _)
    (by simp [alloc.vec.Vec.deref] <;> omega)
  simp only [alloc.vec.Vec.deref] at hv hvv
  exact ⟨v, by simpa [alloc.vec.Vec.deref] using hv, by simpa using hvv⟩

end RustInventory

theorem order_saga_aggregates.inventory.reserve.proof.spec :
    order_saga_aggregates.inventory.reserve.obligation.spec := by
  intro inv o q h
  simp only [inventory_spec.valid_reserve, inventory_spec.valid, Bool.and_eq_true, decide_eq_true_eq] at h
  obtain ⟨hinv, hlen⟩ := h
  obtain ⟨h1, -, h3, h4⟩ := (Inv_iff _).mp hinv
  simp only [inventory_spec.ofRust] at h1 h3 h4
  unfold order_saga_aggregates.inventory.reserve
  rw [order_saga_aggregates.inventory.find.proof.refines]
  simp only [bind_tc_ok, inventory_spec.reserve_as_spec, OrderSaga.Inventory.reserve, inventory_spec.find]
  have hF : findReservation (inventory_spec.ofRust inv).reservations o.value =
      (inv.reservations.val.find? (·.order_id.value == o.value)).map inventory_spec.recordOf := find_records inv.reservations o
  cases hf : inv.reservations.val.find? (·.order_id.value == o.value) with
  | some r =>
    have hro : r.order_id.value = o.value := by simpa using List.find?_some hf
    rw [hf] at hF
    simp only [hF]
    rcases r with ⟨⟨ro⟩, ⟨rq⟩, st⟩
    rcases o with ⟨ov⟩
    simp only at hro; subst hro
    cases st <;> simp [WP.spec_ok, alloc.string.String.Insts.CoreCloneClone.clone, recordedResult,
      inventory_spec.recordOf, inventory_spec.statusOf, inventory_spec.eventTo, i64_val, inventory_spec.ofRust]
  | none =>
    rw [hf] at hF
    simp only [hF, Option.map_none]
    by_cases hq : q.value.val < 1
    · have hq' : q.value < 1#i64 := by rw [IScalar.lt_equiv]; simpa using hq
      simp [hq, hq', WP.spec_ok]
    · have hpos : ∀ r ∈ inventory_spec.records inv.reservations, 1 ≤ r.quantity := h4
      have hn := heldQuantity_nonneg (inventory_spec.records inv.reservations) (fun r hr => by have := hpos r hr; omega)
      have hoh := range inv.on_hand
      have hheld : order_saga_aggregates.inventory.held_quantity inv.reservations =
          ok (inventory_spec.i64 (heldQuantity (inventory_spec.records inv.reservations))) :=
        order_saga_aggregates.inventory.held_quantity.proof.refines inv.reservations (by
          simp only [inventory_spec.held_fits, Bool.and_eq_true, List.all_eq_true, decide_eq_true_eq]
          exact ⟨hpos, by omega⟩)
      have hv := val_i64 (a := heldQuantity (inventory_spec.records inv.reservations)) (by omega) (by omega)
      have hsub := sub_ok inv.on_hand (inventory_spec.i64 (heldQuantity (inventory_spec.records inv.reservations)))
        (by rw [hv]; omega) (by rw [hv]; omega)
      rw [hv] at hsub
      have hq' : ¬ q.value < 1#i64 := by rw [IScalar.lt_equiv]; simpa using hq
      have hav : available (inventory_spec.ofRust inv) = inv.on_hand.val - heldQuantity (inventory_spec.records inv.reservations) := rfl
      have hsv := val_i64 (a := inv.on_hand.val - heldQuantity (inventory_spec.records inv.reservations)) (by omega) (by omega)
      by_cases hc : q.value.val ≤ inv.on_hand.val - heldQuantity (inventory_spec.records inv.reservations)
      · obtain ⟨v, hv1, hvv⟩ := push_ok inv.reservations
          ({ order_id := o, quantity := q, status := .Held } : order_saga_aggregates.inventory.Reservation) hlen
        have hc' : q.value ≤ inventory_spec.i64 (inv.on_hand.val - heldQuantity (inventory_spec.records inv.reservations)) := by
          rw [IScalar.le_equiv, hsv]; exact hc
        simp only [inventory_spec.records] at hsub hheld hc hc' hav h1 hsv
        simp [hq, hq', hheld, hsub, hc, hc', hav, hsv, available, hv1, WP.spec_ok, inventory_spec.ofRust, inventory_spec.records, hvv,
          inventory_spec.recordOf, inventory_spec.statusOf, inventory_spec.eventTo, i64_val,
          alloc.string.String.Insts.CoreCloneClone.clone]
      · obtain ⟨v, hv1, hvv⟩ := push_ok inv.reservations
          ({ order_id := o, quantity := q, status := .Rejected } : order_saga_aggregates.inventory.Reservation) hlen
        have hc' : ¬ q.value ≤ inventory_spec.i64 (inv.on_hand.val - heldQuantity (inventory_spec.records inv.reservations)) := by
          rw [IScalar.le_equiv, hsv]; exact hc
        simp only [inventory_spec.records] at hsub hheld hc hc' hav h1 hsv
        simp [hq, hq', hheld, hsub, hc, hc', hav, hsv, available, hv1, WP.spec_ok, inventory_spec.ofRust, inventory_spec.records, hvv,
          inventory_spec.recordOf, inventory_spec.statusOf, inventory_spec.eventTo, i64_val,
          alloc.string.String.Insts.CoreCloneClone.clone]

theorem order_saga_aggregates.inventory.release.proof.spec :
    order_saga_aggregates.inventory.release.obligation.spec := by
  intro inv o h
  simp only [inventory_spec.valid_release, inventory_spec.valid, Bool.and_eq_true, decide_eq_true_eq] at h
  obtain ⟨-, hlen⟩ := h
  unfold order_saga_aggregates.inventory.release
  rw [order_saga_aggregates.inventory.find.proof.refines]
  simp only [bind_tc_ok, inventory_spec.release_as_spec, OrderSaga.Inventory.release, inventory_spec.find]
  have hF : findReservation (inventory_spec.ofRust inv).reservations o.value =
      (inv.reservations.val.find? (·.order_id.value == o.value)).map inventory_spec.recordOf := find_records inv.reservations o
  cases hf : inv.reservations.val.find? (·.order_id.value == o.value) with
  | none =>
    rw [hf] at hF
    simp [hF, WP.spec_ok]
  | some r =>
    have hro : r.order_id.value = o.value := by simpa using List.find?_some hf
    rw [hf] at hF
    simp only [hF]
    obtain ⟨v, hv, hvv⟩ := release_records_ok inv.reservations o hlen
    rcases r with ⟨⟨ro⟩, rq, st⟩
    rcases o with ⟨ov⟩
    simp only at hro; subst hro
    cases st <;> simp [hv, WP.spec_ok, alloc.string.String.Insts.CoreCloneClone.clone, inventory_spec.recordOf,
      inventory_spec.statusOf, inventory_spec.eventTo, inventory_spec.ofRust, inventory_spec.records, hvv,
      records_release]
    all_goals
      intro a _
      rcases a with ⟨⟨ao⟩, aq, ast⟩
      by_cases h : ao = ro <;> cases ast <;> simp [inventory_spec.releaseRecordR, releaseRecord, h]

theorem order_saga_aggregates.inventory.reserve.proof.inv_inv_001 :
    order_saga_aggregates.inventory.reserve.obligation.inv_inv_001 := by
  intro inv o q h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_reserve, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.reserve.proof.spec inv o q h) ?_
  intro res hres
  simp only [inventory_spec.reserve_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.reserve_001, hres.1]
  exact inv_inv_001_of_Inv (reserve_inv _ _ _ hinv)

theorem order_saga_aggregates.inventory.reserve.proof.inv_inv_002 :
    order_saga_aggregates.inventory.reserve.obligation.inv_inv_002 := by
  intro inv o q h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_reserve, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.reserve.proof.spec inv o q h) ?_
  intro res hres
  simp only [inventory_spec.reserve_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.reserve_002, hres.1]
  exact inv_inv_002_of_Inv (reserve_inv _ _ _ hinv)

theorem order_saga_aggregates.inventory.reserve.proof.inv_inv_003 :
    order_saga_aggregates.inventory.reserve.obligation.inv_inv_003 := by
  intro inv o q h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_reserve, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.reserve.proof.spec inv o q h) ?_
  intro res hres
  simp only [inventory_spec.reserve_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.reserve_003, hres.1]
  exact inv_inv_003_of_Inv (reserve_inv _ _ _ hinv)

theorem order_saga_aggregates.inventory.release.proof.inv_inv_001 :
    order_saga_aggregates.inventory.release.obligation.inv_inv_001 := by
  intro inv o h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_release, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.release.proof.spec inv o h) ?_
  intro res hres
  simp only [inventory_spec.release_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.release_001, hres.1]
  exact inv_inv_001_of_Inv (release_inv _ _ hinv)

theorem order_saga_aggregates.inventory.release.proof.inv_inv_002 :
    order_saga_aggregates.inventory.release.obligation.inv_inv_002 := by
  intro inv o h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_release, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.release.proof.spec inv o h) ?_
  intro res hres
  simp only [inventory_spec.release_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.release_002, hres.1]
  exact inv_inv_002_of_Inv (release_inv _ _ hinv)

theorem order_saga_aggregates.inventory.release.proof.inv_inv_003 :
    order_saga_aggregates.inventory.release.obligation.inv_inv_003 := by
  intro inv o h
  have hinv : Inv (inventory_spec.ofRust inv) = true := by
    simp only [inventory_spec.valid_release, inventory_spec.valid, Bool.and_eq_true] at h; exact h.1
  refine WP.spec_mono (order_saga_aggregates.inventory.release.proof.spec inv o h) ?_
  intro res hres
  simp only [inventory_spec.release_as_spec, Bool.and_eq_true, decide_eq_true_eq] at hres
  simp only [inventory_spec.release_003, hres.1]
  exact inv_inv_003_of_Inv (release_inv _ _ hinv)
