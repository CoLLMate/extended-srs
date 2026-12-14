/-! The `OrderId` Domain Primitive of `srs.md` (domain-model, value object `OrderId`).

`srs.md` specifies:
- `value: string`
- validation: non-empty (`value ≠ ""`)
- equality: equal when `value` is equal

`OrderId` is a dedicated structure so callers cannot pass an arbitrary unvalidated string where an
order identifier is expected. `mk?` is the smart constructor that enforces non-emptiness. -/

namespace OrderSaga

/-- The `OrderId` Domain Primitive: a non-empty order identifier. -/
structure OrderId where
  value : String
  deriving DecidableEq, Repr, Inhabited

namespace OrderId

/-- Validity predicate for `OrderId`: the underlying string is non-empty. -/
def valid (id : OrderId) : Prop := id.value ≠ ""

/-- Decidable Boolean form of `valid`. -/
def isValid (id : OrderId) : Bool := decide (id.value ≠ "")

/-- Smart constructor: rejects the empty string with `none`. -/
def mk? (s : String) : Option OrderId :=
  if s = "" then none else some ⟨s⟩

theorem mk?_valid {s : String} {id : OrderId} (h : mk? s = some id) : valid id := by
  unfold mk? at h
  split at h
  · contradiction
  · cases h
    simpa [valid]

theorem mk?_isValid {s : String} {id : OrderId} (h : mk? s = some id) : isValid id = true := by
  have hv : id.value ≠ "" := mk?_valid h
  simp [isValid, hv]

theorem mk?_none_iff {s : String} : mk? s = none ↔ s = "" := by
  unfold mk?
  split <;> simp_all

theorem mk?_some_iff {s : String} {id : OrderId} : mk? s = some id ↔ s ≠ "" ∧ id = ⟨s⟩ := by
  unfold mk?
  split
  · simp_all
  · simp_all [eq_comm]

theorem ext_iff {a b : OrderId} : a = b ↔ a.value = b.value := by
  cases a; cases b; simp

end OrderId

end OrderSaga
