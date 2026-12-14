//! The pure cores of the aggregates of `../../srs.md`, verified against the Lean specs of `../lean`
//! through leanfran, which translates the Rust functions to Lean with Charon and Aeneas.

pub mod inventory;
pub mod order;
pub mod payment;

pub use order::{
    new_customer_id, new_money, new_order_id, new_quantity, new_sku, CustomerId, Money, OrderId,
    Quantity, Sku,
};
pub use payment::{new_payment_id, PaymentId};
