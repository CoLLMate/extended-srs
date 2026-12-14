// Package inventory is the Inventory aggregate of srs.md as pure functions, verified against
// OrderSaga.Inventory of ../../lean through leanfran.
//
// The Go subset of leanfran 0.16.0 writes only slices of scalars (numbers, strings) that a function
// builds itself, so the records are three parallel slices (order IDs, quantities, status codes) and
// each new slice is built by a helper. Every obligation is an ensures whose antecedent is valid: the
// generated random tests rarely draw a valid inventory, and a requires would make them give up.
package inventory

import "github.com/conao3/leanfran-go"

var _ = leanfran.Lean(`
open OrderSaga.Inventory

/-- The OrderId Domain Primitive as Go holds it. -/
structure OrderId where
  value : String
  deriving DecidableEq

def newOrderIdSpec (s : String) : OrderId × Bool :=
  match OrderSaga.OrderId.mk? s with
  | some id => (⟨id.value⟩, true)
  | none => (⟨""⟩, false)

def newOrderIdValid (_ : String) (r : OrderId × Bool) : Bool :=
  !r.2 || OrderSaga.OrderId.isValid ⟨r.1.value⟩

/-- The Sku Domain Primitive as Go holds it. -/
structure Sku where
  value : String
  deriving DecidableEq

def newSkuSpec (s : String) : Sku × Bool :=
  match OrderSaga.Sku.mk? s with
  | some sku => (⟨sku.value⟩, true)
  | none => (⟨""⟩, false)

def newSkuValid (_ : String) (r : Sku × Bool) : Bool :=
  !r.2 || OrderSaga.Sku.isValid ⟨r.1.value⟩

/-- The Quantity Domain Primitive as Go holds it. -/
structure Quantity where
  value : Int64
  deriving DecidableEq

def newQuantitySpec (n : Int64) : Quantity × Bool :=
  match OrderSaga.Quantity.mk? n.toInt with
  | some q => (⟨Int64.ofInt q.value⟩, true)
  | none => (⟨0⟩, false)

def newQuantityValid (_ : Int64) (r : Quantity × Bool) : Bool :=
  !r.2 || OrderSaga.Quantity.isValid ⟨r.1.value.toInt⟩

/-- The inventory as Go holds it. The status code of a record is 0 (HELD), 1 (REJECTED) or 2 (RELEASED). -/
structure InventoryGo where
  sku : Sku
  onHand : Int64
  orderIds : Array String
  quantities : Array Int64
  statuses : Array Int64

/-- The kind of an event; none stands for no event. -/
inductive Kind where
  | none
  | stockReserved
  | stockReservationRejected
  | stockReleased
  deriving DecidableEq

/-- An event of OrderSaga.Inventory, or none: the fields that its kind does not have are zero. -/
structure EventGo where
  kind : Kind
  sku : Sku
  orderId : OrderId
  quantity : Quantity
  deriving DecidableEq

def statusOf (c : Int64) : ReservationStatus :=
  if c = 0 then .held else if c = 1 then .rejected else .released

def codeOf : ReservationStatus → Int64
  | .held => 0
  | .rejected => 1
  | .released => 2

def recordsOf (ids : List String) (qs : List Int64) (ss : List Int64) : List (Reservation String) :=
  (ids.zip (qs.zip ss)).map fun (o, q, s) => { orderId := o, quantity := q.toInt, status := statusOf s }

def ofGo (inv : InventoryGo) : Inventory String :=
  { sku := inv.sku.value, onHand := inv.onHand.toInt,
    reservations := recordsOf inv.orderIds.toList inv.quantities.toList inv.statuses.toList }

def toGo (inv : Inventory String) : InventoryGo :=
  { sku := ⟨inv.sku⟩, onHand := Int64.ofInt inv.onHand,
    orderIds := (inv.reservations.map (·.orderId)).toArray,
    quantities := (inv.reservations.map (Int64.ofInt ·.quantity)).toArray,
    statuses := (inv.reservations.map (codeOf ·.status)).toArray }

def noEvent : EventGo := ⟨.none, ⟨""⟩, ⟨""⟩, ⟨0⟩⟩

def eventToGo : Option (InventoryEvent String) → EventGo
  | none => noEvent
  | some (.stockReserved s o q) => ⟨.stockReserved, ⟨s⟩, ⟨o⟩, ⟨Int64.ofInt q⟩⟩
  | some (.stockReservationRejected s o) => ⟨.stockReservationRejected, ⟨s⟩, ⟨o⟩, ⟨0⟩⟩
  | some (.stockReleased s o) => ⟨.stockReleased, ⟨s⟩, ⟨o⟩, ⟨0⟩⟩

/-- The held quantity of the records that both slices have, summed as the loop of HeldQuantity does. -/
def heldSum : List Int64 → List Int64 → Int
  | q :: qs, s :: ss => (if s = 0 then q.toInt else 0) + heldSum qs ss
  | _, _ => 0

/-- The three slices have one entry per record, fewer than 2^62 of them (so that an index fits an
int64), and the inventory keeps INV-INV-001 to INV-INV-003. -/
def valid (inv : InventoryGo) : Bool :=
  inv.orderIds.size == inv.quantities.size && inv.quantities.size == inv.statuses.size &&
    decide (inv.statuses.size < 2^62) && Inv (ofGo inv)

/-- With fewer than 2^62 entries and a sum that fits an int64, the loop computes heldSum. -/
def heldQuantityAsSpec (qs ss : Array Int64) (r : Int64) : Bool :=
  !(decide (qs.size < 2^62) && decide (ss.size < 2^62) && decide (-2^63 ≤ heldSum qs.toList ss.toList) &&
      decide (heldSum qs.toList ss.toList < 2^63)) ||
    decide (r.toInt = heldSum qs.toList ss.toList)

def pushStringAsSpec (xs : Array String) (x : String) (r : Array String) : Bool := r == xs.push x
def pushIntAsSpec (xs : Array Int64) (x : Int64) (r : Array Int64) : Bool := r == xs.push x

/-- The status code of a record after releasing orderId. -/
def releaseCode (orderId : String) (p : String × Int64) : Int64 := if p.1 = orderId ∧ p.2 = 0 then 2 else p.2

def releaseStatusesAsSpec (ids : Array String) (ss : Array Int64) (orderId : String) (r : Array Int64) : Bool :=
  !(ids.size == ss.size && decide (ss.size < 2^62)) || r.toList == (ids.toList.zip ss.toList).map (releaseCode orderId)

def reserveAsSpec (inv : InventoryGo) (orderId : OrderId) (quantity : Quantity) (r : InventoryGo × EventGo) : Bool :=
  !valid inv ||
    (decide (ofGo r.1 = (reserve (ofGo inv) orderId.value quantity.value.toInt).1) &&
      decide (r.2 = eventToGo (reserve (ofGo inv) orderId.value quantity.value.toInt).2))

def releaseAsSpec (inv : InventoryGo) (orderId : OrderId) (r : InventoryGo × EventGo) : Bool :=
  !valid inv ||
    (decide (ofGo r.1 = (release (ofGo inv) orderId.value).1) &&
      decide (r.2 = eventToGo (release (ofGo inv) orderId.value).2))

-- The postconditions: each INV-INV-* of the next state of a valid inventory.
def reserveInvInv001 (inv : InventoryGo) (_ : OrderId) (_ : Quantity) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_001 (ofGo r.1)
def reserveInvInv002 (inv : InventoryGo) (_ : OrderId) (_ : Quantity) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_002 (ofGo r.1)
def reserveInvInv003 (inv : InventoryGo) (_ : OrderId) (_ : Quantity) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_003 (ofGo r.1)
def releaseInvInv001 (inv : InventoryGo) (_ : OrderId) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_001 (ofGo r.1)
def releaseInvInv002 (inv : InventoryGo) (_ : OrderId) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_002 (ofGo r.1)
def releaseInvInv003 (inv : InventoryGo) (_ : OrderId) (r : InventoryGo × EventGo) : Bool := !valid inv || inv_inv_003 (ofGo r.1)
`, leanfran.Imports("OrderSaga.OrderId", "OrderSaga.Sku", "OrderSaga.Quantity", "OrderSaga.Inventory"))

// NewOrderId validates a non-empty order identifier and wraps it as an OrderId Domain Primitive.
//
//leanfran:model refines=newOrderIdSpec ensures=valid:newOrderIdValid
func NewOrderId(s string) (OrderId, bool) {
	if s == "" {
		return OrderId{}, false
	}
	return OrderId{Value: s}, true
}

// NewSku validates a non-empty product SKU and wraps it as a Sku Domain Primitive.
//
//leanfran:model refines=newSkuSpec ensures=valid:newSkuValid
func NewSku(s string) (Sku, bool) {
	if s == "" {
		return Sku{}, false
	}
	return Sku{Value: s}, true
}

// NewQuantity validates a positive quantity (>= 1) and wraps it as a Quantity Domain Primitive.
//
//leanfran:model refines=newQuantitySpec ensures=valid:newQuantityValid
func NewQuantity(n int64) (Quantity, bool) {
	if n < 1 {
		return Quantity{}, false
	}
	return Quantity{Value: n}, true
}

// HeldQuantity sums the quantities of the HELD records.
//
//leanfran:model ensures=spec:heldQuantityAsSpec
func HeldQuantity(quantities []int64, statuses []int64) int64 {
	var sum int64
	for i, q := range quantities {
		if i < len(statuses) && statuses[i] == 0 {
			sum += q
		}
	}
	return sum
}

// PushString returns a copy of xs with x appended.
//
//leanfran:model ensures=spec:pushStringAsSpec
func PushString(xs []string, x string) []string {
	ys := []string{}
	ys = append(ys, xs...)
	ys = append(ys, x)
	return ys
}

// PushInt returns a copy of xs with x appended.
//
//leanfran:model ensures=spec:pushIntAsSpec
func PushInt(xs []int64, x int64) []int64 {
	ys := []int64{}
	ys = append(ys, xs...)
	ys = append(ys, x)
	return ys
}

// ReleaseStatuses returns the status codes after releasing orderID: its HELD record becomes RELEASED.
//
//leanfran:model ensures=spec:releaseStatusesAsSpec
func ReleaseStatuses(ids []string, statuses []int64, orderID string) []int64 {
	out := []int64{}
	for i, s := range statuses {
		if i < len(ids) && ids[i] == orderID && s == 0 {
			out = append(out, 2)
		} else {
			out = append(out, s)
		}
	}
	return out
}

// Reserve answers a recorded order with its recorded result, and otherwise records HELD when the
// available stock covers the quantity and REJECTED when it does not. A quantity below 1 is refused.
//
//leanfran:model ensures=spec:reserveAsSpec,inv_inv_001:reserveInvInv001,inv_inv_002:reserveInvInv002,inv_inv_003:reserveInvInv003
func Reserve(inv InventoryGo, orderID OrderId, quantity Quantity) (InventoryGo, EventGo) {
	for i, id := range inv.OrderIds {
		if id == orderID.Value {
			if i < len(inv.Statuses) && inv.Statuses[i] == 1 {
				return inv, EventGo{Kind: KindStockReservationRejected(), Sku: inv.Sku, OrderId: OrderId{Value: id}}
			}
			if i < len(inv.Quantities) {
				return inv, EventGo{Kind: KindStockReserved(), Sku: inv.Sku, OrderId: OrderId{Value: id}, Quantity: Quantity{Value: inv.Quantities[i]}}
			}
			return inv, EventGo{Kind: KindStockReserved(), Sku: inv.Sku, OrderId: OrderId{Value: id}}
		}
	}
	if quantity.Value < 1 {
		return inv, EventGo{Kind: KindNone()}
	}
	if quantity.Value <= inv.OnHand-HeldQuantity(inv.Quantities, inv.Statuses) {
		return InventoryGo{Sku: inv.Sku, OnHand: inv.OnHand, OrderIds: PushString(inv.OrderIds, orderID.Value), Quantities: PushInt(inv.Quantities, quantity.Value), Statuses: PushInt(inv.Statuses, 0)}, EventGo{Kind: KindStockReserved(), Sku: inv.Sku, OrderId: orderID, Quantity: quantity}
	}
	return InventoryGo{Sku: inv.Sku, OnHand: inv.OnHand, OrderIds: PushString(inv.OrderIds, orderID.Value), Quantities: PushInt(inv.Quantities, quantity.Value), Statuses: PushInt(inv.Statuses, 1)}, EventGo{Kind: KindStockReservationRejected(), Sku: inv.Sku, OrderId: orderID}
}

// Release turns the HELD record of the order into RELEASED and answers again for a RELEASED one; a
// REJECTED record or no record changes nothing and gets no answer.
//
//leanfran:model ensures=spec:releaseAsSpec,inv_inv_001:releaseInvInv001,inv_inv_002:releaseInvInv002,inv_inv_003:releaseInvInv003
func Release(inv InventoryGo, orderID OrderId) (InventoryGo, EventGo) {
	for i, id := range inv.OrderIds {
		if id == orderID.Value {
			if i < len(inv.Statuses) && inv.Statuses[i] == 1 {
				return inv, EventGo{Kind: KindNone()}
			}
			return InventoryGo{Sku: inv.Sku, OnHand: inv.OnHand, OrderIds: inv.OrderIds, Quantities: inv.Quantities, Statuses: ReleaseStatuses(inv.OrderIds, inv.Statuses, orderID.Value)}, EventGo{Kind: KindStockReleased(), Sku: inv.Sku, OrderId: orderID}
		}
	}
	return inv, EventGo{Kind: KindNone()}
}
