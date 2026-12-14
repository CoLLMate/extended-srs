import OrderSaga.Inventory

/-! Every behaviour of the Inventory aggregate keeps INV-INV-001 to INV-INV-003. -/

namespace OrderSaga.Inventory

variable {Id : Type} [DecidableEq Id]

omit [DecidableEq Id] in
theorem foldl_held (rs : List (Reservation Id)) (a : Int) :
    rs.foldl (fun acc r => if r.status = .held then acc + r.quantity else acc) a =
      a + rs.foldl (fun acc r => if r.status = .held then acc + r.quantity else acc) 0 := by
  induction rs generalizing a with
  | nil => simp
  | cons r rs ih =>
    simp only [List.foldl_cons]
    rw [ih, ih (if r.status = .held then 0 + r.quantity else 0)]
    split <;> omega

omit [DecidableEq Id] in
theorem heldQuantity_cons (r : Reservation Id) (rs : List (Reservation Id)) :
    heldQuantity (r :: rs) = (if r.status = .held then r.quantity else 0) + heldQuantity rs := by
  unfold heldQuantity
  simp only [List.foldl_cons]
  rw [foldl_held]
  split <;> omega

omit [DecidableEq Id] in
theorem heldQuantity_append (rs : List (Reservation Id)) (r : Reservation Id) :
    heldQuantity (rs ++ [r]) = heldQuantity rs + (if r.status = .held then r.quantity else 0) := by
  unfold heldQuantity
  simp only [List.foldl_append, List.foldl_cons, List.foldl_nil]
  rw [foldl_held]
  split <;> omega

omit [DecidableEq Id] in
/-- With non-negative quantities the held quantity is non-negative; a loop that sums it from the left
therefore never exceeds the total, which fixed-width hosts use against overflow. -/
theorem heldQuantity_nonneg (rs : List (Reservation Id)) (h : ∀ r ∈ rs, 0 ≤ r.quantity) :
    0 ≤ heldQuantity rs := by
  induction rs with
  | nil => simp [heldQuantity]
  | cons r rs ih =>
    rw [heldQuantity_cons]
    have := ih (fun x hx => h x (by simp [hx]))
    have := h r (by simp)
    split <;> omega

theorem heldQuantity_map_release (orderId : Id) (rs : List (Reservation Id))
    (h : ∀ r ∈ rs, 0 ≤ r.quantity) : heldQuantity (rs.map (releaseRecord orderId)) ≤ heldQuantity rs := by
  induction rs with
  | nil => simp [heldQuantity]
  | cons r rs ih =>
    simp only [List.map_cons, heldQuantity_cons]
    have hr := h r (by simp)
    have := ih (fun x hx => h x (by simp [hx]))
    have key : (if (releaseRecord orderId r).status = .held then (releaseRecord orderId r).quantity else 0) ≤
        (if r.status = .held then r.quantity else 0) := by
      unfold releaseRecord; split <;> simp_all <;> split <;> omega
    omega

theorem Inv_iff (inv : Inventory Id) :
    Inv inv = true ↔ heldQuantity inv.reservations ≤ inv.onHand ∧ (inv.reservations.map (·.orderId)).Nodup ∧
      0 ≤ inv.onHand ∧ ∀ r ∈ inv.reservations, 1 ≤ r.quantity := by
  simp [Inv, inv_inv_001, inv_inv_002, inv_inv_003, and_assoc]

theorem reserve_inv (inv : Inventory Id) (orderId : Id) (quantity : Int) (h : Inv inv = true) :
    Inv (reserve inv orderId quantity).1 = true := by
  rw [Inv_iff] at h
  obtain ⟨h1, h2, h3, h4⟩ := h
  unfold reserve
  split
  · exact (Inv_iff _).mpr ⟨h1, h2, h3, h4⟩
  · rename_i hf
    have hnot : orderId ∉ inv.reservations.map (·.orderId) := by
      simp only [findReservation, List.find?_eq_none, decide_eq_true_eq] at hf
      simp only [List.mem_map, not_exists, not_and]
      intro r hr heq; exact hf r hr heq
    split
    · exact (Inv_iff _).mpr ⟨h1, h2, h3, h4⟩
    · rename_i hq
      split
      · rename_i ha
        unfold available at ha
        refine (Inv_iff _).mpr ⟨?_, ?_, h3, ?_⟩
        · simp only [heldQuantity_append]; simp; omega
        · simp only [List.map_append, List.map_cons, List.map_nil]
          exact List.nodup_append.mpr ⟨h2, by simp, by simp; intro a ha' heq; exact hnot (heq ▸ List.mem_map_of_mem ha')⟩
        · intro r hr; simp at hr; rcases hr with hr | hr
          · exact h4 r hr
          · subst hr; simp; omega
      · refine (Inv_iff _).mpr ⟨?_, ?_, h3, ?_⟩
        · simp only [heldQuantity_append]; simp; omega
        · simp only [List.map_append, List.map_cons, List.map_nil]
          exact List.nodup_append.mpr ⟨h2, by simp, by simp; intro a ha' heq; exact hnot (heq ▸ List.mem_map_of_mem ha')⟩
        · intro r hr; simp at hr; rcases hr with hr | hr
          · exact h4 r hr
          · subst hr; simp; omega

theorem map_orderId_releaseRecord (orderId : Id) (rs : List (Reservation Id)) :
    (rs.map (releaseRecord orderId)).map (·.orderId) = rs.map (·.orderId) := by
  induction rs with
  | nil => rfl
  | cons r rs ih => simp only [List.map_cons, ih]; unfold releaseRecord; split <;> rfl

theorem release_inv (inv : Inventory Id) (orderId : Id) (h : Inv inv = true) :
    Inv (release inv orderId).1 = true := by
  rw [Inv_iff] at h
  obtain ⟨h1, h2, h3, h4⟩ := h
  unfold release
  split
  · split
    · exact (Inv_iff _).mpr ⟨h1, h2, h3, h4⟩
    · refine (Inv_iff _).mpr ⟨?_, ?_, h3, ?_⟩
      · have := heldQuantity_map_release orderId inv.reservations (fun r hr => by have := h4 r hr; omega)
        simp only; omega
      · simp only; rw [map_orderId_releaseRecord]; exact h2
      · intro r hr
        simp only [List.mem_map] at hr
        obtain ⟨x, hx, rfl⟩ := hr
        unfold releaseRecord; split <;> exact h4 x hx
  · exact (Inv_iff _).mpr ⟨h1, h2, h3, h4⟩

theorem inv_inv_001_of_Inv {inv : Inventory Id} (h : Inv inv = true) : inv_inv_001 inv = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.1.1

theorem inv_inv_002_of_Inv {inv : Inventory Id} (h : Inv inv = true) : inv_inv_002 inv = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.1.2

theorem inv_inv_003_of_Inv {inv : Inventory Id} (h : Inv inv = true) : inv_inv_003 inv = true := by
  simp only [Inv, Bool.and_eq_true] at h; exact h.2

end OrderSaga.Inventory
