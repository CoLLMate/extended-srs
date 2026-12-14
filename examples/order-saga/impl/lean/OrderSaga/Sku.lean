/-! The `Sku` Domain Primitive of `srs.md` (domain-model, value object `Sku`).

`srs.md` specifies:
- `value: string`
- validation: non-empty (`value ≠ ""`)
- equality: equal when `value` is equal

`Sku` is a dedicated structure so callers cannot pass an arbitrary unvalidated string where a
product SKU is expected. `mk?` is the smart constructor that enforces non-emptiness. -/

namespace OrderSaga

/-- The `Sku` Domain Primitive: a non-empty product SKU. -/
structure Sku where
  value : String
  deriving DecidableEq, Repr, Inhabited

namespace Sku

/-- Validity predicate for `Sku`: the underlying string is non-empty. -/
def valid (s : Sku) : Prop := s.value ≠ ""

/-- Decidable Boolean form of `valid`. -/
def isValid (s : Sku) : Bool := decide (s.value ≠ "")

/-- Smart constructor: rejects the empty string with `none`. -/
def mk? (s : String) : Option Sku :=
  if s = "" then none else some ⟨s⟩

theorem mk?_valid {s : String} {sku : Sku} (h : mk? s = some sku) : valid sku := by
  unfold mk? at h
  split at h
  · contradiction
  · cases h
    simpa [valid]

theorem mk?_isValid {s : String} {sku : Sku} (h : mk? s = some sku) : isValid sku = true := by
  have hv : sku.value ≠ "" := mk?_valid h
  simp [isValid, hv]

theorem mk?_none_iff {s : String} : mk? s = none ↔ s = "" := by
  unfold mk?
  split <;> simp_all

theorem mk?_some_iff {s : String} {sku : Sku} : mk? s = some sku ↔ s ≠ "" ∧ sku = ⟨s⟩ := by
  unfold mk?
  split
  · simp_all
  · simp_all [eq_comm]

theorem ext_iff {a b : Sku} : a = b ↔ a.value = b.value := by
  cases a; cases b; simp

end Sku

end OrderSaga
