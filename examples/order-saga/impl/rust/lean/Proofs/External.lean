module
public import Aeneas
public import LeanRustGen.Model.order_saga_aggregates.Types
@[expose] public section
open Aeneas Aeneas.Std Result
open order_saga_aggregates

/-! The models of the functions of the standard library that Aeneas does not translate. They are
trusted: `cargo test` does not compare them with Rust. -/

/-- `String::clone` returns an equal string. -/
@[rust_fun "alloc::string::{core::clone::Clone<alloc::string::String>}::clone"]
def alloc.string.String.Insts.CoreCloneClone.clone (s : String) : Result String := ok s

/-- `String == String` compares the strings. -/
@[rust_fun "alloc::string::{core::cmp::PartialEq<alloc::string::String, alloc::string::String>}::eq"]
def alloc.string.String.Insts.CoreCmpPartialEqString.eq (a b : String) : Result Bool := ok (a == b)

/-- `String::new` returns the empty string. -/
@[rust_fun "alloc::string::String::new"]
def alloc.string.String.new : Result String := ok ""
