/-! The Inventory aggregate of `srs.md` (domain-model, aggregate `inventory`) as pure functions.

One inventory per SKU: the stock on hand and one reservation record per order. Reservations are
handled one at a time inside the aggregate, so a behaviour sees the records of every earlier one. The
identifiers are a type parameter with decidable equality, since `reserve` and `release` look a
record up by its order ID. -/

namespace OrderSaga.Inventory

/-- `ReservationStatus` of `srs.md`. -/
inductive ReservationStatus where
  | held
  | rejected
  | released
  deriving DecidableEq, Repr, Inhabited

/-- The entity `Reservation`: the record of one order's reservation. -/
structure Reservation (Id : Type) where
  orderId : Id
  quantity : Int
  status : ReservationStatus
  deriving DecidableEq, Repr

/-- The root entity `Inventory`. -/
structure Inventory (Id : Type) where
  sku : Id
  onHand : Int
  reservations : List (Reservation Id)
  deriving DecidableEq, Repr

/-- The domain events EV-INV-001 to EV-INV-003. -/
inductive InventoryEvent (Id : Type) where
  /-- EV-INV-001 -/
  | stockReserved (sku orderId : Id) (quantity : Int)
  /-- EV-INV-002 -/
  | stockReservationRejected (sku orderId : Id)
  /-- EV-INV-003 -/
  | stockReleased (sku orderId : Id)
  deriving DecidableEq, Repr

variable {Id : Type} [DecidableEq Id]

/-- The quantity held by HELD records, summed from the left as a loop over the records does. -/
def heldQuantity (rs : List (Reservation Id)) : Int :=
  rs.foldl (fun acc r => if r.status = .held then acc + r.quantity else acc) 0

/-- `available()`: the stock on hand less the held quantity. -/
def available (inv : Inventory Id) : Int := inv.onHand - heldQuantity inv.reservations

/-- The record of an order, if any. -/
def findReservation (rs : List (Reservation Id)) (orderId : Id) : Option (Reservation Id) :=
  rs.find? (fun r => decide (r.orderId = orderId))

/-! ## Invariants -/

/-- INV-INV-001: the held quantity does not exceed the stock on hand (no overselling). -/
def inv_inv_001 (inv : Inventory Id) : Bool := decide (heldQuantity inv.reservations ≤ inv.onHand)

/-- INV-INV-002: at most one record per order. -/
def inv_inv_002 (inv : Inventory Id) : Bool := decide ((inv.reservations.map (·.orderId)).Nodup)

/-- INV-INV-003: every recorded quantity is positive and the stock on hand is not negative. -/
def inv_inv_003 (inv : Inventory Id) : Bool :=
  decide (0 ≤ inv.onHand) && inv.reservations.all (fun r => decide (1 ≤ r.quantity))

/-- All invariants of the aggregate. -/
def Inv (inv : Inventory Id) : Bool := inv_inv_001 inv && inv_inv_002 inv && inv_inv_003 inv

/-! ## Behaviours -/

/-- The answer to a reservation that is already recorded: the result it had. A record that was
released later was held, so its answer is still `StockReserved`. -/
def recordedResult (sku : Id) (r : Reservation Id) : InventoryEvent Id :=
  match r.status with
  | .rejected => .stockReservationRejected sku r.orderId
  | .held | .released => .stockReserved sku r.orderId r.quantity

/-- `reserve(orderId, quantity)`. A recorded order gets its recorded result and nothing changes
(idempotent). Otherwise a HELD record is added when the available stock covers the quantity, and a
REJECTED one when it does not. A quantity below 1 is no `Quantity` (INV-INV-003), so the command is
refused with no record and no event. -/
def reserve (inv : Inventory Id) (orderId : Id) (quantity : Int) : Inventory Id × Option (InventoryEvent Id) :=
  match findReservation inv.reservations orderId with
  | some r => (inv, some (recordedResult inv.sku r))
  | none =>
    if quantity < 1 then (inv, none)
    else if quantity ≤ available inv then
      ({ inv with reservations := inv.reservations ++ [{ orderId, quantity, status := .held }] },
        some (.stockReserved inv.sku orderId quantity))
    else
      ({ inv with reservations := inv.reservations ++ [{ orderId, quantity, status := .rejected }] },
        some (.stockReservationRejected inv.sku orderId))

/-- The record after releasing `orderId`: a HELD record of that order becomes RELEASED. -/
def releaseRecord (orderId : Id) (r : Reservation Id) : Reservation Id :=
  if r.orderId = orderId ∧ r.status = .held then { r with status := .released } else r

/-- `release(orderId)`. The HELD record of the order becomes RELEASED. A RELEASED record stays as it
is and the release is answered again (idempotent); a REJECTED record or no record changes nothing
and gets no answer. -/
def release (inv : Inventory Id) (orderId : Id) : Inventory Id × Option (InventoryEvent Id) :=
  match findReservation inv.reservations orderId with
  | some r =>
    if r.status = .rejected then (inv, none)
    else
      ({ inv with reservations := inv.reservations.map (releaseRecord orderId) },
        some (.stockReleased inv.sku orderId))
  | none => (inv, none)

end OrderSaga.Inventory
