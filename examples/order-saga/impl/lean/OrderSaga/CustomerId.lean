/-! The `CustomerId` Domain Primitive of `srs.md` (domain-model, value object `CustomerId`).

`srs.md` specifies:
- `value: string`
- validation: non-empty (`value ≠ ""`)
- equality: equal when `value` is equal

`CustomerId` is a dedicated structure so callers cannot pass an arbitrary unvalidated string where a
customer identifier is expected. `mk?` is the smart constructor that enforces non-emptiness. -/

namespace OrderSaga

/-- The `CustomerId` Domain Primitive: a non-empty customer identifier. -/
structure CustomerId where
  value : String
  deriving DecidableEq, Repr, Inhabited

namespace CustomerId

/-- Validity predicate for `CustomerId`: the underlying string is non-empty. -/
def valid (id : CustomerId) : Prop := id.value ≠ ""

/-- Decidable Boolean form of `valid`. -/
def isValid (id : CustomerId) : Bool := decide (id.value ≠ "")

/-- Smart constructor: rejects the empty string with `none`. -/
def mk? (s : String) : Option CustomerId :=
  if s = "" then none else some ⟨s⟩

theorem mk?_valid {s : String} {id : CustomerId} (h : mk? s = some id) : valid id := by
  unfold mk? at h
  split at h
  · contradiction
  · cases h
    simpa [valid]

theorem mk?_isValid {s : String} {id : CustomerId} (h : mk? s = some id) : isValid id = true := by
  have hv : id.value ≠ "" := mk?_valid h
  simp [isValid, hv]

theorem mk?_none_iff {s : String} : mk? s = none ↔ s = "" := by
  unfold mk?
  split <;> simp_all

theorem mk?_some_iff {s : String} {id : CustomerId} : mk? s = some id ↔ s ≠ "" ∧ id = ⟨s⟩ := by
  unfold mk?
  split
  · simp_all
  · simp_all [eq_comm]

theorem ext_iff {a b : CustomerId} : a = b ↔ a.value = b.value := by
  cases a; cases b; simp

end CustomerId

end OrderSaga
