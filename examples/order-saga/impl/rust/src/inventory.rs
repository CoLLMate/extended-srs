//! The Inventory aggregate: one per SKU, with one reservation record per order.

// The functions take `&Vec` because the specs are written over Aeneas's `Vec`.
#![allow(clippy::ptr_arg)]

use crate::{OrderId, Quantity, Sku};

/// `ReservationStatus` of srs.md.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum ReservationStatus {
    Held,
    Rejected,
    Released,
}

/// The entity `Reservation`.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Reservation {
    pub order_id: OrderId,
    pub quantity: Quantity,
    pub status: ReservationStatus,
}

/// The root entity `Inventory`: the stock of one SKU and one record per order.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Inventory {
    pub sku: Sku,
    pub on_hand: i64,
    pub reservations: Vec<Reservation>,
}

/// The domain events EV-INV-001 to EV-INV-003.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub enum InventoryEvent {
    StockReserved {
        sku: Sku,
        order_id: OrderId,
        quantity: Quantity,
    },
    StockReservationRejected {
        sku: Sku,
        order_id: OrderId,
    },
    StockReleased {
        sku: Sku,
        order_id: OrderId,
    },
}

leanfran::lean! {
    #[lean(imports = ["Aeneas", "OrderSaga.Inventory", "LeanRustGen.Model.order_saga_aggregates.Types"])]
    pub mod inventory_spec;
    r#"
    open Aeneas Aeneas.Std OrderSaga.Inventory

    abbrev ROrderId := order_saga_aggregates.order.OrderId
    abbrev RSku := order_saga_aggregates.order.Sku
    abbrev RQuantity := order_saga_aggregates.order.Quantity
    abbrev RReservation := order_saga_aggregates.inventory.Reservation

    deriving instance DecidableEq for order_saga_aggregates.order.OrderId
    deriving instance DecidableEq for order_saga_aggregates.order.Sku
    deriving instance DecidableEq for order_saga_aggregates.order.Quantity
    deriving instance DecidableEq for order_saga_aggregates.inventory.ReservationStatus
    deriving instance DecidableEq for order_saga_aggregates.inventory.Reservation

    def i64 (x : Int) : Std.I64 := ⟨BitVec.ofInt 64 x⟩

    def statusOf : order_saga_aggregates.inventory.ReservationStatus → ReservationStatus
      | .Held => .held | .Rejected => .rejected | .Released => .released

    def recordOf (r : RReservation) : Reservation String :=
      { orderId := r.order_id.value, quantity := r.quantity.value.val, status := statusOf r.status }

    def records (rs : alloc.vec.Vec RReservation) : List (Reservation String) := rs.val.map recordOf

    /-- What INV-INV-001 and INV-INV-003 give a list of records: positive quantities and a held
    quantity that an `i64` holds. -/
    def held_fits (rs : alloc.vec.Vec RReservation) : Bool :=
      (records rs).all (fun r => decide (1 ≤ r.quantity)) && decide (heldQuantity (records rs) < 2^63)

    def held_quantity (rs : alloc.vec.Vec RReservation) : Std.I64 := i64 (heldQuantity (records rs))

    /-- The status and the quantity of the record of an order, if any. -/
    def find (rs : alloc.vec.Vec RReservation) (order_id : ROrderId) :
        Option (order_saga_aggregates.inventory.ReservationStatus × RQuantity) :=
      (rs.val.find? (·.order_id.value == order_id.value)).map fun r => (r.status, r.quantity)

    def releaseRecordR (order_id : ROrderId) (r : RReservation) : RReservation :=
      if r.order_id.value == order_id.value then
        match r.status with
        | .Held => { r with status := .Released }
        | _ => r
      else r

    /-- The records after releasing an order, as a list: the Vec of the function has the same elements. -/
    def release_records (rs : alloc.vec.Vec RReservation) (order_id : ROrderId) : List RReservation :=
      rs.val.map (releaseRecordR order_id)
    def released_as_spec (rs : alloc.vec.Vec RReservation) (order_id : ROrderId) (out : alloc.vec.Vec RReservation) : Bool :=
      decide (out.val = release_records rs order_id)
    abbrev RInventory := order_saga_aggregates.inventory.Inventory
    abbrev REvent := order_saga_aggregates.inventory.InventoryEvent

    deriving instance DecidableEq for order_saga_aggregates.inventory.InventoryEvent

    def ofRust (inv : RInventory) : Inventory String :=
      { sku := inv.sku.value, onHand := inv.on_hand.val, reservations := records inv.reservations }

    def eventTo : InventoryEvent String → REvent
      | .stockReserved s o q => .StockReserved ⟨s⟩ ⟨o⟩ ⟨i64 q⟩
      | .stockReservationRejected s o => .StockReservationRejected ⟨s⟩ ⟨o⟩
      | .stockReleased s o => .StockReleased ⟨s⟩ ⟨o⟩

    /-- INV-INV-001 to INV-INV-003, and room for one more record in the Vec. -/
    def valid (inv : RInventory) : Bool := Inv (ofRust inv) && decide (inv.reservations.val.length < Usize.max)
    def valid_reserve (inv : RInventory) (_ : ROrderId) (_ : RQuantity) : Bool := valid inv
    def valid_release (inv : RInventory) (_ : ROrderId) : Bool := valid inv

    /-- The function does what OrderSaga.Inventory.reserve does, seen through `ofRust`. -/
    def reserve_as_spec (inv : RInventory) (o : ROrderId) (q : RQuantity) (r : RInventory × Option REvent) : Bool :=
      let s := reserve (ofRust inv) o.value q.value.val
      decide (ofRust r.1 = s.1) && decide (r.2 = s.2.map eventTo)
    def release_as_spec (inv : RInventory) (o : ROrderId) (r : RInventory × Option REvent) : Bool :=
      let s := release (ofRust inv) o.value
      decide (ofRust r.1 = s.1) && decide (r.2 = s.2.map eventTo)

    def reserve_001 (_ : RInventory) (_ : ROrderId) (_ : RQuantity) (r : RInventory × Option REvent) : Bool := inv_inv_001 (ofRust r.1)
    def reserve_002 (_ : RInventory) (_ : ROrderId) (_ : RQuantity) (r : RInventory × Option REvent) : Bool := inv_inv_002 (ofRust r.1)
    def reserve_003 (_ : RInventory) (_ : ROrderId) (_ : RQuantity) (r : RInventory × Option REvent) : Bool := inv_inv_003 (ofRust r.1)
    def release_001 (_ : RInventory) (_ : ROrderId) (r : RInventory × Option REvent) : Bool := inv_inv_001 (ofRust r.1)
    def release_002 (_ : RInventory) (_ : ROrderId) (r : RInventory × Option REvent) : Bool := inv_inv_002 (ofRust r.1)
    def release_003 (_ : RInventory) (_ : ROrderId) (r : RInventory × Option REvent) : Bool := inv_inv_003 (ofRust r.1)

    def short (rs : alloc.vec.Vec RReservation) (_ : ROrderId) : Bool := decide (rs.val.length < Usize.max)
    "#
}

/// The quantity held by HELD records.
#[leanfran::model(refines = inventory_spec::held_quantity, requires = inventory_spec::held_fits, strategy = crate::inventory::strategies::records)]
pub fn held_quantity(rs: &Vec<Reservation>) -> i64 {
    let mut total: i64 = 0;
    'sum: for r in rs.iter() {
        if let ReservationStatus::Held = r.status {
            total += r.quantity.value;
        }
    }
    total
}

/// The status and the quantity of the record of an order, if any.
#[leanfran::model(refines = inventory_spec::find, strategy = crate::inventory::strategies::records_and_id)]
pub fn find(rs: &Vec<Reservation>, order_id: &OrderId) -> Option<(ReservationStatus, Quantity)> {
    'scan: for r in rs.iter() {
        if r.order_id.value == order_id.value {
            return Some((r.status, r.quantity));
        }
    }
    None
}

/// The records after releasing an order: its HELD record becomes RELEASED.
#[leanfran::model(ensures(same = inventory_spec::released_as_spec), requires = inventory_spec::short, strategy = crate::inventory::strategies::records_and_id)]
pub fn release_records(rs: &Vec<Reservation>, order_id: &OrderId) -> Vec<Reservation> {
    let mut out = Vec::new();
    'mark: for r in rs.iter() {
        if r.order_id.value == order_id.value {
            if let ReservationStatus::Held = r.status {
                out.push(Reservation {
                    order_id: r.order_id.clone(),
                    quantity: r.quantity,
                    status: ReservationStatus::Released,
                });
                continue;
            }
        }
        out.push(r.clone());
    }
    out
}

/// `reserve(orderId, quantity)`: idempotent; HELD when the available stock covers the quantity.
#[leanfran::model(requires = inventory_spec::valid_reserve, ensures(spec = inventory_spec::reserve_as_spec, inv_inv_001 = inventory_spec::reserve_001, inv_inv_002 = inventory_spec::reserve_002, inv_inv_003 = inventory_spec::reserve_003), strategy = crate::inventory::strategies::reserve_input)]
pub fn reserve(
    mut inv: Inventory,
    order_id: OrderId,
    quantity: Quantity,
) -> (Inventory, Option<InventoryEvent>) {
    match find(&inv.reservations, &order_id) {
        Some((ReservationStatus::Rejected, _)) => {
            let e = InventoryEvent::StockReservationRejected {
                sku: inv.sku.clone(),
                order_id,
            };
            (inv, Some(e))
        }
        Some((_, q)) => {
            let e = InventoryEvent::StockReserved {
                sku: inv.sku.clone(),
                order_id,
                quantity: q,
            };
            (inv, Some(e))
        }
        None => {
            if quantity.value < 1 {
                return (inv, None);
            }
            let held = held_quantity(&inv.reservations);
            if quantity.value <= inv.on_hand - held {
                inv.reservations.push(Reservation {
                    order_id: order_id.clone(),
                    quantity,
                    status: ReservationStatus::Held,
                });
                let e = InventoryEvent::StockReserved {
                    sku: inv.sku.clone(),
                    order_id,
                    quantity,
                };
                (inv, Some(e))
            } else {
                inv.reservations.push(Reservation {
                    order_id: order_id.clone(),
                    quantity,
                    status: ReservationStatus::Rejected,
                });
                let e = InventoryEvent::StockReservationRejected {
                    sku: inv.sku.clone(),
                    order_id,
                };
                (inv, Some(e))
            }
        }
    }
}

/// `release(orderId)`: the HELD record becomes RELEASED; a released record is answered again.
#[leanfran::model(requires = inventory_spec::valid_release, ensures(spec = inventory_spec::release_as_spec, inv_inv_001 = inventory_spec::release_001, inv_inv_002 = inventory_spec::release_002, inv_inv_003 = inventory_spec::release_003), strategy = crate::inventory::strategies::release_input)]
pub fn release(inv: Inventory, order_id: OrderId) -> (Inventory, Option<InventoryEvent>) {
    match find(&inv.reservations, &order_id) {
        None => (inv, None),
        Some((ReservationStatus::Rejected, _)) => (inv, None),
        Some(_) => {
            let reservations = release_records(&inv.reservations, &order_id);
            let e = InventoryEvent::StockReleased {
                sku: inv.sku.clone(),
                order_id,
            };
            (
                Inventory {
                    reservations,
                    ..inv
                },
                Some(e),
            )
        }
    }
}

/// The inputs of the random tests that `cargo test` runs against the Lean specs.
#[cfg(test)]
pub(crate) mod strategies {
    use super::*;
    use leanfran::check::proptest::prelude::*;

    pub fn records() -> impl Strategy<Value = Vec<Reservation>> {
        let status = prop_oneof![
            Just(ReservationStatus::Held),
            Just(ReservationStatus::Rejected),
            Just(ReservationStatus::Released),
        ];
        prop::collection::vec((0u8..5, 1i64..10, status), 0..6).prop_map(|rs| {
            rs.into_iter()
                .enumerate()
                .map(|(i, (_, quantity, status))| Reservation {
                    order_id: OrderId {
                        value: format!("o-{i}"),
                    },
                    quantity: Quantity { value: quantity },
                    status,
                })
                .collect()
        })
    }

    /// An inventory that meets INV-INV-001 to INV-INV-003: distinct orders, positive quantities and
    /// enough stock for the HELD ones.
    pub fn inventory() -> impl Strategy<Value = Inventory> {
        (records(), 0i64..5).prop_map(|(reservations, extra)| {
            let held: i64 = reservations
                .iter()
                .filter(|r| r.status == ReservationStatus::Held)
                .map(|r| r.quantity.value)
                .sum();
            Inventory {
                sku: Sku {
                    value: "sku-1".into(),
                },
                on_hand: held + extra,
                reservations,
            }
        })
    }

    pub fn reserve_input() -> impl Strategy<Value = (Inventory, OrderId, Quantity)> {
        (inventory(), 0u8..8, -1i64..6).prop_map(|(inv, i, q)| {
            (
                inv,
                OrderId {
                    value: format!("o-{i}"),
                },
                Quantity { value: q },
            )
        })
    }

    pub fn release_input() -> impl Strategy<Value = (Inventory, OrderId)> {
        (inventory(), 0u8..8).prop_map(|(inv, i)| {
            (
                inv,
                OrderId {
                    value: format!("o-{i}"),
                },
            )
        })
    }

    pub fn records_and_id() -> impl Strategy<Value = (Vec<Reservation>, OrderId)> {
        (records(), 0u8..7).prop_map(|(rs, i)| {
            (
                rs,
                OrderId {
                    value: format!("o-{i}"),
                },
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_inventory_does_not_oversell_and_reserves_idempotently() {
        let o1 = crate::new_order_id("o-1".into()).unwrap();
        let o2 = crate::new_order_id("o-2".into()).unwrap();
        let o3 = crate::new_order_id("o-3".into()).unwrap();
        let s1 = crate::new_sku("sku-1".into()).unwrap();
        let q2 = crate::new_quantity(2).unwrap();
        let q3 = crate::new_quantity(3).unwrap();
        let inv = Inventory {
            sku: s1.clone(),
            on_hand: 3,
            reservations: Vec::new(),
        };
        let (inv, _) = reserve(inv, o1.clone(), q2);
        let (same, repeated) = reserve(inv.clone(), o1.clone(), q2);
        assert_eq!(same, inv);
        assert_eq!(
            repeated,
            Some(InventoryEvent::StockReserved {
                sku: s1.clone(),
                order_id: o1.clone(),
                quantity: q2
            })
        );
        let (inv, e) = reserve(inv, o2.clone(), q2);
        assert_eq!(
            e,
            Some(InventoryEvent::StockReservationRejected {
                sku: s1,
                order_id: o2
            })
        );
        assert_eq!(held_quantity(&inv.reservations), 2);
        let (inv, _) = release(inv, o1);
        assert_eq!(held_quantity(&inv.reservations), 0);
        let (inv, _) = reserve(inv, o3, q3);
        assert_eq!(held_quantity(&inv.reservations), 3);
    }
}
