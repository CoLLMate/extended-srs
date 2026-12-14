import LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f696e76656e746f7279
import OrderSaga.InventoryProofs

/-! The Go functions of `inventory/inventory.go` compute `OrderSaga.Inventory` on every valid inventory.

The records are three parallel slices. Each loop of the model is a `forIn` over `List.zipIdx` in Go's `Except`
monad; `forIn_yield` turns a loop that only accumulates into a fold, and `forIn_find` a loop that returns at the
first match into `List.find?`. An index below 2^62 fits an int64, so the model's bounds checks and `Go.index`
read the arrays as Lean does. -/

set_option linter.unusedSimpArgs false

open OrderSaga.Inventory LeanGoEmbed.B6578616d706c652e636f6d2f6f72646572736167612f696e76656e746f7279

namespace LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f696e76656e746f7279

/-! ### Loops -/

theorem forIn_yield {α β ε : Type} (l : List α) (init : β) (body : α → β → Except ε (ForInStep β)) (g : α → β → β)
    (h : ∀ q ∈ l, ∀ b, body q b = .ok (.yield (g q b))) :
    forIn l init body = .ok (l.foldl (fun b q => g q b) init) := by
  induction l generalizing init with
  | nil => rfl
  | cons a l ih =>
    rw [List.forIn_cons, h a (by simp)]
    exact ih _ (fun q hq b => h q (by simp [hq]) b)

theorem forIn_find {α ρ ε : Type} (l : List α) (body : α → Option ρ × Unit → Except ε (ForInStep (Option ρ × Unit)))
    (p : α → Bool) (g : α → ρ)
    (h : ∀ q ∈ l, body q (none, ()) = if p q then .ok (.done (some (g q), ())) else .ok (.yield (none, ()))) :
    forIn l (none, ()) body = .ok ((l.find? p).map g, ()) := by
  induction l with
  | nil => rfl
  | cons a l ih =>
    rw [List.forIn_cons, h a (by simp)]
    by_cases hp : p a
    · simp [hp]; rfl
    · simp only [hp, Bool.false_eq_true, ite_false, List.find?_cons]
      exact ih (fun q hq => h q (by simp [hq]))

/-! ### Indices -/

theorem ofNat_lt_arrayLen {α : Type} (xs : Array α) (i : Nat) (hi : i < 2^62) (hs : xs.size < 2^62) :
    decide (Int64.ofNat i < Go.arrayLen xs) = decide (i < xs.size) := by
  simp only [Go.arrayLen, Int64.lt_iff_toInt_lt, Int64.toInt_ofNat_of_lt (by omega : i < 2^63),
    Int64.toInt_ofNat_of_lt (by omega : xs.size < 2^63)]
  simp

theorem index_ofNat {α : Type} (xs : Array α) (i : Nat) (hi : i < 2^62) (h : i < xs.size) :
    Go.index xs (Int64.ofNat i).toInt = .ok xs[i] := by
  simp [Go.index, Int64.toInt_ofNat_of_lt (by omega : i < 2^63), h]

theorem andThen_index (xs : Array Int64) (i : Nat) (c : Int64) (hi : i < 2^62) (hs : xs.size < 2^62) :
    (Go.andThen (decide (Int64.ofNat i < Go.arrayLen xs)) fun _ => do
        let v ← Go.index xs (Int64.ofNat i).toInt
        pure (v == c)) = .ok (decide (∃ h : i < xs.size, xs[i] = c)) := by
  rw [ofNat_lt_arrayLen xs i hi hs]
  by_cases h : i < xs.size
  · simp only [Go.andThen, h, decide_true, ite_true, index_ofNat xs i hi h]
    show Except.ok (xs[i] == c) = _
    congr 1
  · simp only [Go.andThen, h, decide_false]
    show Except.ok false = _
    simp [h]

theorem andThen_index' (xs : Array String) (i : Nat) (c : String) (hi : i < 2^62) (hs : xs.size < 2^62) :
    (Go.andThen (decide (Int64.ofNat i < Go.arrayLen xs)) fun _ => do
        let v ← Go.index xs (Int64.ofNat i).toInt
        pure (v == c)) = .ok (decide (∃ h : i < xs.size, xs[i] = c)) := by
  rw [ofNat_lt_arrayLen xs i hi hs]
  by_cases h : i < xs.size
  · simp only [Go.andThen, h, decide_true, ite_true, index_ofNat xs i hi h]
    show Except.ok (xs[i] == c) = _
    congr 1
  · simp only [Go.andThen, h, decide_false]
    show Except.ok false = _
    simp [h]

/-! ### PushString, PushInt -/

theorem PushString.proof.spec : PushString.obligation.spec := by
  intro xs x; simp [PushString, pushStringAsSpec, Id.run]; rfl

theorem PushInt.proof.spec : PushInt.obligation.spec := by
  intro xs x; simp [PushInt, pushIntAsSpec, Id.run]; rfl

/-! ### HeldQuantity -/

theorem heldSum_nil_right (qs : List Int64) : heldSum qs [] = 0 := by cases qs <;> rfl

/-- The loop's fold over the suffix from `k`. -/
theorem held_foldl (ss : Array Int64) (l : List Int64) (k : Nat) (hk : k + l.length ≤ 2^62)
    (acc : Int64) :
    (l.zipIdx k).foldl (fun b q => if decide (∃ h : q.2 < ss.size, ss[q.2] = 0) = true then b + q.1 else b) acc =
      acc + Int64.ofInt (heldSum l (ss.toList.drop k)) := by
  induction l generalizing k acc with
  | nil => simp [heldSum]
  | cons q l ih =>
    simp only [List.zipIdx_cons, List.foldl_cons, List.length_cons] at hk ⊢
    rw [ih (k + 1) (by omega)]
    by_cases hkl : k < ss.size
    · rw [List.drop_eq_getElem_cons (i := k) (l := ss.toList) (by simpa using hkl)]
      simp only [heldSum, Array.getElem_toList]
      by_cases h0 : ss[k] = 0
      · simp [hkl, h0, Int64.ofInt_add, Int64.ofInt_toInt, Int64.add_assoc]
      · simp [hkl, h0]
    · have : ss.toList.drop k = [] := by simp; omega
      have h1 : ss.toList.drop (k + 1) = [] := by simp; omega
      simp [hkl, this, h1, heldSum_nil_right, heldSum]

theorem HeldQuantity_eq (qs ss : Array Int64) (hq : qs.size < 2^62) (hs : ss.size < 2^62) :
    HeldQuantity qs ss = .ok (Int64.ofInt (heldSum qs.toList ss.toList)) := by
  unfold HeldQuantity
  simp only []
  rw [forIn_yield _ _ _ (fun q b => if decide (∃ h : q.2 < ss.size, ss[q.2] = 0) = true then b + q.1 else b)]
  · rw [held_foldl ss _ 0 (by simp; omega)]
    simp
  · rintro ⟨x, i⟩ hq' b
    have hi := (List.mem_zipIdx hq').2.1
    simp only [Array.length_toList] at hi
    simp only [andThen_index ss i 0 (by omega) hs]
    by_cases hc : decide (∃ h : i < ss.size, ss[i] = 0) = true <;> simp only [hc] <;> rfl

theorem HeldQuantity.proof.spec : HeldQuantity.obligation.spec := by
  intro qs ss r h
  simp only [heldQuantityAsSpec, Bool.or_eq_true, Bool.not_eq_true', Bool.and_eq_false_iff, decide_eq_false_iff_not,
    decide_eq_true_eq]
  by_cases hq : qs.size < 2^62
  · by_cases hs : ss.size < 2^62
    · rw [HeldQuantity_eq qs ss hq hs] at h
      cases h
      by_cases h1 : -2^63 ≤ heldSum qs.toList ss.toList
      · by_cases h2 : heldSum qs.toList ss.toList < 2^63
        · right; exact Int64.toInt_ofInt_of_le h1 h2
        · left; right; exact h2
      · left; left; right; exact h1
    · left; left; left; right; exact hs
  · left; left; left; left; exact hq

/-! ### ReleaseStatuses -/

/-- The status codes `ReleaseStatuses` builds. -/
def releasedStatuses (ids : Array String) (ss : Array Int64) (o : String) : Array Int64 :=
  ((ids.toList.zip ss.toList).map (releaseCode o)).toArray

theorem foldl_push {α β : Type} (l : List α) (f : α → β) (acc : Array β) :
    l.foldl (fun b q => b.push (f q)) acc = (acc.toList ++ l.map f).toArray := by
  induction l generalizing acc with
  | nil => simp
  | cons a l ih => simp [ih]

theorem ReleaseStatuses_eq (ids : Array String) (ss : Array Int64) (o : String) (hl : ids.size = ss.size)
    (hs : ss.size < 2^62) : ReleaseStatuses ids ss o = .ok (releasedStatuses ids ss o) := by
  unfold ReleaseStatuses
  simp only []
  rw [forIn_yield _ _ _ (fun q b => b.push (if decide (∃ h : q.2 < ids.size, ids[q.2] = o) && q.1 == 0 then 2 else q.1))]
  · rw [foldl_push _ (fun (q : Int64 × Nat) => if (decide (∃ h : q.2 < ids.size, ids[q.2] = o) && q.1 == 0) = true then 2 else q.1)]
    show Except.ok _ = Except.ok _
    congr 1
    simp only [releasedStatuses, List.nil_append, Array.toList_empty]
    congr 1
    apply List.ext_getElem
    · simp [hl]
    · intro i h1 h2
      simp only [List.getElem_map, List.getElem_zipIdx, List.getElem_zip, releaseCode, Array.getElem_toList]
      simp only [List.length_map, List.length_zipIdx, Array.length_toList] at h1
      have hi : i < ids.size := by omega
      simp [hi]
  · rintro ⟨x, i⟩ hq b
    have hi := (List.mem_zipIdx hq).2.1
    simp only [Array.length_toList] at hi
    simp only [andThen_index' ids i o (by omega) (by omega)]
    by_cases hc : (decide (∃ h : i < ids.size, ids[i] = o) && x == 0) = true <;>
      simp only [Bind.bind, Except.bind, hc, ite_true, ite_false, Bool.false_eq_true] <;> rfl

theorem ReleaseStatuses.proof.spec : ReleaseStatuses.obligation.spec := by
  intro ids ss o r h
  simp only [releaseStatusesAsSpec, Bool.or_eq_true, Bool.not_eq_true', Bool.and_eq_false_iff, beq_eq_false_iff_ne,
    decide_eq_false_iff_not, ne_eq, beq_iff_eq]
  by_cases hl : ids.size = ss.size
  · by_cases hs : ss.size < 2^62
    · rw [ReleaseStatuses_eq ids ss o hl hs] at h
      cases h
      right; simp [releasedStatuses]
    · left; right; exact hs
  · left; left; exact hl

/-! ### The records of the slices -/

/-- The record at index `q.2` of the slices, for the order ID `q.1`. -/
def recAt (qs ss : Array Int64) (q : String × Nat) : Reservation String :=
  { orderId := q.1, quantity := qs[q.2]!.toInt, status := statusOf ss[q.2]! }

theorem records_eq (ids : Array String) (qs ss : Array Int64) (h1 : ids.size = qs.size) (h2 : qs.size = ss.size) :
    recordsOf ids.toList qs.toList ss.toList = ids.toList.zipIdx.map (recAt qs ss) := by
  apply List.ext_getElem
  · simp [recordsOf, h1, h2]
  · intro i hi1 hi2
    simp only [List.length_map, List.length_zipIdx, Array.length_toList] at hi2
    simp [recordsOf, recAt, List.getElem_zipIdx, h1, h2, hi2, getElem!_pos qs i (by omega),
      getElem!_pos ss i (by omega)]

theorem find_records (ids : Array String) (qs ss : Array Int64) (h1 : ids.size = qs.size) (h2 : qs.size = ss.size)
    (o : String) :
    findReservation (recordsOf ids.toList qs.toList ss.toList) o =
      (ids.toList.zipIdx.find? (fun q => q.1 == o)).map (recAt qs ss) := by
  rw [records_eq ids qs ss h1 h2, findReservation, List.find?_map]
  congr 2

theorem heldSum_records (ids : List String) (qs ss : List Int64) (h1 : ids.length = qs.length)
    (h2 : qs.length = ss.length) : heldSum qs ss = heldQuantity (recordsOf ids qs ss) := by
  induction qs generalizing ids ss with
  | nil => cases ids <;> cases ss <;> simp_all [heldSum, recordsOf, heldQuantity]
  | cons q qs ih =>
    cases ids with
    | nil => simp at h1
    | cons x ids =>
      cases ss with
      | nil => simp at h2
      | cons c ss =>
        simp only [List.length_cons, Nat.add_right_cancel_iff] at h1 h2
        have : recordsOf (x :: ids) (q :: qs) (c :: ss) =
            { orderId := x, quantity := q.toInt, status := statusOf c } :: recordsOf ids qs ss := rfl
        rw [this, heldQuantity_cons, ← ih ids ss h1 h2]
        simp only [heldSum, statusOf]
        by_cases hc : c = 0
        · simp [hc]
        · by_cases hc1 : c = 1 <;> simp [hc, hc1]

theorem recordsOf_push (ids : Array String) (qs ss : Array Int64) (h1 : ids.size = qs.size) (h2 : qs.size = ss.size)
    (o : String) (q c : Int64) :
    recordsOf (ids.push o).toList (qs.push q).toList (ss.push c).toList =
      recordsOf ids.toList qs.toList ss.toList ++ [{ orderId := o, quantity := q.toInt, status := statusOf c }] := by
  simp only [recordsOf, Array.toList_push]
  rw [List.zip_append (by simp [h2]), List.zip_append (by simp [h1, h2])]
  simp

theorem valid_iff (inv : InventoryGo) :
    valid inv = true ↔ inv.orderIds.size = inv.quantities.size ∧ inv.quantities.size = inv.statuses.size ∧
      inv.statuses.size < 2^62 ∧ Inv (ofGo inv) = true := by
  simp [valid, and_assoc]

theorem statusOf_zero : statusOf 0 = .held := rfl
theorem statusOf_one : statusOf 1 = .rejected := rfl

theorem PushString_eq (xs : Array String) (x : String) : PushString xs x = xs.push x := by
  simp [PushString, Id.run]; rfl

theorem PushInt_eq (xs : Array Int64) (x : Int64) : PushInt xs x = xs.push x := by
  simp [PushInt, Id.run]; rfl

/-! ### NewOrderId -/

theorem NewOrderId.proof.refines : NewOrderId.obligation.refines := by
  intro s
  simp only [NewOrderId, newOrderIdSpec, OrderSaga.OrderId.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewOrderId.proof.valid : NewOrderId.obligation.valid := by
  intro s
  rw [NewOrderId.proof.refines]
  simp only [newOrderIdValid, newOrderIdSpec]
  cases h : OrderSaga.OrderId.mk? s with
  | none => rfl
  | some id =>
    simp [OrderSaga.OrderId.mk?_isValid h]

theorem NewSku.proof.refines : NewSku.obligation.refines := by
  intro s
  simp only [NewSku, newSkuSpec, OrderSaga.Sku.mk?, Id.run]
  by_cases h : s = ""
  · simp [h]; rfl
  · simp [h]; rfl

theorem NewSku.proof.valid : NewSku.obligation.valid := by
  intro s
  rw [NewSku.proof.refines]
  simp only [newSkuValid, newSkuSpec]
  cases h : OrderSaga.Sku.mk? s with
  | none => rfl
  | some sku =>
    simp [OrderSaga.Sku.mk?_isValid h]

theorem NewQuantity.proof.refines : NewQuantity.obligation.refines := by
  intro n
  simp only [NewQuantity, newQuantitySpec, OrderSaga.Quantity.mk?, Id.run]
  by_cases h : n < 1
  · have : n.toInt < 1 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this]; rfl
  · have : ¬ n.toInt < 1 := by rw [Int64.lt_iff_toInt_lt] at h; simpa using h
    simp [h, this, Int64.ofInt_toInt]; rfl

theorem NewQuantity.proof.valid : NewQuantity.obligation.valid := by
  intro n
  rw [NewQuantity.proof.refines]
  simp only [newQuantityValid, newQuantitySpec]
  cases h : OrderSaga.Quantity.mk? n.toInt with
  | none => rfl
  | some q =>
    have hv := OrderSaga.Quantity.mk?_valid h
    have hq : q.value = n.toInt := by
      have := (OrderSaga.Quantity.mk?_some_iff.1 h).2
      cases this; rfl
    simp only [OrderSaga.Quantity.valid, hq] at hv
    simp [hq, Int64.toInt_ofInt_of_le (Int64.le_toInt n) (Int64.toInt_lt n),
      OrderSaga.Quantity.isValid, hv]

/-! ### Reserve -/

theorem Reserve.proof.spec : Reserve.obligation.spec := by
  intro inv o q r h
  simp only [reserveAsSpec, Bool.or_eq_true, Bool.not_eq_true']
  cases hv : valid inv
  · left; rfl
  right
  obtain ⟨h1, h2, hs, hinv⟩ := (valid_iff inv).1 hv
  have hfind := find_records inv.orderIds inv.quantities inv.statuses h1 h2 o.value
  unfold Reserve at h
  simp only [] at h
  rw [forIn_find _ _ (fun q => q.1 == o.value)
    (fun q => (inv, eventToGo (some (recordedResult inv.sku.value (recAt inv.quantities inv.statuses q)))))] at h
  · cases hf : (inv.orderIds.toList.zipIdx.find? fun q => q.1 == o.value) with
    | some p =>
      rw [hf] at h hfind
      simp only [Option.map_some] at h hfind
      cases h
      simp [reserve, ofGo, hfind]
    | none =>
      rw [hf] at h hfind
      simp only [Option.map_none] at h hfind
      have hheld := HeldQuantity_eq inv.quantities inv.statuses (by omega) hs
      have hsum := heldSum_records inv.orderIds.toList inv.quantities.toList inv.statuses.toList
        (by simp [h1]) (by simp [h2])
      rw [OrderSaga.Inventory.Inv_iff] at hinv
      obtain ⟨hI1, -, -, hI4⟩ := hinv
      simp only [ofGo] at hI1 hI4
      have hnn := heldQuantity_nonneg _ (fun r hr => by have := hI4 r hr; omega)
      generalize hH : heldQuantity (recordsOf inv.orderIds.toList inv.quantities.toList inv.statuses.toList) = H
        at hI1 hnn hsum
      have hon := Int64.toInt_lt inv.onHand
      have hsub : (inv.onHand - Int64.ofInt H).toInt = inv.onHand.toInt - H := by
        rw [← Int64.ofInt_toInt inv.onHand, ← Int64.ofInt_sub, Int64.ofInt_toInt]
        exact Int64.toInt_ofInt_of_le (by omega) (by omega)
      have hdec : decide (q.value ≤ inv.onHand - Int64.ofInt H) = decide (q.value.toInt ≤ inv.onHand.toInt - H) := by
        simp only [decide_eq_decide]; rw [Int64.le_iff_toInt_le, hsub]
      have hlt : decide (q.value < 1) = decide (q.value.toInt < 1) := by
        simp only [decide_eq_decide]; rw [Int64.lt_iff_toInt_lt]; rfl
      rw [hheld, hsum] at h
      simp only [Bind.bind, Except.bind, hlt, hdec] at h
      simp only [reserve, ofGo, available, hfind, hH]
      have hp := recordsOf_push inv.orderIds inv.quantities inv.statuses h1 h2 o.value q.value
      by_cases hq1 : q.value.toInt < 1
      · simp only [hq1, decide_true, ite_true] at h ⊢
        cases h
        simp [eventToGo, noEvent]
      · by_cases hq2 : q.value.toInt ≤ inv.onHand.toInt - H
        · simp only [hq1, hq2, decide_true, decide_false, ite_true, ite_false, Bool.false_eq_true] at h ⊢
          cases h
          simp only [PushString_eq, PushInt_eq, hp 0, statusOf_zero]
          simp [eventToGo, Int64.ofInt_toInt]
        · simp only [hq1, hq2, decide_false, ite_false, Bool.false_eq_true] at h ⊢
          cases h
          simp only [PushString_eq, PushInt_eq, hp 1, statusOf_one]
          simp [eventToGo]
  · rintro ⟨x, i⟩ hq
    have hi := (List.mem_zipIdx hq).2.1
    simp only [Array.length_toList, Nat.zero_add] at hi
    have his : i < inv.statuses.size := by omega
    have hiq : i < inv.quantities.size := by omega
    by_cases hx : (x == o.value) = true
    · simp only [hx, ite_true]
      rw [andThen_index inv.statuses i 1 (by omega) hs]
      by_cases h1' : inv.statuses[i] = 1
      · simp only [his, h1', exists_const, decide_true, Bind.bind, Except.bind, ite_true]
        simp [recAt, getElem!_pos inv.statuses i his, h1', statusOf_one, recordedResult, eventToGo]
        rfl
      · rw [ofNat_lt_arrayLen inv.quantities i (by omega) (by omega)]
        simp only [his, h1', exists_const, decide_false, Bind.bind, Except.bind, hiq, decide_true, ite_true,
          Bool.false_eq_true, ite_false, index_ofNat inv.quantities i (by omega) hiq]
        have hst : statusOf inv.statuses[i] ≠ .rejected := by
          simp only [statusOf]; split
          · simp
          · simp [h1']
        simp only [recAt, getElem!_pos inv.statuses i his, getElem!_pos inv.quantities i hiq]
        revert hst
        generalize statusOf inv.statuses[i] = st
        intro hst
        cases st <;> simp_all [recordedResult, eventToGo, Int64.ofInt_toInt] <;> rfl
    · simp only [hx]; rfl


/-! ### Release -/

theorem records_release (ids : Array String) (qs ss : Array Int64) (h1 : ids.size = qs.size) (h2 : qs.size = ss.size)
    (o : String) :
    recordsOf ids.toList qs.toList (releasedStatuses ids ss o).toList =
      (recordsOf ids.toList qs.toList ss.toList).map (releaseRecord o) := by
  apply List.ext_getElem
  · simp [recordsOf, releasedStatuses, h1, h2]
  · intro i hi1 hi2
    simp only [List.length_map, recordsOf, List.length_zip, Array.length_toList] at hi2
    simp only [recordsOf, releasedStatuses, List.getElem_map, List.getElem_zip, Array.getElem_toList,
      List.toList_toArray, releaseCode, releaseRecord]
    by_cases ho : ids[i] = o
    · by_cases h0 : ss[i] = 0
      · simp [ho, h0, statusOf]
      · have : statusOf ss[i] ≠ .held := by simp [statusOf, h0]; split <;> simp
        simp [ho, h0, this]
    · simp [ho]

theorem Release.proof.spec : Release.obligation.spec := by
  intro inv o r h
  simp only [releaseAsSpec, Bool.or_eq_true, Bool.not_eq_true']
  cases hv : valid inv
  · left; rfl
  right
  obtain ⟨h1, h2, hs, -⟩ := (valid_iff inv).1 hv
  have hfind := find_records inv.orderIds inv.quantities inv.statuses h1 h2 o.value
  have hrs := ReleaseStatuses_eq inv.orderIds inv.statuses o.value (by omega) hs
  let F : Reservation String → InventoryGo × EventGo := fun rec =>
    if rec.status = .rejected then (inv, noEvent)
    else ({ inv with statuses := releasedStatuses inv.orderIds inv.statuses o.value }, ⟨.stockReleased, inv.sku, o, ⟨0⟩⟩)
  unfold Release at h
  simp only [] at h
  rw [forIn_find _ _ (fun q => q.1 == o.value) (fun q => F (recAt inv.quantities inv.statuses q))] at h
  · cases hf : (inv.orderIds.toList.zipIdx.find? fun q => q.1 == o.value) with
    | some p =>
      rw [hf] at h hfind
      simp only [Option.map_some] at h hfind
      cases h
      simp only [release, ofGo, hfind, F]
      by_cases hr : (recAt inv.quantities inv.statuses p).status = .rejected
      · simp [hr, eventToGo, noEvent]
      · simp [hr, eventToGo, records_release _ _ _ h1 h2 o.value]
    | none =>
      rw [hf] at h hfind
      simp only [Option.map_none] at h hfind
      cases h
      simp [release, ofGo, hfind, eventToGo, noEvent]
  · rintro ⟨x, i⟩ hq
    have hi := (List.mem_zipIdx hq).2.1
    simp only [Array.length_toList, Nat.zero_add] at hi
    have his : i < inv.statuses.size := by omega
    by_cases hx : (x == o.value) = true
    · have hxo : x = o.value := beq_iff_eq.1 hx
      simp only [hx, ite_true]
      rw [andThen_index inv.statuses i 1 (by omega) hs]
      by_cases h1' : inv.statuses[i] = 1
      · simp only [his, h1', exists_const, decide_true, Bind.bind, Except.bind, ite_true]
        simp [F, recAt, getElem!_pos inv.statuses i his, h1', statusOf_one, noEvent]
        rfl
      · have hst : statusOf inv.statuses[i] ≠ .rejected := by
          simp only [statusOf]; split
          · simp
          · simp [h1']
        simp only [his, h1', exists_const, decide_false, Bind.bind, Except.bind, Bool.false_eq_true, ite_false, hrs]
        simp [F, recAt, getElem!_pos inv.statuses i his, hst]
        rfl
    · simp only [hx]; rfl


/-! ### INV-INV-001 to INV-INV-003: the next state is the spec's, which keeps them -/

theorem reserve_ofGo {inv : InventoryGo} {o : OrderId} {q : Quantity} {r : InventoryGo × EventGo}
    (h : Reserve inv o q = .ok r) (hv : valid inv = true) : Inv (ofGo r.1) = true := by
  have hs := Reserve.proof.spec inv o q r h
  simp only [reserveAsSpec, hv, Bool.not_true, Bool.false_or, Bool.and_eq_true, decide_eq_true_eq] at hs
  rw [hs.1]
  exact reserve_inv _ _ _ ((valid_iff inv).1 hv).2.2.2

theorem release_ofGo {inv : InventoryGo} {o : OrderId} {r : InventoryGo × EventGo}
    (h : Release inv o = .ok r) (hv : valid inv = true) : Inv (ofGo r.1) = true := by
  have hs := Release.proof.spec inv o r h
  simp only [releaseAsSpec, hv, Bool.not_true, Bool.false_or, Bool.and_eq_true, decide_eq_true_eq] at hs
  rw [hs.1]
  exact release_inv _ _ ((valid_iff inv).1 hv).2.2.2

macro "inv_by" lemma:ident lemmaInv:ident : tactic =>
  `(tactic| (
    intro inv o
    first
      | (intro q r h; simp only [reserveInvInv001, reserveInvInv002, reserveInvInv003, Bool.or_eq_true,
          Bool.not_eq_true']; cases hv : valid inv
         · left; rfl
         · right; exact $lemmaInv ($lemma h hv))
      | (intro r h; simp only [releaseInvInv001, releaseInvInv002, releaseInvInv003, Bool.or_eq_true,
          Bool.not_eq_true']; cases hv : valid inv
         · left; rfl
         · right; exact $lemmaInv ($lemma h hv))))

theorem Reserve.proof.inv_inv_001 : Reserve.obligation.inv_inv_001 := by inv_by reserve_ofGo inv_inv_001_of_Inv
theorem Reserve.proof.inv_inv_002 : Reserve.obligation.inv_inv_002 := by inv_by reserve_ofGo inv_inv_002_of_Inv
theorem Reserve.proof.inv_inv_003 : Reserve.obligation.inv_inv_003 := by inv_by reserve_ofGo inv_inv_003_of_Inv
theorem Release.proof.inv_inv_001 : Release.obligation.inv_inv_001 := by inv_by release_ofGo inv_inv_001_of_Inv
theorem Release.proof.inv_inv_002 : Release.obligation.inv_inv_002 := by inv_by release_ofGo inv_inv_002_of_Inv
theorem Release.proof.inv_inv_003 : Release.obligation.inv_inv_003 := by inv_by release_ofGo inv_inv_003_of_Inv

end LeanGoModel.B6578616d706c652e636f6d2f6f72646572736167612f696e76656e746f7279
