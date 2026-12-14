import OrderSagaRefine

/-! Runs `execStep` of `OrderSagaRefine.lean`. A plain (non-`module`) file, so that `#guard` can evaluate
the module's definitions at elaboration time. -/

/-! One order of one unit of a SKU with one unit in stock (`order_saga_single` of the Quint model), run through the
happy path with `execStep`; and a capture before the order is confirmed, which the step refuses. -/

namespace order_saga.Run
open Quint order_saga order_saga.Bridge order_saga.Exec

abbrev ORDERS : Std.ExtTreeSet String compare := Set.ofList ["o1"]
abbrev SKUS : Std.ExtTreeSet String compare := Set.ofList ["A"]
abbrev SKU_OF : Std.ExtTreeMap String String compare := Map.put Map.empty "o1" "A"
abbrev ON_HAND : Std.ExtTreeMap String Int compare := Map.put Map.empty "A" 1

def th : Theory 1 SKUS SKU_OF ON_HAND ORDERS := {}

def run (cs : List Cmd) : Option World := cs.foldlM (execStep th) (execInit SKUS ON_HAND ORDERS)

def happyPath : List Cmd :=
  [.placeOrder "o1" 1, .invReserve "o1" 1, .orderOnReservation "o1" .held, .payAuthorize "o1",
   .gatewayDecide "o1" true, .payRespond "o1", .orderOnAuthorization "o1" .authorized, .orderConfirm "o1",
   .payCapture "o1", .orderOnCaptured "o1"]

#guard (run happyPath).map (fun w => (concOrder (Map.get w.orders "o1")).status) == some .confirmed
#guard (run happyPath).map (fun w => (concPay (Map.get w.payments "o1")).status) == some .captured
#guard (run (happyPath.take 7 ++ [.payCapture "o1"])).isNone

end order_saga.Run
