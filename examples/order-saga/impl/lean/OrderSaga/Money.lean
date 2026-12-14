/-! The `Money` Domain Primitive of `srs.md` (domain-model, value object `Money`).

`srs.md` specifies:
- `value: integer` (smallest unit of currency; currency omitted per `impl/NOTES.md`)
- validation: `value ≥ 0`
- equality: equal when `value` is equal

`Money` is a dedicated structure so callers cannot pass an arbitrary unvalidated integer where a
monetary amount is expected. `mk?` is the smart constructor that enforces `0 ≤ value`. Note that
`Order` and `Payment` additionally require `amount.value ≥ 1` (INV-ORD-001, INV-PAY-001). -/

namespace OrderSaga

/-- The `Money` Domain Primitive: a non-negative integer (`≥ 0`) in the smallest currency unit. -/
structure Money where
  value : Int
  deriving DecidableEq, Repr, Inhabited

namespace Money

/-- Validity predicate for `Money`: the underlying integer is non-negative. -/
def valid (m : Money) : Prop := 0 ≤ m.value

/-- Decidable Boolean form of `valid`. -/
def isValid (m : Money) : Bool := decide (0 ≤ m.value)

/-- Smart constructor: rejects negative integers with `none`. -/
def mk? (n : Int) : Option Money :=
  if n < 0 then none else some ⟨n⟩

theorem mk?_valid {n : Int} {m : Money} (h : mk? n = some m) : valid m := by
  unfold mk? at h
  split at h
  · contradiction
  · cases h
    simp only [valid]
    omega

theorem mk?_isValid {n : Int} {m : Money} (h : mk? n = some m) : isValid m = true := by
  have hv : 0 ≤ m.value := mk?_valid h
  simp [isValid, hv]

theorem mk?_none_iff {n : Int} : mk? n = none ↔ n < 0 := by
  unfold mk?
  split <;> simp_all

theorem mk?_some_iff {n : Int} {m : Money} : mk? n = some m ↔ 0 ≤ n ∧ m = ⟨n⟩ := by
  unfold mk?
  split
  · constructor
    · intro h; contradiction
    · intro ⟨h0, _⟩; omega
  · constructor
    · intro h; cases h; exact ⟨by omega, rfl⟩
    · intro ⟨_, hm⟩; subst hm; rfl

theorem ext_iff {a b : Money} : a = b ↔ a.value = b.value := by
  cases a; cases b; simp

end Money

end OrderSaga
