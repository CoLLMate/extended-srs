/-! The `Quantity` Domain Primitive of `srs.md` (domain-model, value object `Quantity`).

`srs.md` specifies:
- `value: integer`
- validation: `value ≥ 1`
- equality: equal when `value` is equal

`Quantity` is a dedicated structure so callers cannot pass an arbitrary unvalidated integer where a
positive quantity is expected. `mk?` is the smart constructor that enforces `1 ≤ value`. -/

namespace OrderSaga

/-- The `Quantity` Domain Primitive: a positive integer (`≥ 1`). -/
structure Quantity where
  value : Int
  deriving DecidableEq, Repr, Inhabited

namespace Quantity

/-- Validity predicate for `Quantity`: the underlying integer is at least 1. -/
def valid (q : Quantity) : Prop := 1 ≤ q.value

/-- Decidable Boolean form of `valid`. -/
def isValid (q : Quantity) : Bool := decide (1 ≤ q.value)

/-- Smart constructor: rejects integers below 1 with `none`. -/
def mk? (n : Int) : Option Quantity :=
  if n < 1 then none else some ⟨n⟩

theorem mk?_valid {n : Int} {q : Quantity} (h : mk? n = some q) : valid q := by
  unfold mk? at h
  split at h
  · contradiction
  · cases h
    simp only [valid]
    omega

theorem mk?_isValid {n : Int} {q : Quantity} (h : mk? n = some q) : isValid q = true := by
  have hv : 1 ≤ q.value := mk?_valid h
  simp [isValid, hv]

theorem mk?_none_iff {n : Int} : mk? n = none ↔ n < 1 := by
  unfold mk?
  split <;> simp_all

theorem mk?_some_iff {n : Int} {q : Quantity} : mk? n = some q ↔ 1 ≤ n ∧ q = ⟨n⟩ := by
  unfold mk?
  split
  · constructor
    · intro h; contradiction
    · intro ⟨h1, _⟩; omega
  · constructor
    · intro h; cases h; exact ⟨by omega, rfl⟩
    · intro ⟨_, hq⟩; subst hq; rfl

theorem ext_iff {a b : Quantity} : a = b ↔ a.value = b.value := by
  cases a; cases b; simp

end Quantity

end OrderSaga
