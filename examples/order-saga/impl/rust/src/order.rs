//! The Order aggregate: one order per customer order, holding the state of the saga.

/// The `OrderId` Domain Primitive of `srs.md`: a non-empty order identifier.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct OrderId {
    pub(crate) value: String,
}

impl OrderId {
    /// Returns the underlying string slice.
    pub fn as_str(&self) -> &str {
        &self.value
    }

    /// Returns a reference to the underlying `String`.
    pub fn value(&self) -> &String {
        &self.value
    }
}

/// The `CustomerId` Domain Primitive of `srs.md`: a non-empty customer identifier.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct CustomerId {
    pub(crate) value: String,
}

impl CustomerId {
    /// Returns the underlying string slice.
    pub fn as_str(&self) -> &str {
        &self.value
    }

    /// Returns a reference to the underlying `String`.
    pub fn value(&self) -> &String {
        &self.value
    }
}

/// The `Sku` Domain Primitive of `srs.md`: a non-empty product SKU.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Sku {
    pub(crate) value: String,
}

impl Sku {
    /// Returns the underlying string slice.
    pub fn as_str(&self) -> &str {
        &self.value
    }

    /// Returns a reference to the underlying `String`.
    pub fn value(&self) -> &String {
        &self.value
    }
}

/// The `Quantity` Domain Primitive of `srs.md`: a positive integer (`>= 1`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Quantity {
    pub(crate) value: i64,
}

impl Quantity {
    /// Returns the underlying integer value.
    pub fn value(&self) -> i64 {
        self.value
    }
}

/// The `Money` Domain Primitive of `srs.md`: a non-negative integer (`>= 0`) in the smallest currency unit.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Money {
    pub(crate) value: i64,
}

impl Money {
    /// Returns the underlying integer value.
    pub fn value(&self) -> i64 {
        self.value
    }
}

/// `OrderStatus` of srs.md.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum OrderStatus {
    Reserving,
    Authorizing,
    Authorized,
    Confirmed,
    Compensating,
    Cancelled,
    Failed,
}

/// `ReservationStep`: what the order knows about the reservation of its stock.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum ReservationStep {
    Requested,
    Held,
    Rejected,
    ReleaseRequested,
    Released,
}

/// `AuthorizationStep`: what the order knows about authorization, capture and void.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum AuthorizationStep {
    NotRequested,
    Requested,
    Unknown,
    Authorized,
    Declined,
    VoidRequested,
    Voided,
    CaptureRequested,
    Captured,
}

/// `FailureReason`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum FailureReason {
    None,
    OutOfStock,
    AuthorizationDeclined,
}

/// The result of the reservation.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum ReservationResult {
    Held,
    Rejected,
}

/// The result of the authorization.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum AuthorizationOutcome {
    Authorized,
    Declined,
    Unknown,
}

/// Why a cancel request is rejected.
#[derive(Clone, Copy, Debug, PartialEq, Eq, leanfran::Model)]
pub enum RejectionReason {
    Confirmed,
    Failed,
}

/// The root entity `Order`.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub struct Order {
    pub order_id: OrderId,
    pub customer_id: CustomerId,
    pub sku: Sku,
    pub quantity: Quantity,
    pub amount: Money,
    pub status: OrderStatus,
    pub cancel_requested: bool,
    pub reservation_step: ReservationStep,
    pub authorization_step: AuthorizationStep,
    pub failure_reason: FailureReason,
}

/// The domain events EV-ORD-001 to EV-ORD-006.
#[derive(Clone, Debug, PartialEq, Eq, leanfran::Model)]
pub enum OrderEvent {
    OrderPlaced {
        order_id: OrderId,
        sku: Sku,
        quantity: Quantity,
        amount: Money,
    },
    CancellationRequested {
        order_id: OrderId,
        status_at_request: OrderStatus,
    },
    CancellationRejected {
        order_id: OrderId,
        reason: RejectionReason,
    },
    OrderConfirmed {
        order_id: OrderId,
        amount: Money,
    },
    OrderCancelled {
        order_id: OrderId,
    },
    OrderFailed {
        order_id: OrderId,
        failure_reason: FailureReason,
    },
}

leanfran::lean! {
    #[lean(imports = ["Aeneas", "OrderSaga.OrderId", "OrderSaga.CustomerId", "OrderSaga.Sku", "OrderSaga.Quantity", "OrderSaga.Money", "OrderSaga.Order", "LeanRustGen.Model.order_saga_aggregates.Types"])]
    pub mod order_spec;
    r#"
    open Aeneas Aeneas.Std OrderSaga.Order

    abbrev ROrderId := order_saga_aggregates.order.OrderId
    abbrev RCustomerId := order_saga_aggregates.order.CustomerId
    abbrev RSku := order_saga_aggregates.order.Sku
    abbrev RQuantity := order_saga_aggregates.order.Quantity
    abbrev RMoney := order_saga_aggregates.order.Money
    abbrev ROrder := order_saga_aggregates.order.Order
    abbrev REvent := order_saga_aggregates.order.OrderEvent

    def i64 (x : Int) : Std.I64 := ⟨BitVec.ofInt 64 x⟩

    def new_order_id (s : String) : Option ROrderId :=
      (OrderSaga.OrderId.mk? s).map fun id => ⟨id.value⟩

    def new_order_id_valid (_ : String) (r : Option ROrderId) : Bool :=
      r.all fun id => OrderSaga.OrderId.isValid ⟨id.value⟩

    def new_customer_id (s : String) : Option RCustomerId :=
      (OrderSaga.CustomerId.mk? s).map fun id => ⟨id.value⟩

    def new_customer_id_valid (_ : String) (r : Option RCustomerId) : Bool :=
      r.all fun id => OrderSaga.CustomerId.isValid ⟨id.value⟩

    def new_sku (s : String) : Option RSku :=
      (OrderSaga.Sku.mk? s).map fun sku => ⟨sku.value⟩

    def new_sku_valid (_ : String) (r : Option RSku) : Bool :=
      r.all fun sku => OrderSaga.Sku.isValid ⟨sku.value⟩

    def new_quantity (n : Std.I64) : Option RQuantity :=
      (OrderSaga.Quantity.mk? n.val).map fun q => ⟨i64 q.value⟩

    def new_quantity_valid (_ : Std.I64) (r : Option RQuantity) : Bool :=
      r.all fun q => OrderSaga.Quantity.isValid ⟨q.value.val⟩

    def new_money (n : Std.I64) : Option RMoney :=
      (OrderSaga.Money.mk? n.val).map fun m => ⟨i64 m.value⟩

    def new_money_valid (_ : Std.I64) (r : Option RMoney) : Bool :=
      r.all fun m => OrderSaga.Money.isValid ⟨m.value.val⟩

    def statusOf : order_saga_aggregates.order.OrderStatus → OrderStatus
      | .Reserving => .reserving | .Authorizing => .authorizing | .Authorized => .authorized
      | .Confirmed => .confirmed | .Compensating => .compensating | .Cancelled => .cancelled | .Failed => .failed
    def statusTo : OrderStatus → order_saga_aggregates.order.OrderStatus
      | .reserving => .Reserving | .authorizing => .Authorizing | .authorized => .Authorized
      | .confirmed => .Confirmed | .compensating => .Compensating | .cancelled => .Cancelled | .failed => .Failed
    def reservationStepOf : order_saga_aggregates.order.ReservationStep → ReservationStep
      | .Requested => .requested | .Held => .held | .Rejected => .rejected
      | .ReleaseRequested => .releaseRequested | .Released => .released
    def reservationStepTo : ReservationStep → order_saga_aggregates.order.ReservationStep
      | .requested => .Requested | .held => .Held | .rejected => .Rejected
      | .releaseRequested => .ReleaseRequested | .released => .Released
    def authorizationStepOf : order_saga_aggregates.order.AuthorizationStep → AuthorizationStep
      | .NotRequested => .notRequested | .Requested => .requested | .Unknown => .unknown
      | .Authorized => .authorized | .Declined => .declined | .VoidRequested => .voidRequested
      | .Voided => .voided | .CaptureRequested => .captureRequested | .Captured => .captured
    def authorizationStepTo : AuthorizationStep → order_saga_aggregates.order.AuthorizationStep
      | .notRequested => .NotRequested | .requested => .Requested | .unknown => .Unknown
      | .authorized => .Authorized | .declined => .Declined | .voidRequested => .VoidRequested
      | .voided => .Voided | .captureRequested => .CaptureRequested | .captured => .Captured
    def failureReasonOf : order_saga_aggregates.order.FailureReason → FailureReason
      | .None => .none | .OutOfStock => .outOfStock | .AuthorizationDeclined => .authorizationDeclined
    def failureReasonTo : FailureReason → order_saga_aggregates.order.FailureReason
      | .none => .None | .outOfStock => .OutOfStock | .authorizationDeclined => .AuthorizationDeclined
    def rejectionReasonTo : RejectionReason → order_saga_aggregates.order.RejectionReason
      | .confirmed => .Confirmed | .failed => .Failed
    def reservationResultOf : order_saga_aggregates.order.ReservationResult → ReservationResult
      | .Held => .held | .Rejected => .rejected
    def authorizationOutcomeOf : order_saga_aggregates.order.AuthorizationOutcome → AuthorizationOutcome
      | .Authorized => .authorized | .Declined => .declined | .Unknown => .unknown

    def ofRust (o : ROrder) : Order String :=
      { orderId := o.order_id.value, customerId := o.customer_id.value, sku := o.sku.value,
        quantity := o.quantity.value.val, amount := o.amount.value.val, status := statusOf o.status,
        cancelRequested := o.cancel_requested,
        reservationStep := reservationStepOf o.reservation_step,
        authorizationStep := authorizationStepOf o.authorization_step,
        failureReason := failureReasonOf o.failure_reason }

    def toRust (o : Order String) : ROrder :=
      { order_id := ⟨o.orderId⟩, customer_id := ⟨o.customerId⟩, sku := ⟨o.sku⟩,
        quantity := ⟨i64 o.quantity⟩, amount := ⟨i64 o.amount⟩, status := statusTo o.status,
        cancel_requested := o.cancelRequested,
        reservation_step := reservationStepTo o.reservationStep,
        authorization_step := authorizationStepTo o.authorizationStep,
        failure_reason := failureReasonTo o.failureReason }

    def eventTo : OrderEvent String → REvent
      | .orderPlaced o s q a => .OrderPlaced ⟨o⟩ ⟨s⟩ ⟨i64 q⟩ ⟨i64 a⟩
      | .cancellationRequested o s => .CancellationRequested ⟨o⟩ (statusTo s)
      | .cancellationRejected o r => .CancellationRejected ⟨o⟩ (rejectionReasonTo r)
      | .orderConfirmed o a => .OrderConfirmed ⟨o⟩ ⟨i64 a⟩
      | .orderCancelled o => .OrderCancelled ⟨o⟩
      | .orderFailed o f => .OrderFailed ⟨o⟩ (failureReasonTo f)

    def lift (f : Order String → Order String × Option (OrderEvent String)) (o : ROrder) :
        ROrder × Option REvent :=
      let r := f (ofRust o)
      (toRust r.1, r.2.map eventTo)

    /-- INV-ORD-001 to INV-ORD-009 and the strengthening of OrderSaga/OrderProofs.lean. Every ensures
    assumes them of the input state; the random tests rarely draw such an order, so it is no requires. -/
    def valid (o : ROrder) : Bool := Inv (ofRust o)

    def place (order_id : ROrderId) (customer_id : RCustomerId) (sku : RSku) (quantity : RQuantity) (amount : RMoney) : Option (ROrder × REvent) :=
      (OrderSaga.Order.place order_id.value customer_id.value sku.value quantity.value.val amount.value.val).map fun (o, e) => (toRust o, eventTo e)
    def request_cancel (o : ROrder) : ROrder × REvent :=
      let r := requestCancel (ofRust o)
      (toRust r.1, eventTo r.2)
    def record_reservation_result (o : ROrder) (r : order_saga_aggregates.order.ReservationResult) :
        ROrder × Option REvent := lift (recordReservationResult · (reservationResultOf r)) o
    def record_authorization_result (o : ROrder) (r : order_saga_aggregates.order.AuthorizationOutcome) :
        ROrder × Option REvent := lift (recordAuthorizationResult · (authorizationOutcomeOf r)) o
    def confirm (o : ROrder) : ROrder × Option REvent := lift (OrderSaga.Order.confirm ·) o
    def record_captured (o : ROrder) : ROrder × Option REvent := lift (recordCaptured ·) o
    def record_voided (o : ROrder) : ROrder × Option REvent := lift (recordVoided ·) o
    def record_released (o : ROrder) : ROrder × Option REvent := lift (recordReleased ·) o

    -- The postconditions: each INV-ORD-* of the next state when the input state meets them all.
    def placed_001 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_001 (ofRust x.1)
    def placed_002 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_002 (ofRust x.1)
    def placed_003 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_003 (ofRust x.1)
    def placed_004 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_004 (ofRust x.1)
    def placed_005 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_005 (ofRust x.1)
    def placed_006 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_006 (ofRust x.1)
    def placed_007 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_007 (ofRust x.1)
    def placed_008 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_008 (ofRust x.1)
    def placed_009 (_ : ROrderId) (_ : RCustomerId) (_ : RSku) (_ : RQuantity) (_ : RMoney) (r : Option (ROrder × REvent)) : Bool := r.all fun x => inv_ord_009 (ofRust x.1)
    def cancel_keeps_001 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_001 (ofRust r.1)
    def cancel_keeps_002 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_002 (ofRust r.1)
    def cancel_keeps_003 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_003 (ofRust r.1)
    def cancel_keeps_004 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_004 (ofRust r.1)
    def cancel_keeps_005 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_005 (ofRust r.1)
    def cancel_keeps_006 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_006 (ofRust r.1)
    def cancel_keeps_007 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_007 (ofRust r.1)
    def cancel_keeps_008 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_008 (ofRust r.1)
    def cancel_keeps_009 (s : ROrder) (r : ROrder × REvent) : Bool := !valid s || inv_ord_009 (ofRust r.1)
    def keeps_001 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_001 (ofRust r.1)
    def keeps_002 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_002 (ofRust r.1)
    def keeps_003 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_003 (ofRust r.1)
    def keeps_004 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_004 (ofRust r.1)
    def keeps_005 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_005 (ofRust r.1)
    def keeps_006 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_006 (ofRust r.1)
    def keeps_007 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_007 (ofRust r.1)
    def keeps_008 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_008 (ofRust r.1)
    def keeps_009 (s : ROrder) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_009 (ofRust r.1)
    def reservation_keeps_001 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_001 (ofRust r.1)
    def reservation_keeps_002 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_002 (ofRust r.1)
    def reservation_keeps_003 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_003 (ofRust r.1)
    def reservation_keeps_004 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_004 (ofRust r.1)
    def reservation_keeps_005 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_005 (ofRust r.1)
    def reservation_keeps_006 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_006 (ofRust r.1)
    def reservation_keeps_007 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_007 (ofRust r.1)
    def reservation_keeps_008 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_008 (ofRust r.1)
    def reservation_keeps_009 (s : ROrder) (_ : order_saga_aggregates.order.ReservationResult) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_009 (ofRust r.1)
    def authorization_keeps_001 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_001 (ofRust r.1)
    def authorization_keeps_002 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_002 (ofRust r.1)
    def authorization_keeps_003 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_003 (ofRust r.1)
    def authorization_keeps_004 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_004 (ofRust r.1)
    def authorization_keeps_005 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_005 (ofRust r.1)
    def authorization_keeps_006 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_006 (ofRust r.1)
    def authorization_keeps_007 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_007 (ofRust r.1)
    def authorization_keeps_008 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_008 (ofRust r.1)
    def authorization_keeps_009 (s : ROrder) (_ : order_saga_aggregates.order.AuthorizationOutcome) (r : ROrder × Option REvent) : Bool := !valid s || inv_ord_009 (ofRust r.1)
    "#
}

/// Smart constructor for `OrderId` Domain Primitive; rejects the empty string with `None`.
#[leanfran::model(refines = order_spec::new_order_id, ensures(valid = order_spec::new_order_id_valid))]
pub fn new_order_id(value: String) -> Option<OrderId> {
    if value == String::new() {
        None
    } else {
        Some(OrderId { value })
    }
}

/// Smart constructor for `CustomerId` Domain Primitive; rejects the empty string with `None`.
#[leanfran::model(refines = order_spec::new_customer_id, ensures(valid = order_spec::new_customer_id_valid))]
pub fn new_customer_id(value: String) -> Option<CustomerId> {
    if value == String::new() {
        None
    } else {
        Some(CustomerId { value })
    }
}

/// Smart constructor for `Sku` Domain Primitive; rejects the empty string with `None`.
#[leanfran::model(refines = order_spec::new_sku, ensures(valid = order_spec::new_sku_valid))]
pub fn new_sku(value: String) -> Option<Sku> {
    if value == String::new() {
        None
    } else {
        Some(Sku { value })
    }
}

/// Smart constructor for `Quantity` Domain Primitive; rejects values below 1 with `None`.
#[leanfran::model(refines = order_spec::new_quantity, ensures(valid = order_spec::new_quantity_valid))]
pub fn new_quantity(value: i64) -> Option<Quantity> {
    if value < 1 {
        None
    } else {
        Some(Quantity { value })
    }
}

/// Smart constructor for `Money` Domain Primitive; rejects negative values with `None`.
#[leanfran::model(refines = order_spec::new_money, ensures(valid = order_spec::new_money_valid))]
pub fn new_money(value: i64) -> Option<Money> {
    if value < 0 {
        None
    } else {
        Some(Money { value })
    }
}

/// `place(orderId, customerId, sku, quantity, amount)`: a new order waiting for its reservation, or
/// `None` when the quantity or the amount is below 1.
#[leanfran::model(refines = order_spec::place, strategy = crate::order::strategies::place_input, ensures(inv_ord_001 = order_spec::placed_001, inv_ord_002 = order_spec::placed_002, inv_ord_003 = order_spec::placed_003, inv_ord_004 = order_spec::placed_004, inv_ord_005 = order_spec::placed_005, inv_ord_006 = order_spec::placed_006, inv_ord_007 = order_spec::placed_007, inv_ord_008 = order_spec::placed_008, inv_ord_009 = order_spec::placed_009))]
pub fn place(
    order_id: OrderId,
    customer_id: CustomerId,
    sku: Sku,
    quantity: Quantity,
    amount: Money,
) -> Option<(Order, OrderEvent)> {
    if quantity.value < 1 || amount.value < 1 {
        return None;
    }
    let e = OrderEvent::OrderPlaced {
        order_id: order_id.clone(),
        sku: sku.clone(),
        quantity,
        amount,
    };
    let o = Order {
        order_id,
        customer_id,
        sku,
        quantity,
        amount,
        status: OrderStatus::Reserving,
        cancel_requested: false,
        reservation_step: ReservationStep::Requested,
        authorization_step: AuthorizationStep::NotRequested,
        failure_reason: FailureReason::None,
    };
    Some((o, e))
}

/// `requestCancel()`: records the request before authorization and compensates an AUTHORIZED order.
#[leanfran::model(refines = order_spec::request_cancel, strategy = crate::order::strategies::order, ensures(inv_ord_001 = order_spec::cancel_keeps_001, inv_ord_002 = order_spec::cancel_keeps_002, inv_ord_003 = order_spec::cancel_keeps_003, inv_ord_004 = order_spec::cancel_keeps_004, inv_ord_005 = order_spec::cancel_keeps_005, inv_ord_006 = order_spec::cancel_keeps_006, inv_ord_007 = order_spec::cancel_keeps_007, inv_ord_008 = order_spec::cancel_keeps_008, inv_ord_009 = order_spec::cancel_keeps_009))]
pub fn request_cancel(o: Order) -> (Order, OrderEvent) {
    if o.cancel_requested {
        let e = OrderEvent::CancellationRequested {
            order_id: o.order_id.clone(),
            status_at_request: o.status,
        };
        return (o, e);
    }
    match o.failure_reason {
        FailureReason::None => {}
        _ => {
            let e = OrderEvent::CancellationRejected {
                order_id: o.order_id.clone(),
                reason: RejectionReason::Failed,
            };
            return (o, e);
        }
    }
    match o.status {
        OrderStatus::Reserving | OrderStatus::Authorizing => {
            let e = OrderEvent::CancellationRequested {
                order_id: o.order_id.clone(),
                status_at_request: o.status,
            };
            (
                Order {
                    cancel_requested: true,
                    ..o
                },
                e,
            )
        }
        OrderStatus::Authorized => {
            let e = OrderEvent::CancellationRequested {
                order_id: o.order_id.clone(),
                status_at_request: o.status,
            };
            (
                Order {
                    cancel_requested: true,
                    status: OrderStatus::Compensating,
                    authorization_step: AuthorizationStep::VoidRequested,
                    ..o
                },
                e,
            )
        }
        OrderStatus::Confirmed => {
            let e = OrderEvent::CancellationRejected {
                order_id: o.order_id.clone(),
                reason: RejectionReason::Confirmed,
            };
            (o, e)
        }
        _ => {
            let e = OrderEvent::CancellationRejected {
                order_id: o.order_id.clone(),
                reason: RejectionReason::Failed,
            };
            (o, e)
        }
    }
}

/// `recordReservationResult(result)`: only for a RESERVING order.
#[leanfran::model(refines = order_spec::record_reservation_result, strategy = crate::order::strategies::with_reservation, ensures(inv_ord_001 = order_spec::reservation_keeps_001, inv_ord_002 = order_spec::reservation_keeps_002, inv_ord_003 = order_spec::reservation_keeps_003, inv_ord_004 = order_spec::reservation_keeps_004, inv_ord_005 = order_spec::reservation_keeps_005, inv_ord_006 = order_spec::reservation_keeps_006, inv_ord_007 = order_spec::reservation_keeps_007, inv_ord_008 = order_spec::reservation_keeps_008, inv_ord_009 = order_spec::reservation_keeps_009))]
pub fn record_reservation_result(o: Order, r: ReservationResult) -> (Order, Option<OrderEvent>) {
    match o.status {
        OrderStatus::Reserving => match r {
            ReservationResult::Held => {
                if o.cancel_requested {
                    (
                        Order {
                            status: OrderStatus::Compensating,
                            reservation_step: ReservationStep::ReleaseRequested,
                            ..o
                        },
                        None,
                    )
                } else {
                    (
                        Order {
                            status: OrderStatus::Authorizing,
                            reservation_step: ReservationStep::Held,
                            authorization_step: AuthorizationStep::Requested,
                            ..o
                        },
                        None,
                    )
                }
            }
            ReservationResult::Rejected => {
                if o.cancel_requested {
                    let e = OrderEvent::OrderCancelled {
                        order_id: o.order_id.clone(),
                    };
                    (
                        Order {
                            status: OrderStatus::Cancelled,
                            reservation_step: ReservationStep::Rejected,
                            ..o
                        },
                        Some(e),
                    )
                } else {
                    let e = OrderEvent::OrderFailed {
                        order_id: o.order_id.clone(),
                        failure_reason: FailureReason::OutOfStock,
                    };
                    (
                        Order {
                            status: OrderStatus::Failed,
                            reservation_step: ReservationStep::Rejected,
                            failure_reason: FailureReason::OutOfStock,
                            ..o
                        },
                        Some(e),
                    )
                }
            }
        },
        _ => (o, None),
    }
}

/// `recordAuthorizationResult(result)`: only for an AUTHORIZING order.
#[leanfran::model(refines = order_spec::record_authorization_result, strategy = crate::order::strategies::with_authorization, ensures(inv_ord_001 = order_spec::authorization_keeps_001, inv_ord_002 = order_spec::authorization_keeps_002, inv_ord_003 = order_spec::authorization_keeps_003, inv_ord_004 = order_spec::authorization_keeps_004, inv_ord_005 = order_spec::authorization_keeps_005, inv_ord_006 = order_spec::authorization_keeps_006, inv_ord_007 = order_spec::authorization_keeps_007, inv_ord_008 = order_spec::authorization_keeps_008, inv_ord_009 = order_spec::authorization_keeps_009))]
pub fn record_authorization_result(
    o: Order,
    r: AuthorizationOutcome,
) -> (Order, Option<OrderEvent>) {
    match o.status {
        OrderStatus::Authorizing => match r {
            AuthorizationOutcome::Unknown => (
                Order {
                    authorization_step: AuthorizationStep::Unknown,
                    ..o
                },
                None,
            ),
            AuthorizationOutcome::Authorized => {
                if o.cancel_requested {
                    (
                        Order {
                            status: OrderStatus::Compensating,
                            authorization_step: AuthorizationStep::VoidRequested,
                            ..o
                        },
                        None,
                    )
                } else {
                    (
                        Order {
                            status: OrderStatus::Authorized,
                            authorization_step: AuthorizationStep::Authorized,
                            ..o
                        },
                        None,
                    )
                }
            }
            AuthorizationOutcome::Declined => {
                let failure_reason = if o.cancel_requested {
                    FailureReason::None
                } else {
                    FailureReason::AuthorizationDeclined
                };
                (
                    Order {
                        status: OrderStatus::Compensating,
                        authorization_step: AuthorizationStep::Declined,
                        reservation_step: ReservationStep::ReleaseRequested,
                        failure_reason,
                        ..o
                    },
                    None,
                )
            }
        },
        _ => (o, None),
    }
}

/// `confirm()`: the pivot, only for an AUTHORIZED order.
#[leanfran::model(refines = order_spec::confirm, strategy = crate::order::strategies::order, ensures(inv_ord_001 = order_spec::keeps_001, inv_ord_002 = order_spec::keeps_002, inv_ord_003 = order_spec::keeps_003, inv_ord_004 = order_spec::keeps_004, inv_ord_005 = order_spec::keeps_005, inv_ord_006 = order_spec::keeps_006, inv_ord_007 = order_spec::keeps_007, inv_ord_008 = order_spec::keeps_008, inv_ord_009 = order_spec::keeps_009))]
pub fn confirm(o: Order) -> (Order, Option<OrderEvent>) {
    match o.status {
        OrderStatus::Authorized => {
            let e = OrderEvent::OrderConfirmed {
                order_id: o.order_id.clone(),
                amount: o.amount,
            };
            (
                Order {
                    status: OrderStatus::Confirmed,
                    authorization_step: AuthorizationStep::CaptureRequested,
                    ..o
                },
                Some(e),
            )
        }
        _ => (o, None),
    }
}

/// `recordCaptured()`: only while the capture is requested.
#[leanfran::model(refines = order_spec::record_captured, strategy = crate::order::strategies::order, ensures(inv_ord_001 = order_spec::keeps_001, inv_ord_002 = order_spec::keeps_002, inv_ord_003 = order_spec::keeps_003, inv_ord_004 = order_spec::keeps_004, inv_ord_005 = order_spec::keeps_005, inv_ord_006 = order_spec::keeps_006, inv_ord_007 = order_spec::keeps_007, inv_ord_008 = order_spec::keeps_008, inv_ord_009 = order_spec::keeps_009))]
pub fn record_captured(o: Order) -> (Order, Option<OrderEvent>) {
    match o.authorization_step {
        AuthorizationStep::CaptureRequested => (
            Order {
                authorization_step: AuthorizationStep::Captured,
                ..o
            },
            None,
        ),
        _ => (o, None),
    }
}

/// `recordVoided()`: only while the void is requested; then the stock is released.
#[leanfran::model(refines = order_spec::record_voided, strategy = crate::order::strategies::order, ensures(inv_ord_001 = order_spec::keeps_001, inv_ord_002 = order_spec::keeps_002, inv_ord_003 = order_spec::keeps_003, inv_ord_004 = order_spec::keeps_004, inv_ord_005 = order_spec::keeps_005, inv_ord_006 = order_spec::keeps_006, inv_ord_007 = order_spec::keeps_007, inv_ord_008 = order_spec::keeps_008, inv_ord_009 = order_spec::keeps_009))]
pub fn record_voided(o: Order) -> (Order, Option<OrderEvent>) {
    match o.authorization_step {
        AuthorizationStep::VoidRequested => (
            Order {
                authorization_step: AuthorizationStep::Voided,
                reservation_step: ReservationStep::ReleaseRequested,
                ..o
            },
            None,
        ),
        _ => (o, None),
    }
}

/// `recordReleased()`: only while the release is requested; the order ends CANCELLED or FAILED.
#[leanfran::model(refines = order_spec::record_released, strategy = crate::order::strategies::order, ensures(inv_ord_001 = order_spec::keeps_001, inv_ord_002 = order_spec::keeps_002, inv_ord_003 = order_spec::keeps_003, inv_ord_004 = order_spec::keeps_004, inv_ord_005 = order_spec::keeps_005, inv_ord_006 = order_spec::keeps_006, inv_ord_007 = order_spec::keeps_007, inv_ord_008 = order_spec::keeps_008, inv_ord_009 = order_spec::keeps_009))]
pub fn record_released(o: Order) -> (Order, Option<OrderEvent>) {
    match o.reservation_step {
        ReservationStep::ReleaseRequested => {
            if o.cancel_requested {
                let e = OrderEvent::OrderCancelled {
                    order_id: o.order_id.clone(),
                };
                (
                    Order {
                        reservation_step: ReservationStep::Released,
                        status: OrderStatus::Cancelled,
                        ..o
                    },
                    Some(e),
                )
            } else {
                let e = OrderEvent::OrderFailed {
                    order_id: o.order_id.clone(),
                    failure_reason: o.failure_reason,
                };
                (
                    Order {
                        reservation_step: ReservationStep::Released,
                        status: OrderStatus::Failed,
                        ..o
                    },
                    Some(e),
                )
            }
        }
        _ => (o, None),
    }
}

/// The inputs of the random tests that `cargo test` runs against the Lean specs.
#[cfg(test)]
pub(crate) mod strategies {
    use super::*;
    use leanfran::check::proptest::prelude::*;

    pub fn order() -> impl Strategy<Value = Order> {
        let status = prop_oneof![
            Just(OrderStatus::Reserving),
            Just(OrderStatus::Authorizing),
            Just(OrderStatus::Authorized),
            Just(OrderStatus::Confirmed),
            Just(OrderStatus::Compensating),
            Just(OrderStatus::Cancelled),
            Just(OrderStatus::Failed),
        ];
        let reservation = prop_oneof![
            Just(ReservationStep::Requested),
            Just(ReservationStep::Held),
            Just(ReservationStep::Rejected),
            Just(ReservationStep::ReleaseRequested),
            Just(ReservationStep::Released),
        ];
        let authorization = prop_oneof![
            Just(AuthorizationStep::NotRequested),
            Just(AuthorizationStep::Requested),
            Just(AuthorizationStep::Unknown),
            Just(AuthorizationStep::Authorized),
            Just(AuthorizationStep::Declined),
            Just(AuthorizationStep::VoidRequested),
            Just(AuthorizationStep::Voided),
            Just(AuthorizationStep::CaptureRequested),
            Just(AuthorizationStep::Captured),
        ];
        let failure = prop_oneof![
            Just(FailureReason::None),
            Just(FailureReason::OutOfStock),
            Just(FailureReason::AuthorizationDeclined),
        ];
        (
            0u8..3,
            -1i64..5,
            0i64..1000,
            status,
            any::<bool>(),
            reservation,
            authorization,
            failure,
        )
            .prop_map(
                |(
                    id,
                    quantity,
                    amount,
                    status,
                    cancel_requested,
                    reservation_step,
                    authorization_step,
                    failure_reason,
                )| Order {
                    order_id: OrderId {
                        value: format!("o-{id}"),
                    },
                    customer_id: CustomerId {
                        value: "c-1".into(),
                    },
                    sku: Sku {
                        value: "sku-1".into(),
                    },
                    quantity: Quantity { value: quantity },
                    amount: Money { value: amount },
                    status,
                    cancel_requested,
                    reservation_step,
                    authorization_step,
                    failure_reason,
                },
            )
    }

    pub fn place_input() -> impl Strategy<Value = (OrderId, CustomerId, Sku, Quantity, Money)> {
        (0u8..3, -1i64..5, 0i64..1000).prop_map(|(id, q, a)| {
            (
                OrderId {
                    value: format!("o-{id}"),
                },
                CustomerId {
                    value: "c-1".into(),
                },
                Sku {
                    value: "sku-1".into(),
                },
                Quantity { value: q },
                Money { value: a },
            )
        })
    }

    pub fn with_reservation() -> impl Strategy<Value = (Order, ReservationResult)> {
        (
            order(),
            prop_oneof![
                Just(ReservationResult::Held),
                Just(ReservationResult::Rejected)
            ],
        )
    }

    pub fn with_authorization() -> impl Strategy<Value = (Order, AuthorizationOutcome)> {
        (
            order(),
            prop_oneof![
                Just(AuthorizationOutcome::Authorized),
                Just(AuthorizationOutcome::Declined),
                Just(AuthorizationOutcome::Unknown),
            ],
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domain_primitive_constructors_reject_invalid() {
        assert!(new_order_id(String::new()).is_none());
        let id = new_order_id("o-1".into()).unwrap();
        assert_eq!(id.as_str(), "o-1");

        assert!(new_customer_id(String::new()).is_none());
        assert_eq!(new_customer_id("c-1".into()).unwrap().as_str(), "c-1");

        assert!(new_sku(String::new()).is_none());
        assert_eq!(new_sku("sku-1".into()).unwrap().as_str(), "sku-1");

        assert!(new_quantity(0).is_none());
        assert_eq!(new_quantity(1).unwrap().value(), 1);

        assert!(new_money(-1).is_none());
        assert_eq!(new_money(0).unwrap().value(), 0);
    }

    #[test]
    fn an_order_runs_the_saga_to_confirmation_and_rejects_a_later_cancel() {
        let o1 = new_order_id("o-1".into()).unwrap();
        let c1 = new_customer_id("c-1".into()).unwrap();
        let s1 = new_sku("sku-1".into()).unwrap();
        let q2 = new_quantity(2).unwrap();
        let m500 = new_money(500).unwrap();
        let (o, _) = place(o1.clone(), c1, s1, q2, m500).unwrap();
        let (o, _) = record_reservation_result(o, ReservationResult::Held);
        let (o, _) = record_authorization_result(o, AuthorizationOutcome::Authorized);
        let (o, e) = confirm(o);
        assert_eq!(o.status, OrderStatus::Confirmed);
        assert_eq!(
            e,
            Some(OrderEvent::OrderConfirmed {
                order_id: o1.clone(),
                amount: m500
            })
        );
        let (after, rejected) = request_cancel(o.clone());
        assert_eq!(after, o);
        assert_eq!(
            rejected,
            OrderEvent::CancellationRejected {
                order_id: o1,
                reason: RejectionReason::Confirmed
            }
        );
    }

    #[test]
    fn a_cancel_request_on_an_authorized_order_compensates_it() {
        let o2 = new_order_id("o-2".into()).unwrap();
        let c1 = new_customer_id("c-1".into()).unwrap();
        let s1 = new_sku("sku-1".into()).unwrap();
        let q1 = new_quantity(1).unwrap();
        let m100 = new_money(100).unwrap();
        let (o, _) = place(o2.clone(), c1.clone(), s1.clone(), q1, m100).unwrap();
        let (o, _) = record_reservation_result(o, ReservationResult::Held);
        let (o, _) = record_authorization_result(o, AuthorizationOutcome::Authorized);
        let (o, _) = request_cancel(o);
        assert_eq!(o.authorization_step, AuthorizationStep::VoidRequested);
        let (o, _) = record_voided(o);
        let (o, e) = record_released(o);
        assert_eq!(o.status, OrderStatus::Cancelled);
        assert_eq!(e, Some(OrderEvent::OrderCancelled { order_id: o2 }));
        assert!(place(
            new_order_id("o-3".into()).unwrap(),
            c1.clone(),
            s1.clone(),
            Quantity { value: 0 },
            m100
        )
        .is_none());
        assert!(place(
            new_order_id("o-4".into()).unwrap(),
            c1,
            s1,
            q1,
            new_money(0).unwrap()
        )
        .is_none());
    }
}
