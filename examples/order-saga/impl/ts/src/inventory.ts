import { lean, type LeanBlock } from 'leanfran';
import { model } from 'leanfran/verify';
import * as spec from './_lean/inventory.ts';
import type {
  InventoryEventTs as InventoryEvent,
  InventoryTs as Inventory,
  OrderIdTs as OrderId,
  QuantityTs as Quantity,
  ReservationTs as Reservation,
  SkuTs as Sku,
} from './_lean/inventory.ts';

export type { OrderId, Quantity, Sku };

// The Inventory aggregate of srs.md, one per SKU. The specs are the functions of
// OrderSaga.Inventory (../../lean/OrderSaga/Inventory.lean) with string identifiers; as in
// payment.ts, a reservation status is its name in srs.md on the TypeScript side. The loops over the
// records are small verified functions of their own, which reserve and release call.
export const block: LeanBlock = lean(
  'spec',
  String.raw`
open OrderSaga.Inventory

/-- The OrderId Domain Primitive as TypeScript holds it. -/
structure OrderIdTs where
  value : String
  deriving DecidableEq, Repr

def newOrderIdSpec (s : String) : Option OrderIdTs :=
  (OrderSaga.OrderId.mk? s).map fun id => ⟨id.value⟩

def newOrderIdValid (_ : String) (r : Option OrderIdTs) : Bool :=
  r.all fun id => OrderSaga.OrderId.isValid ⟨id.value⟩

/-- The Sku Domain Primitive as TypeScript holds it. -/
structure SkuTs where
  value : String
  deriving DecidableEq, Repr

def newSkuSpec (s : String) : Option SkuTs :=
  (OrderSaga.Sku.mk? s).map fun sku => ⟨sku.value⟩

def newSkuValid (_ : String) (r : Option SkuTs) : Bool :=
  r.all fun sku => OrderSaga.Sku.isValid ⟨sku.value⟩

/-- The Quantity Domain Primitive as TypeScript holds it. -/
structure QuantityTs where
  value : Int
  deriving DecidableEq, Repr

def newQuantitySpec (n : Int) : Option QuantityTs :=
  (OrderSaga.Quantity.mk? n).map fun q => ⟨q.value⟩

def newQuantityValid (_ : Int) (r : Option QuantityTs) : Bool :=
  r.all fun q => OrderSaga.Quantity.isValid ⟨q.value⟩

/-- A reservation record as TypeScript holds it: the status is its name in srs.md. -/
structure ReservationTs where
  orderId : OrderIdTs
  quantity : QuantityTs
  status : String
  deriving DecidableEq, Repr

/-- The inventory of one SKU as TypeScript holds it. -/
structure InventoryTs where
  sku : SkuTs
  onHand : Int
  reservations : List ReservationTs
  deriving DecidableEq, Repr

/-- The events of OrderSaga.Inventory with Domain Primitives. -/
inductive InventoryEventTs where
  | stockReserved (sku : SkuTs) (orderId : OrderIdTs) (quantity : QuantityTs)
  | stockReservationRejected (sku : SkuTs) (orderId : OrderIdTs)
  | stockReleased (sku : SkuTs) (orderId : OrderIdTs)
  deriving DecidableEq, Repr

def statusName : ReservationStatus → String
  | .held => "HELD"
  | .rejected => "REJECTED"
  | .released => "RELEASED"

/-- The status of a name; the precondition 'valid' rules out the names that srs.md does not have. -/
def statusOf (s : String) : ReservationStatus :=
  if s == "HELD" then .held else if s == "REJECTED" then .rejected else .released

def recordOf (r : ReservationTs) : Reservation String :=
  { orderId := r.orderId.value, quantity := r.quantity.value, status := statusOf r.status }

def recordToTs (r : Reservation String) : ReservationTs :=
  { orderId := ⟨r.orderId⟩, quantity := ⟨r.quantity⟩, status := statusName r.status }

def ofTs (inv : InventoryTs) : Inventory String :=
  { sku := inv.sku.value, onHand := inv.onHand, reservations := inv.reservations.map recordOf }

def toTs (inv : Inventory String) : InventoryTs :=
  { sku := ⟨inv.sku⟩, onHand := inv.onHand, reservations := inv.reservations.map recordToTs }

def eventToTs : InventoryEvent String → InventoryEventTs
  | .stockReserved s o q => .stockReserved ⟨s⟩ ⟨o⟩ ⟨q⟩
  | .stockReservationRejected s o => .stockReservationRejected ⟨s⟩ ⟨o⟩
  | .stockReleased s o => .stockReleased ⟨s⟩ ⟨o⟩

abbrev Out := InventoryTs × Option InventoryEventTs

/-- The precondition of reserve and release: statuses of srs.md and INV-INV-001 to INV-INV-003. -/
def valid (inv : InventoryTs) : Bool :=
  inv.reservations.all (fun r => r.status == "HELD" || r.status == "REJECTED" || r.status == "RELEASED") &&
    Inv (ofTs inv)
def validFor (inv : InventoryTs) (_ : OrderIdTs) : Bool := valid inv
def validForQuantity (inv : InventoryTs) (_ : OrderIdTs) (_ : QuantityTs) : Bool := valid inv

def heldQuantitySpec (rs : List ReservationTs) : Int := heldQuantity (rs.map recordOf)
def appendRecordSpec (rs : List ReservationTs) (r : ReservationTs) : List ReservationTs := rs ++ [r]
def releaseRecordsSpec (rs : List ReservationTs) (orderId : OrderIdTs) : List ReservationTs :=
  rs.map fun r => if r.orderId.value == orderId.value && r.status == "HELD" then { r with status := "RELEASED" } else r

def reserveSpec (inv : InventoryTs) (orderId : OrderIdTs) (quantity : QuantityTs) : Out :=
  let r := reserve (ofTs inv) orderId.value quantity.value
  (toTs r.1, r.2.map eventToTs)
def releaseSpec (inv : InventoryTs) (orderId : OrderIdTs) : Out :=
  let r := release (ofTs inv) orderId.value
  (toTs r.1, r.2.map eventToTs)

-- The postconditions: each INV-INV-* of the next state.
def reserveInvInv001 (_ : InventoryTs) (_ : OrderIdTs) (_ : QuantityTs) (r : Out) : Bool := inv_inv_001 (ofTs r.1)
def reserveInvInv002 (_ : InventoryTs) (_ : OrderIdTs) (_ : QuantityTs) (r : Out) : Bool := inv_inv_002 (ofTs r.1)
def reserveInvInv003 (_ : InventoryTs) (_ : OrderIdTs) (_ : QuantityTs) (r : Out) : Bool := inv_inv_003 (ofTs r.1)
def releaseInvInv001 (_ : InventoryTs) (_ : OrderIdTs) (r : Out) : Bool := inv_inv_001 (ofTs r.1)
def releaseInvInv002 (_ : InventoryTs) (_ : OrderIdTs) (r : Out) : Bool := inv_inv_002 (ofTs r.1)
def releaseInvInv003 (_ : InventoryTs) (_ : OrderIdTs) (r : Out) : Bool := inv_inv_003 (ofTs r.1)
`,
  { imports: ['OrderSaga.OrderId', 'OrderSaga.Sku', 'OrderSaga.Quantity', 'OrderSaga.Inventory'] },
);

/** Smart constructor for OrderId Domain Primitive; rejects the empty string. */
export function newOrderId(value: string): OrderId | null {
  if (value === '') {
    return null;
  }
  const id: OrderId = { value };
  return id;
}

/** Smart constructor for Sku Domain Primitive; rejects the empty string. */
export function newSku(value: string): Sku | null {
  if (value === '') {
    return null;
  }
  const sku: Sku = { value };
  return sku;
}

/** Smart constructor for Quantity Domain Primitive; rejects values below 1. */
export function newQuantity(value: bigint): Quantity | null {
  if (value < 1n) {
    return null;
  }
  const q: Quantity = { value };
  return q;
}

/** The quantity held by HELD records. */
export function heldQuantity(rs: readonly Reservation[]): bigint {
  let total = 0n;
  for (const r of rs) {
    if (r.status === 'HELD') {
      total += r.quantity.value;
    }
  }
  return total;
}

/** The records with one more at the end. */
export function appendRecord(rs: readonly Reservation[], r: Reservation): Reservation[] {
  const out: Reservation[] = [];
  for (const x of rs) {
    out.push(x);
  }
  out.push(r);
  return out;
}

/** The records after releasing an order: its HELD record becomes RELEASED. */
export function releaseRecords(rs: readonly Reservation[], orderId: OrderId): Reservation[] {
  const out: Reservation[] = [];
  for (const r of rs) {
    if (r.orderId.value === orderId.value && r.status === 'HELD') {
      const released: Reservation = {
        orderId: r.orderId,
        quantity: r.quantity,
        status: 'RELEASED',
      };
      out.push(released);
    } else {
      out.push(r);
    }
  }
  return out;
}

/** reserve(orderId, quantity): idempotent; HELD when the available stock covers the quantity. */
export function reserve(
  inv: Inventory,
  orderId: OrderId,
  quantity: Quantity,
): [Inventory, InventoryEvent | null] {
  for (const r of inv.reservations) {
    if (r.orderId.value === orderId.value) {
      if (r.status === 'REJECTED') {
        const rejectedBefore: InventoryEvent = {
          ctor: 'stockReservationRejected',
          sku: inv.sku,
          orderId: r.orderId,
        };
        return [inv, rejectedBefore];
      }
      const reservedBefore: InventoryEvent = {
        ctor: 'stockReserved',
        sku: inv.sku,
        orderId: r.orderId,
        quantity: r.quantity,
      };
      return [inv, reservedBefore];
    }
  }
  if (quantity.value < 1n) {
    return [inv, null];
  }
  if (quantity.value <= inv.onHand - heldQuantity(inv.reservations)) {
    const held: Reservation = { orderId, quantity, status: 'HELD' };
    const reserved: Inventory = {
      sku: inv.sku,
      onHand: inv.onHand,
      reservations: appendRecord(inv.reservations, held),
    };
    const reservedNow: InventoryEvent = { ctor: 'stockReserved', sku: inv.sku, orderId, quantity };
    return [reserved, reservedNow];
  }
  const rejected: Reservation = { orderId, quantity, status: 'REJECTED' };
  const next: Inventory = {
    sku: inv.sku,
    onHand: inv.onHand,
    reservations: appendRecord(inv.reservations, rejected),
  };
  const e: InventoryEvent = { ctor: 'stockReservationRejected', sku: inv.sku, orderId };
  return [next, e];
}

/** release(orderId): the HELD record becomes RELEASED; a released record is answered again. */
export function release(inv: Inventory, orderId: OrderId): [Inventory, InventoryEvent | null] {
  for (const r of inv.reservations) {
    if (r.orderId.value === orderId.value) {
      if (r.status === 'REJECTED') {
        return [inv, null];
      }
      const next: Inventory = {
        sku: inv.sku,
        onHand: inv.onHand,
        reservations: releaseRecords(inv.reservations, orderId),
      };
      const e: InventoryEvent = { ctor: 'stockReleased', sku: inv.sku, orderId };
      return [next, e];
    }
  }
  return [inv, null];
}

model(newOrderId, {
  refines: spec.newOrderIdSpec,
  ensures: {
    valid: spec.newOrderIdValid,
  },
});
model(newSku, {
  refines: spec.newSkuSpec,
  ensures: {
    valid: spec.newSkuValid,
  },
});
model(newQuantity, {
  refines: spec.newQuantitySpec,
  ensures: {
    valid: spec.newQuantityValid,
  },
});
model(heldQuantity, { refines: spec.heldQuantitySpec });
model(appendRecord, { refines: spec.appendRecordSpec });
model(releaseRecords, { refines: spec.releaseRecordsSpec });
model(reserve, {
  refines: spec.reserveSpec,
  requires: spec.validForQuantity,
  ensures: {
    inv_inv_001: spec.reserveInvInv001,
    inv_inv_002: spec.reserveInvInv002,
    inv_inv_003: spec.reserveInvInv003,
  },
});
model(release, {
  refines: spec.releaseSpec,
  requires: spec.validFor,
  ensures: {
    inv_inv_001: spec.releaseInvInv001,
    inv_inv_002: spec.releaseInvInv002,
    inv_inv_003: spec.releaseInvInv003,
  },
});

export { spec };
