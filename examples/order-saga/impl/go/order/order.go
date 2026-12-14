// Package order is the Order aggregate of srs.md as pure functions, verified against
// OrderSaga.Order of ../../lean through leanfran. As in package payment, an event is a struct with a
// kind and the fields of every kind, and a refused command returns false.
package order

import "github.com/conao3/leanfran-go"

var _ = leanfran.Lean(`
open OrderSaga.Order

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

/-- The CustomerId Domain Primitive as Go holds it. -/
structure CustomerId where
  value : String
  deriving DecidableEq

def newCustomerIdSpec (s : String) : CustomerId × Bool :=
  match OrderSaga.CustomerId.mk? s with
  | some id => (⟨id.value⟩, true)
  | none => (⟨""⟩, false)

def newCustomerIdValid (_ : String) (r : CustomerId × Bool) : Bool :=
  !r.2 || OrderSaga.CustomerId.isValid ⟨r.1.value⟩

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

/-- The Money Domain Primitive as Go holds it. -/
structure Money where
  value : Int64
  deriving DecidableEq

def newMoneySpec (n : Int64) : Money × Bool :=
  match OrderSaga.Money.mk? n.toInt with
  | some m => (⟨Int64.ofInt m.value⟩, true)
  | none => (⟨0⟩, false)

def newMoneyValid (_ : Int64) (r : Money × Bool) : Bool :=
  !r.2 || OrderSaga.Money.isValid ⟨r.1.value.toInt⟩

/-- The order as Go holds it. -/
structure OrderGo where
  orderId : OrderId
  customerId : CustomerId
  sku : Sku
  quantity : Quantity
  amount : Money
  status : OrderStatus
  cancelRequested : Bool
  reservationStep : ReservationStep
  authorizationStep : AuthorizationStep
  failureReason : FailureReason

/-- The kind of an event; none stands for no event. -/
inductive Kind where
  | none
  | orderPlaced
  | cancellationRequested
  | cancellationRejected
  | orderConfirmed
  | orderCancelled
  | orderFailed
  deriving DecidableEq

/-- An event of OrderSaga.Order, or none: the fields that its kind does not have are zero. -/
structure EventGo where
  kind : Kind
  orderId : OrderId
  sku : Sku
  quantity : Quantity
  amount : Money
  statusAtRequest : OrderStatus
  reason : RejectionReason
  failureReason : FailureReason

def ofGo (o : OrderGo) : Order String :=
  { orderId := o.orderId.value, customerId := o.customerId.value, sku := o.sku.value,
    quantity := o.quantity.value.toInt, amount := o.amount.value.toInt, status := o.status,
    cancelRequested := o.cancelRequested, reservationStep := o.reservationStep,
    authorizationStep := o.authorizationStep, failureReason := o.failureReason }

def toGo (o : Order String) : OrderGo :=
  { orderId := ⟨o.orderId⟩, customerId := ⟨o.customerId⟩, sku := ⟨o.sku⟩,
    quantity := ⟨Int64.ofInt o.quantity⟩, amount := ⟨Int64.ofInt o.amount⟩, status := o.status,
    cancelRequested := o.cancelRequested, reservationStep := o.reservationStep,
    authorizationStep := o.authorizationStep, failureReason := o.failureReason }

def noEvent : EventGo := ⟨.none, ⟨""⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, .reserving, .confirmed, .none⟩

def eventToGo : Option (OrderEvent String) → EventGo
  | none => noEvent
  | some (.orderPlaced o s q a) => ⟨.orderPlaced, ⟨o⟩, ⟨s⟩, ⟨Int64.ofInt q⟩, ⟨Int64.ofInt a⟩, .reserving, .confirmed, .none⟩
  | some (.cancellationRequested o s) => ⟨.cancellationRequested, ⟨o⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, s, .confirmed, .none⟩
  | some (.cancellationRejected o r) => ⟨.cancellationRejected, ⟨o⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, .reserving, r, .none⟩
  | some (.orderConfirmed o a) => ⟨.orderConfirmed, ⟨o⟩, ⟨""⟩, ⟨0⟩, ⟨Int64.ofInt a⟩, .reserving, .confirmed, .none⟩
  | some (.orderCancelled o) => ⟨.orderCancelled, ⟨o⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, .reserving, .confirmed, .none⟩
  | some (.orderFailed o f) => ⟨.orderFailed, ⟨o⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, .reserving, .confirmed, f⟩

def lift (f : Order String → Order String × Option (OrderEvent String)) (o : OrderGo) : OrderGo × EventGo :=
  let r := f (ofGo o)
  (toGo r.1, eventToGo r.2)

/-- The zero OrderGo, which a refused place returns. -/
def zero : OrderGo := ⟨⟨""⟩, ⟨""⟩, ⟨""⟩, ⟨0⟩, ⟨0⟩, .reserving, false, .requested, .notRequested, .none⟩

/-- INV-ORD-001 to INV-ORD-009 and the strengthening of OrderSaga/OrderProofs.lean. Every ensures
assumes them of the input state: Go's random tests rarely draw such an order, so it is no requires. -/
def valid (o : OrderGo) : Bool := Inv (ofGo o)

def placeSpec (orderId : OrderId) (customerId : CustomerId) (sku : Sku) (quantity : Quantity) (amount : Money) : OrderGo × EventGo × Bool :=
  match place orderId.value customerId.value sku.value quantity.value.toInt amount.value.toInt with
  | some (o, e) => (toGo o, eventToGo (some e), true)
  | none => (zero, noEvent, false)
def requestCancelSpec (o : OrderGo) : OrderGo × EventGo :=
  let r := requestCancel (ofGo o)
  (toGo r.1, eventToGo (some r.2))
def recordReservationResultSpec (o : OrderGo) (r : ReservationResult) : OrderGo × EventGo :=
  lift (recordReservationResult · r) o
def recordAuthorizationResultSpec (o : OrderGo) (r : AuthorizationOutcome) : OrderGo × EventGo :=
  lift (recordAuthorizationResult · r) o
def confirmSpec (o : OrderGo) : OrderGo × EventGo := lift (confirm ·) o
def recordCapturedSpec (o : OrderGo) : OrderGo × EventGo := lift (recordCaptured ·) o
def recordVoidedSpec (o : OrderGo) : OrderGo × EventGo := lift (recordVoided ·) o
def recordReleasedSpec (o : OrderGo) : OrderGo × EventGo := lift (recordReleased ·) o

-- The postconditions: each INV-ORD-* of the next state, one set per argument list.
def placeInvOrd001 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_001 (ofGo r.1)
def placeInvOrd002 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_002 (ofGo r.1)
def placeInvOrd003 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_003 (ofGo r.1)
def placeInvOrd004 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_004 (ofGo r.1)
def placeInvOrd005 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_005 (ofGo r.1)
def placeInvOrd006 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_006 (ofGo r.1)
def placeInvOrd007 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_007 (ofGo r.1)
def placeInvOrd008 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_008 (ofGo r.1)
def placeInvOrd009 (_ : OrderId) (_ : CustomerId) (_ : Sku) (_ : Quantity) (_ : Money) (r : OrderGo × EventGo × Bool) : Bool := !r.2.2 || inv_ord_009 (ofGo r.1)
def cancelInvOrd001 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_001 (ofGo r.1)
def cancelInvOrd002 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_002 (ofGo r.1)
def cancelInvOrd003 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_003 (ofGo r.1)
def cancelInvOrd004 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_004 (ofGo r.1)
def cancelInvOrd005 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_005 (ofGo r.1)
def cancelInvOrd006 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_006 (ofGo r.1)
def cancelInvOrd007 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_007 (ofGo r.1)
def cancelInvOrd008 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_008 (ofGo r.1)
def cancelInvOrd009 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_009 (ofGo r.1)
def invOrd001 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_001 (ofGo r.1)
def invOrd002 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_002 (ofGo r.1)
def invOrd003 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_003 (ofGo r.1)
def invOrd004 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_004 (ofGo r.1)
def invOrd005 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_005 (ofGo r.1)
def invOrd006 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_006 (ofGo r.1)
def invOrd007 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_007 (ofGo r.1)
def invOrd008 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_008 (ofGo r.1)
def invOrd009 (s : OrderGo) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_009 (ofGo r.1)
def reservationInvOrd001 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_001 (ofGo r.1)
def reservationInvOrd002 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_002 (ofGo r.1)
def reservationInvOrd003 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_003 (ofGo r.1)
def reservationInvOrd004 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_004 (ofGo r.1)
def reservationInvOrd005 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_005 (ofGo r.1)
def reservationInvOrd006 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_006 (ofGo r.1)
def reservationInvOrd007 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_007 (ofGo r.1)
def reservationInvOrd008 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_008 (ofGo r.1)
def reservationInvOrd009 (s : OrderGo) (_ : ReservationResult) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_009 (ofGo r.1)
def authorizationInvOrd001 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_001 (ofGo r.1)
def authorizationInvOrd002 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_002 (ofGo r.1)
def authorizationInvOrd003 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_003 (ofGo r.1)
def authorizationInvOrd004 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_004 (ofGo r.1)
def authorizationInvOrd005 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_005 (ofGo r.1)
def authorizationInvOrd006 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_006 (ofGo r.1)
def authorizationInvOrd007 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_007 (ofGo r.1)
def authorizationInvOrd008 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_008 (ofGo r.1)
def authorizationInvOrd009 (s : OrderGo) (_ : AuthorizationOutcome) (r : OrderGo × EventGo) : Bool := !valid s || inv_ord_009 (ofGo r.1)
`, leanfran.Imports("OrderSaga.OrderId", "OrderSaga.CustomerId", "OrderSaga.Sku", "OrderSaga.Quantity", "OrderSaga.Money", "OrderSaga.Order"))

// NewOrderId validates a non-empty order identifier and wraps it as an OrderId Domain Primitive.
//
//leanfran:model refines=newOrderIdSpec ensures=valid:newOrderIdValid
func NewOrderId(s string) (OrderId, bool) {
	if s == "" {
		return OrderId{}, false
	}
	return OrderId{Value: s}, true
}

// NewCustomerId validates a non-empty customer identifier and wraps it as a CustomerId Domain Primitive.
//
//leanfran:model refines=newCustomerIdSpec ensures=valid:newCustomerIdValid
func NewCustomerId(s string) (CustomerId, bool) {
	if s == "" {
		return CustomerId{}, false
	}
	return CustomerId{Value: s}, true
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

// NewMoney validates a non-negative monetary amount (>= 0) and wraps it as a Money Domain Primitive.
//
//leanfran:model refines=newMoneySpec ensures=valid:newMoneyValid
func NewMoney(n int64) (Money, bool) {
	if n < 0 {
		return Money{}, false
	}
	return Money{Value: n}, true
}

// Place creates an order waiting for its reservation; false when the quantity or the amount is below 1.
//
//leanfran:model refines=placeSpec ensures=inv_ord_001:placeInvOrd001,inv_ord_002:placeInvOrd002,inv_ord_003:placeInvOrd003,inv_ord_004:placeInvOrd004,inv_ord_005:placeInvOrd005,inv_ord_006:placeInvOrd006,inv_ord_007:placeInvOrd007,inv_ord_008:placeInvOrd008,inv_ord_009:placeInvOrd009
func Place(orderID OrderId, customerID CustomerId, sku Sku, quantity Quantity, amount Money) (OrderGo, EventGo, bool) {
	if quantity.Value < 1 || amount.Value < 1 {
		return OrderGo{}, EventGo{Kind: KindNone()}, false
	}
	o := OrderGo{OrderId: orderID, CustomerId: customerID, Sku: sku, Quantity: quantity, Amount: amount, Status: OrderSagaOrderOrderStatusReserving(), CancelRequested: false, ReservationStep: OrderSagaOrderReservationStepRequested(), AuthorizationStep: OrderSagaOrderAuthorizationStepNotRequested(), FailureReason: OrderSagaOrderFailureReasonNone()}
	return o, EventGo{Kind: KindOrderPlaced(), OrderId: orderID, Sku: sku, Quantity: quantity, Amount: amount}, true
}

// RequestCancel records a cancel request before authorization and compensates an AUTHORIZED order.
//
//leanfran:model refines=requestCancelSpec ensures=inv_ord_001:cancelInvOrd001,inv_ord_002:cancelInvOrd002,inv_ord_003:cancelInvOrd003,inv_ord_004:cancelInvOrd004,inv_ord_005:cancelInvOrd005,inv_ord_006:cancelInvOrd006,inv_ord_007:cancelInvOrd007,inv_ord_008:cancelInvOrd008,inv_ord_009:cancelInvOrd009
func RequestCancel(o OrderGo) (OrderGo, EventGo) {
	if o.CancelRequested {
		return o, EventGo{Kind: KindCancellationRequested(), OrderId: o.OrderId, StatusAtRequest: o.Status}
	}
	if o.FailureReason != OrderSagaOrderFailureReasonNone() {
		return o, EventGo{Kind: KindCancellationRejected(), OrderId: o.OrderId, Reason: OrderSagaOrderRejectionReasonFailed()}
	}
	switch o.Status {
	case OrderSagaOrderOrderStatusReserving(), OrderSagaOrderOrderStatusAuthorizing():
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: o.Status, CancelRequested: true, ReservationStep: o.ReservationStep, AuthorizationStep: o.AuthorizationStep, FailureReason: o.FailureReason}, EventGo{Kind: KindCancellationRequested(), OrderId: o.OrderId, StatusAtRequest: o.Status}
	case OrderSagaOrderOrderStatusAuthorized():
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCompensating(), CancelRequested: true, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepVoidRequested(), FailureReason: o.FailureReason}, EventGo{Kind: KindCancellationRequested(), OrderId: o.OrderId, StatusAtRequest: o.Status}
	case OrderSagaOrderOrderStatusConfirmed():
		return o, EventGo{Kind: KindCancellationRejected(), OrderId: o.OrderId, Reason: OrderSagaOrderRejectionReasonConfirmed()}
	default:
		return o, EventGo{Kind: KindCancellationRejected(), OrderId: o.OrderId, Reason: OrderSagaOrderRejectionReasonFailed()}
	}
}

// RecordReservationResult applies the result of the reservation to a RESERVING order.
//
//leanfran:model refines=recordReservationResultSpec ensures=inv_ord_001:reservationInvOrd001,inv_ord_002:reservationInvOrd002,inv_ord_003:reservationInvOrd003,inv_ord_004:reservationInvOrd004,inv_ord_005:reservationInvOrd005,inv_ord_006:reservationInvOrd006,inv_ord_007:reservationInvOrd007,inv_ord_008:reservationInvOrd008,inv_ord_009:reservationInvOrd009
func RecordReservationResult(o OrderGo, r OrderSagaOrderReservationResult) (OrderGo, EventGo) {
	if o.Status != OrderSagaOrderOrderStatusReserving() {
		return o, EventGo{Kind: KindNone()}
	}
	if r == OrderSagaOrderReservationResultHeld() {
		if o.CancelRequested {
			return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCompensating(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepReleaseRequested(), AuthorizationStep: o.AuthorizationStep, FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
		}
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusAuthorizing(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepHeld(), AuthorizationStep: OrderSagaOrderAuthorizationStepRequested(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
	}
	if o.CancelRequested {
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCancelled(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepRejected(), AuthorizationStep: o.AuthorizationStep, FailureReason: o.FailureReason}, EventGo{Kind: KindOrderCancelled(), OrderId: o.OrderId}
	}
	return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusFailed(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepRejected(), AuthorizationStep: o.AuthorizationStep, FailureReason: OrderSagaOrderFailureReasonOutOfStock()}, EventGo{Kind: KindOrderFailed(), OrderId: o.OrderId, FailureReason: OrderSagaOrderFailureReasonOutOfStock()}
}

// RecordAuthorizationResult applies the result of the authorization to an AUTHORIZING order.
//
//leanfran:model refines=recordAuthorizationResultSpec ensures=inv_ord_001:authorizationInvOrd001,inv_ord_002:authorizationInvOrd002,inv_ord_003:authorizationInvOrd003,inv_ord_004:authorizationInvOrd004,inv_ord_005:authorizationInvOrd005,inv_ord_006:authorizationInvOrd006,inv_ord_007:authorizationInvOrd007,inv_ord_008:authorizationInvOrd008,inv_ord_009:authorizationInvOrd009
func RecordAuthorizationResult(o OrderGo, r OrderSagaOrderAuthorizationOutcome) (OrderGo, EventGo) {
	if o.Status != OrderSagaOrderOrderStatusAuthorizing() {
		return o, EventGo{Kind: KindNone()}
	}
	switch r {
	case OrderSagaOrderAuthorizationOutcomeUnknown():
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: o.Status, CancelRequested: o.CancelRequested, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepUnknown(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
	case OrderSagaOrderAuthorizationOutcomeAuthorized():
		if o.CancelRequested {
			return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCompensating(), CancelRequested: o.CancelRequested, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepVoidRequested(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
		}
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusAuthorized(), CancelRequested: o.CancelRequested, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepAuthorized(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
	default:
		reason := OrderSagaOrderFailureReasonAuthorizationDeclined()
		if o.CancelRequested {
			reason = OrderSagaOrderFailureReasonNone()
		}
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCompensating(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepReleaseRequested(), AuthorizationStep: OrderSagaOrderAuthorizationStepDeclined(), FailureReason: reason}, EventGo{Kind: KindNone()}
	}
}

// Confirm is the pivot: an AUTHORIZED order becomes CONFIRMED and asks for the capture.
//
//leanfran:model refines=confirmSpec ensures=inv_ord_001:invOrd001,inv_ord_002:invOrd002,inv_ord_003:invOrd003,inv_ord_004:invOrd004,inv_ord_005:invOrd005,inv_ord_006:invOrd006,inv_ord_007:invOrd007,inv_ord_008:invOrd008,inv_ord_009:invOrd009
func Confirm(o OrderGo) (OrderGo, EventGo) {
	if o.Status != OrderSagaOrderOrderStatusAuthorized() {
		return o, EventGo{Kind: KindNone()}
	}
	return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusConfirmed(), CancelRequested: o.CancelRequested, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepCaptureRequested(), FailureReason: o.FailureReason}, EventGo{Kind: KindOrderConfirmed(), OrderId: o.OrderId, Amount: o.Amount}
}

// RecordCaptured records the capture while it is requested.
//
//leanfran:model refines=recordCapturedSpec ensures=inv_ord_001:invOrd001,inv_ord_002:invOrd002,inv_ord_003:invOrd003,inv_ord_004:invOrd004,inv_ord_005:invOrd005,inv_ord_006:invOrd006,inv_ord_007:invOrd007,inv_ord_008:invOrd008,inv_ord_009:invOrd009
func RecordCaptured(o OrderGo) (OrderGo, EventGo) {
	if o.AuthorizationStep != OrderSagaOrderAuthorizationStepCaptureRequested() {
		return o, EventGo{Kind: KindNone()}
	}
	return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: o.Status, CancelRequested: o.CancelRequested, ReservationStep: o.ReservationStep, AuthorizationStep: OrderSagaOrderAuthorizationStepCaptured(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
}

// RecordVoided records the void while it is requested; then the stock is released.
//
//leanfran:model refines=recordVoidedSpec ensures=inv_ord_001:invOrd001,inv_ord_002:invOrd002,inv_ord_003:invOrd003,inv_ord_004:invOrd004,inv_ord_005:invOrd005,inv_ord_006:invOrd006,inv_ord_007:invOrd007,inv_ord_008:invOrd008,inv_ord_009:invOrd009
func RecordVoided(o OrderGo) (OrderGo, EventGo) {
	if o.AuthorizationStep != OrderSagaOrderAuthorizationStepVoidRequested() {
		return o, EventGo{Kind: KindNone()}
	}
	return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: o.Status, CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepReleaseRequested(), AuthorizationStep: OrderSagaOrderAuthorizationStepVoided(), FailureReason: o.FailureReason}, EventGo{Kind: KindNone()}
}

// RecordReleased records the release while it is requested; the order ends CANCELLED or FAILED.
//
//leanfran:model refines=recordReleasedSpec ensures=inv_ord_001:invOrd001,inv_ord_002:invOrd002,inv_ord_003:invOrd003,inv_ord_004:invOrd004,inv_ord_005:invOrd005,inv_ord_006:invOrd006,inv_ord_007:invOrd007,inv_ord_008:invOrd008,inv_ord_009:invOrd009
func RecordReleased(o OrderGo) (OrderGo, EventGo) {
	if o.ReservationStep != OrderSagaOrderReservationStepReleaseRequested() {
		return o, EventGo{Kind: KindNone()}
	}
	if o.CancelRequested {
		return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusCancelled(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepReleased(), AuthorizationStep: o.AuthorizationStep, FailureReason: o.FailureReason}, EventGo{Kind: KindOrderCancelled(), OrderId: o.OrderId}
	}
	return OrderGo{OrderId: o.OrderId, CustomerId: o.CustomerId, Sku: o.Sku, Quantity: o.Quantity, Amount: o.Amount, Status: OrderSagaOrderOrderStatusFailed(), CancelRequested: o.CancelRequested, ReservationStep: OrderSagaOrderReservationStepReleased(), AuthorizationStep: o.AuthorizationStep, FailureReason: o.FailureReason}, EventGo{Kind: KindOrderFailed(), OrderId: o.OrderId, FailureReason: o.FailureReason}
}
