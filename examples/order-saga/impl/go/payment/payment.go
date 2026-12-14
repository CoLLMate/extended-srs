// Package payment is the Payment aggregate of srs.md as pure functions, verified against
// OrderSaga.Payment of ../../lean through leanfran.
//
// The Go subset of leanfran 0.16.0 has no inductive types with fields, pointers or Option in a
// verified function, so an event is a struct with a kind (KindNone when there is no event) and the
// fields of every kind, and a refused command returns false. The block converts the Go values to
// and from the values of the spec.
package payment

import "github.com/conao3/leanfran-go"

var _ = leanfran.Lean(`
open OrderSaga.Payment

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

/-- The PaymentId Domain Primitive as Go holds it. -/
structure PaymentId where
  value : String
  deriving DecidableEq

def newPaymentIdSpec (s : String) : PaymentId × Bool :=
  match OrderSaga.PaymentId.mk? s with
  | some id => (⟨id.value⟩, true)
  | none => (⟨""⟩, false)

def newPaymentIdValid (_ : String) (r : PaymentId × Bool) : Bool :=
  !r.2 || OrderSaga.PaymentId.isValid ⟨r.1.value⟩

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

/-- The payment as Go holds it. -/
structure PaymentGo where
  paymentId : PaymentId
  orderId : OrderId
  amount : Money
  status : PaymentStatus
  captureCount : UInt64

/-- The kind of an event; none stands for no event. -/
inductive Kind where
  | none
  | authorizationRequested
  | paymentAuthorized
  | authorizationDeclined
  | authorizationTimedOut
  | authorizationVoided
  | paymentCaptured
  deriving DecidableEq

/-- An event of OrderSaga.Payment, or none: the fields that its kind does not have are zero. -/
structure EventGo where
  kind : Kind
  orderId : OrderId
  amount : Money

def ofGo (p : PaymentGo) : Payment String :=
  { paymentId := p.paymentId.value, orderId := p.orderId.value, amount := p.amount.value.toInt,
    status := p.status, captureCount := p.captureCount.toNat }

def toGo (p : Payment String) : PaymentGo :=
  { paymentId := ⟨p.paymentId⟩, orderId := ⟨p.orderId⟩, amount := ⟨Int64.ofInt p.amount⟩,
    status := p.status, captureCount := UInt64.ofNat p.captureCount }

def eventToGo : Option (PaymentEvent String) → EventGo
  | none => ⟨.none, ⟨""⟩, ⟨0⟩⟩
  | some (.authorizationRequested o a) => ⟨.authorizationRequested, ⟨o⟩, ⟨Int64.ofInt a⟩⟩
  | some (.paymentAuthorized o) => ⟨.paymentAuthorized, ⟨o⟩, ⟨0⟩⟩
  | some (.authorizationDeclined o) => ⟨.authorizationDeclined, ⟨o⟩, ⟨0⟩⟩
  | some (.authorizationTimedOut o) => ⟨.authorizationTimedOut, ⟨o⟩, ⟨0⟩⟩
  | some (.authorizationVoided o) => ⟨.authorizationVoided, ⟨o⟩, ⟨0⟩⟩
  | some (.paymentCaptured o a) => ⟨.paymentCaptured, ⟨o⟩, ⟨Int64.ofInt a⟩⟩

def lift (f : Payment String → Payment String × Option (PaymentEvent String)) (p : PaymentGo) :
    PaymentGo × EventGo :=
  let r := f (ofGo p)
  (toGo r.1, eventToGo r.2)

/-- The zero PaymentGo, which a refused requestAuthorization returns. -/
def zero : PaymentGo := ⟨⟨""⟩, ⟨""⟩, ⟨0⟩, .authPending, 0⟩

/-- INV-PAY-001 to INV-PAY-003. Every ensures assumes them of the input state, as in package order. -/
def valid (p : PaymentGo) : Bool := Inv (ofGo p)

def requestAuthorizationSpec (paymentId : PaymentId) (orderId : OrderId) (amount : Money) : PaymentGo × EventGo × Bool :=
  match requestAuthorization paymentId.value orderId.value amount.value.toInt with
  | some (p, e) => (toGo p, eventToGo (some e), true)
  | none => (zero, eventToGo none, false)
def recordAuthorizationResultSpec (p : PaymentGo) (r : AuthorizationResult) : PaymentGo × EventGo :=
  lift (recordAuthorizationResult · r) p
def recordTimeoutSpec (p : PaymentGo) : PaymentGo × EventGo := lift (recordTimeout ·) p
def recordQueryResultSpec (p : PaymentGo) (r : QueryResult) : PaymentGo × EventGo :=
  lift (recordQueryResult · r) p
def captureSpec (p : PaymentGo) : PaymentGo × EventGo := lift (capture ·) p
def voidSpec (p : PaymentGo) : PaymentGo × EventGo := lift (void ·) p

-- The postconditions: each INV-PAY-* of the next state, one set per argument list.
def requestInvPay001 (_ : PaymentId) (_ : OrderId) (_ : Money) (r : PaymentGo × EventGo × Bool) : Bool := !r.2.2 || inv_pay_001 (ofGo r.1)
def requestInvPay002 (_ : PaymentId) (_ : OrderId) (_ : Money) (r : PaymentGo × EventGo × Bool) : Bool := !r.2.2 || inv_pay_002 (ofGo r.1)
def requestInvPay003 (_ : PaymentId) (_ : OrderId) (_ : Money) (r : PaymentGo × EventGo × Bool) : Bool := !r.2.2 || inv_pay_003 (ofGo r.1)
def invPay001 (s : PaymentGo) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_001 (ofGo r.1)
def invPay002 (s : PaymentGo) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_002 (ofGo r.1)
def invPay003 (s : PaymentGo) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_003 (ofGo r.1)
def resultInvPay001 (s : PaymentGo) (_ : AuthorizationResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_001 (ofGo r.1)
def resultInvPay002 (s : PaymentGo) (_ : AuthorizationResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_002 (ofGo r.1)
def resultInvPay003 (s : PaymentGo) (_ : AuthorizationResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_003 (ofGo r.1)
def queryInvPay001 (s : PaymentGo) (_ : QueryResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_001 (ofGo r.1)
def queryInvPay002 (s : PaymentGo) (_ : QueryResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_002 (ofGo r.1)
def queryInvPay003 (s : PaymentGo) (_ : QueryResult) (r : PaymentGo × EventGo) : Bool := !valid s || inv_pay_003 (ofGo r.1)
`, leanfran.Imports("OrderSaga.OrderId", "OrderSaga.PaymentId", "OrderSaga.Money", "OrderSaga.Payment"))

// NewOrderId validates a non-empty order identifier and wraps it as an OrderId Domain Primitive.
//
//leanfran:model refines=newOrderIdSpec ensures=valid:newOrderIdValid
func NewOrderId(s string) (OrderId, bool) {
	if s == "" {
		return OrderId{}, false
	}
	return OrderId{Value: s}, true
}

// NewPaymentId validates a non-empty payment identifier and wraps it as a PaymentId Domain Primitive.
//
//leanfran:model refines=newPaymentIdSpec ensures=valid:newPaymentIdValid
func NewPaymentId(s string) (PaymentId, bool) {
	if s == "" {
		return PaymentId{}, false
	}
	return PaymentId{Value: s}, true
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

// RequestAuthorization creates a payment waiting for the gateway; false when the amount is below 1.
//
//leanfran:model refines=requestAuthorizationSpec ensures=inv_pay_001:requestInvPay001,inv_pay_002:requestInvPay002,inv_pay_003:requestInvPay003
func RequestAuthorization(paymentID PaymentId, orderID OrderId, amount Money) (PaymentGo, EventGo, bool) {
	if amount.Value < 1 {
		return PaymentGo{}, EventGo{Kind: KindNone()}, false
	}
	p := PaymentGo{PaymentId: paymentID, OrderId: orderID, Amount: amount, Status: OrderSagaPaymentPaymentStatusAuthPending(), CaptureCount: 0}
	return p, EventGo{Kind: KindAuthorizationRequested(), OrderId: orderID, Amount: amount}, true
}

// RecordAuthorizationResult records the gateway's answer while the result is not known yet.
//
//leanfran:model refines=recordAuthorizationResultSpec ensures=inv_pay_001:resultInvPay001,inv_pay_002:resultInvPay002,inv_pay_003:resultInvPay003
func RecordAuthorizationResult(p PaymentGo, r OrderSagaPaymentAuthorizationResult) (PaymentGo, EventGo) {
	if p.Status != OrderSagaPaymentPaymentStatusAuthPending() && p.Status != OrderSagaPaymentPaymentStatusAuthUnknown() {
		return p, EventGo{Kind: KindNone()}
	}
	if r == OrderSagaPaymentAuthorizationResultAuthorized() {
		next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusAuthorized(), CaptureCount: p.CaptureCount}
		return next, EventGo{Kind: KindPaymentAuthorized(), OrderId: p.OrderId}
	}
	next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusDeclined(), CaptureCount: p.CaptureCount}
	return next, EventGo{Kind: KindAuthorizationDeclined(), OrderId: p.OrderId}
}

// RecordTimeout moves AUTH_PENDING to AUTH_UNKNOWN.
//
//leanfran:model refines=recordTimeoutSpec ensures=inv_pay_001:invPay001,inv_pay_002:invPay002,inv_pay_003:invPay003
func RecordTimeout(p PaymentGo) (PaymentGo, EventGo) {
	if p.Status != OrderSagaPaymentPaymentStatusAuthPending() {
		return p, EventGo{Kind: KindNone()}
	}
	next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusAuthUnknown(), CaptureCount: p.CaptureCount}
	return next, EventGo{Kind: KindAuthorizationTimedOut(), OrderId: p.OrderId}
}

// RecordQueryResult settles a payment whose result is not known yet with a definite answer.
//
//leanfran:model refines=recordQueryResultSpec ensures=inv_pay_001:queryInvPay001,inv_pay_002:queryInvPay002,inv_pay_003:queryInvPay003
func RecordQueryResult(p PaymentGo, r OrderSagaPaymentQueryResult) (PaymentGo, EventGo) {
	if p.Status != OrderSagaPaymentPaymentStatusAuthPending() && p.Status != OrderSagaPaymentPaymentStatusAuthUnknown() {
		return p, EventGo{Kind: KindNone()}
	}
	switch r {
	case OrderSagaPaymentQueryResultAuthorized():
		next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusAuthorized(), CaptureCount: p.CaptureCount}
		return next, EventGo{Kind: KindPaymentAuthorized(), OrderId: p.OrderId}
	case OrderSagaPaymentQueryResultDeclined():
		next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusDeclined(), CaptureCount: p.CaptureCount}
		return next, EventGo{Kind: KindAuthorizationDeclined(), OrderId: p.OrderId}
	default:
		return p, EventGo{Kind: KindNone()}
	}
}

// Capture moves AUTHORIZED to CAPTURED once; a repeated capture answers with the same event.
//
//leanfran:model refines=captureSpec ensures=inv_pay_001:invPay001,inv_pay_002:invPay002,inv_pay_003:invPay003
func Capture(p PaymentGo) (PaymentGo, EventGo) {
	if p.Status == OrderSagaPaymentPaymentStatusAuthorized() {
		next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusCaptured(), CaptureCount: p.CaptureCount + 1}
		return next, EventGo{Kind: KindPaymentCaptured(), OrderId: p.OrderId, Amount: p.Amount}
	}
	if p.Status == OrderSagaPaymentPaymentStatusCaptured() {
		return p, EventGo{Kind: KindPaymentCaptured(), OrderId: p.OrderId, Amount: p.Amount}
	}
	return p, EventGo{Kind: KindNone()}
}

// Void moves AUTHORIZED to VOIDED; a repeated void answers with the same event.
//
//leanfran:model refines=voidSpec ensures=inv_pay_001:invPay001,inv_pay_002:invPay002,inv_pay_003:invPay003
func Void(p PaymentGo) (PaymentGo, EventGo) {
	if p.Status == OrderSagaPaymentPaymentStatusAuthorized() {
		next := PaymentGo{PaymentId: p.PaymentId, OrderId: p.OrderId, Amount: p.Amount, Status: OrderSagaPaymentPaymentStatusVoided(), CaptureCount: p.CaptureCount}
		return next, EventGo{Kind: KindAuthorizationVoided(), OrderId: p.OrderId}
	}
	if p.Status == OrderSagaPaymentPaymentStatusVoided() {
		return p, EventGo{Kind: KindAuthorizationVoided(), OrderId: p.OrderId}
	}
	return p, EventGo{Kind: KindNone()}
}
