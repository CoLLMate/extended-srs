import { lean, type LeanBlock } from 'leanfran';
import { model } from 'leanfran/verify';
import * as spec from './_lean/payment.ts';
import type {
  MoneyTs as Money,
  OrderIdTs as OrderId,
  OrderSaga_Payment_AuthorizationResult as AuthorizationResult,
  OrderSaga_Payment_QueryResult as QueryResult,
  PaymentEventTs as PaymentEvent,
  PaymentIdTs as PaymentId,
  PaymentTs as Payment,
} from './_lean/payment.ts';

export type { Money, OrderId, PaymentId };

// The Payment aggregate of srs.md. The specs are the functions of OrderSaga.Payment
// (../../lean/OrderSaga/Payment.lean) with string identifiers. leanfran 0.16.0 cannot build an
// enum value from a string literal in a verified function, nor translate a function over a type
// with a type parameter, so the block gives TypeScript its own state and event types, with the
// status as its name in srs.md, and converts them to and from the types of the spec.
export const block: LeanBlock = lean(
  'spec',
  String.raw`
open OrderSaga.Payment

/-- The OrderId Domain Primitive as TypeScript holds it. -/
structure OrderIdTs where
  value : String
  deriving DecidableEq, Repr

def newOrderIdSpec (s : String) : Option OrderIdTs :=
  (OrderSaga.OrderId.mk? s).map fun id => ⟨id.value⟩

def newOrderIdValid (_ : String) (r : Option OrderIdTs) : Bool :=
  r.all fun id => OrderSaga.OrderId.isValid ⟨id.value⟩

/-- The PaymentId Domain Primitive as TypeScript holds it. -/
structure PaymentIdTs where
  value : String
  deriving DecidableEq, Repr

def newPaymentIdSpec (s : String) : Option PaymentIdTs :=
  (OrderSaga.PaymentId.mk? s).map fun id => ⟨id.value⟩

def newPaymentIdValid (_ : String) (r : Option PaymentIdTs) : Bool :=
  r.all fun id => OrderSaga.PaymentId.isValid ⟨id.value⟩

/-- The Money Domain Primitive as TypeScript holds it. -/
structure MoneyTs where
  value : Int
  deriving DecidableEq, Repr

def newMoneySpec (n : Int) : Option MoneyTs :=
  (OrderSaga.Money.mk? n).map fun m => ⟨m.value⟩

def newMoneyValid (_ : Int) (r : Option MoneyTs) : Bool :=
  r.all fun m => OrderSaga.Money.isValid ⟨m.value⟩

/-- The payment as TypeScript holds it: the status is its name in srs.md. -/
structure PaymentTs where
  paymentId : PaymentIdTs
  orderId : OrderIdTs
  amount : MoneyTs
  status : String
  captureCount : Nat
  deriving DecidableEq, Repr

/-- The events of OrderSaga.Payment with Domain Primitives. -/
inductive PaymentEventTs where
  | authorizationRequested (orderId : OrderIdTs) (amount : MoneyTs)
  | paymentAuthorized (orderId : OrderIdTs)
  | authorizationDeclined (orderId : OrderIdTs)
  | authorizationTimedOut (orderId : OrderIdTs)
  | authorizationVoided (orderId : OrderIdTs)
  | paymentCaptured (orderId : OrderIdTs) (amount : MoneyTs)
  deriving DecidableEq, Repr

def statusName : PaymentStatus → String
  | .authPending => "AUTH_PENDING"
  | .authUnknown => "AUTH_UNKNOWN"
  | .authorized => "AUTHORIZED"
  | .declined => "DECLINED"
  | .voided => "VOIDED"
  | .captured => "CAPTURED"

def statusOf? (s : String) : Option PaymentStatus :=
  [PaymentStatus.authPending, .authUnknown, .authorized, .declined, .voided, .captured].find?
    (statusName · == s)

def ofTs (p : PaymentTs) : Option (Payment String) :=
  (statusOf? p.status).map fun s =>
    { paymentId := p.paymentId.value, orderId := p.orderId.value, amount := p.amount.value,
      status := s, captureCount := p.captureCount }

def toTs (p : Payment String) : PaymentTs :=
  { paymentId := ⟨p.paymentId⟩, orderId := ⟨p.orderId⟩, amount := ⟨p.amount⟩,
    status := statusName p.status, captureCount := p.captureCount }

def eventToTs : PaymentEvent String → PaymentEventTs
  | .authorizationRequested o a => .authorizationRequested ⟨o⟩ ⟨a⟩
  | .paymentAuthorized o => .paymentAuthorized ⟨o⟩
  | .authorizationDeclined o => .authorizationDeclined ⟨o⟩
  | .authorizationTimedOut o => .authorizationTimedOut ⟨o⟩
  | .authorizationVoided o => .authorizationVoided ⟨o⟩
  | .paymentCaptured o a => .paymentCaptured ⟨o⟩ ⟨a⟩

abbrev Out := PaymentTs × Option PaymentEventTs

/-- A behaviour of the spec on the TypeScript form. The precondition 'valid' rules out a status
that is no name of srs.md; such a payment is left alone. -/
def lift (f : Payment String → Payment String × Option (PaymentEvent String)) (p : PaymentTs) : Out :=
  match ofTs p with
  | some q => (toTs (f q).1, (f q).2.map eventToTs)
  | none => (p, none)

/-- The precondition of every behaviour on a payment: a status of srs.md and INV-PAY-*. -/
def valid (p : PaymentTs) : Bool := (ofTs p).any Inv
def validWith (p : PaymentTs) (_ : AuthorizationResult) : Bool := valid p
def validWithQuery (p : PaymentTs) (_ : QueryResult) : Bool := valid p

def requestAuthorizationSpec (paymentId : PaymentIdTs) (orderId : OrderIdTs) (amount : MoneyTs) :
    Option (PaymentTs × PaymentEventTs) :=
  (requestAuthorization paymentId.value orderId.value amount.value).map fun (p, e) => (toTs p, eventToTs e)
def recordAuthorizationResultSpec (p : PaymentTs) (r : AuthorizationResult) : Out :=
  lift (recordAuthorizationResult · r) p
def recordTimeoutSpec (p : PaymentTs) : Out := lift (recordTimeout ·) p
def recordQueryResultSpec (p : PaymentTs) (r : QueryResult) : Out := lift (recordQueryResult · r) p
def captureSpec (p : PaymentTs) : Out := lift (capture ·) p
def voidSpec (p : PaymentTs) : Out := lift (void ·) p

/-- An invariant of the spec on the TypeScript form. -/
def holds (inv : Payment String → Bool) (p : PaymentTs) : Bool := (ofTs p).any inv

def placed (inv : Payment String → Bool) (r : Option (PaymentTs × PaymentEventTs)) : Bool :=
  r.all fun x => holds inv x.1

-- The postconditions: each INV-PAY-* of the next state, one set per argument list.
def requestInvPay001 (_ : PaymentIdTs) (_ : OrderIdTs) (_ : MoneyTs) (r : Option (PaymentTs × PaymentEventTs)) : Bool := placed inv_pay_001 r
def requestInvPay002 (_ : PaymentIdTs) (_ : OrderIdTs) (_ : MoneyTs) (r : Option (PaymentTs × PaymentEventTs)) : Bool := placed inv_pay_002 r
def requestInvPay003 (_ : PaymentIdTs) (_ : OrderIdTs) (_ : MoneyTs) (r : Option (PaymentTs × PaymentEventTs)) : Bool := placed inv_pay_003 r
def invPay001 (_ : PaymentTs) (r : Out) : Bool := holds inv_pay_001 r.1
def invPay002 (_ : PaymentTs) (r : Out) : Bool := holds inv_pay_002 r.1
def invPay003 (_ : PaymentTs) (r : Out) : Bool := holds inv_pay_003 r.1
def resultInvPay001 (_ : PaymentTs) (_ : AuthorizationResult) (r : Out) : Bool := holds inv_pay_001 r.1
def resultInvPay002 (_ : PaymentTs) (_ : AuthorizationResult) (r : Out) : Bool := holds inv_pay_002 r.1
def resultInvPay003 (_ : PaymentTs) (_ : AuthorizationResult) (r : Out) : Bool := holds inv_pay_003 r.1
def queryInvPay001 (_ : PaymentTs) (_ : QueryResult) (r : Out) : Bool := holds inv_pay_001 r.1
def queryInvPay002 (_ : PaymentTs) (_ : QueryResult) (r : Out) : Bool := holds inv_pay_002 r.1
def queryInvPay003 (_ : PaymentTs) (_ : QueryResult) (r : Out) : Bool := holds inv_pay_003 r.1
`,
  { imports: ['OrderSaga.OrderId', 'OrderSaga.PaymentId', 'OrderSaga.Money', 'OrderSaga.Payment'] },
);

/** Smart constructor for OrderId Domain Primitive; rejects the empty string. */
export function newOrderId(value: string): OrderId | null {
  if (value === '') {
    return null;
  }
  const id: OrderId = { value };
  return id;
}

/** Smart constructor for PaymentId Domain Primitive; rejects the empty string. */
export function newPaymentId(value: string): PaymentId | null {
  if (value === '') {
    return null;
  }
  const id: PaymentId = { value };
  return id;
}

/** Smart constructor for Money Domain Primitive; rejects negative values. */
export function newMoney(value: bigint): Money | null {
  if (value < 0n) {
    return null;
  }
  const m: Money = { value };
  return m;
}

/** requestAuthorization(orderId, amount): a new payment waiting for the gateway. */
export function requestAuthorization(
  paymentId: PaymentId,
  orderId: OrderId,
  amount: Money,
): [Payment, PaymentEvent] | null {
  if (amount.value < 1n) {
    return null;
  }
  const p: Payment = { paymentId, orderId, amount, status: 'AUTH_PENDING', captureCount: 0n };
  const e: PaymentEvent = { ctor: 'authorizationRequested', orderId, amount };
  const placed: [Payment, PaymentEvent] = [p, e];
  return placed;
}

/** recordAuthorizationResult(result): counts only while the result is not known yet. */
export function recordAuthorizationResult(
  p: Payment,
  r: AuthorizationResult,
): [Payment, PaymentEvent | null] {
  if (p.status !== 'AUTH_PENDING' && p.status !== 'AUTH_UNKNOWN') {
    return [p, null];
  }
  switch (r) {
    case 'authorized': {
      const next: Payment = {
        paymentId: p.paymentId,
        orderId: p.orderId,
        amount: p.amount,
        status: 'AUTHORIZED',
        captureCount: p.captureCount,
      };
      const e: PaymentEvent = { ctor: 'paymentAuthorized', orderId: p.orderId };
      return [next, e];
    }
    case 'declined': {
      const next: Payment = {
        paymentId: p.paymentId,
        orderId: p.orderId,
        amount: p.amount,
        status: 'DECLINED',
        captureCount: p.captureCount,
      };
      const e: PaymentEvent = { ctor: 'authorizationDeclined', orderId: p.orderId };
      return [next, e];
    }
  }
}

/** recordTimeout(): AUTH_PENDING → AUTH_UNKNOWN. */
export function recordTimeout(p: Payment): [Payment, PaymentEvent | null] {
  if (p.status !== 'AUTH_PENDING') {
    return [p, null];
  }
  const next: Payment = {
    paymentId: p.paymentId,
    orderId: p.orderId,
    amount: p.amount,
    status: 'AUTH_UNKNOWN',
    captureCount: p.captureCount,
  };
  const e: PaymentEvent = { ctor: 'authorizationTimedOut', orderId: p.orderId };
  return [next, e];
}

/** recordQueryResult(result): a definite answer settles a payment whose result is not known yet. */
export function recordQueryResult(p: Payment, r: QueryResult): [Payment, PaymentEvent | null] {
  if (p.status !== 'AUTH_PENDING' && p.status !== 'AUTH_UNKNOWN') {
    return [p, null];
  }
  switch (r) {
    case 'authorized': {
      const next: Payment = {
        paymentId: p.paymentId,
        orderId: p.orderId,
        amount: p.amount,
        status: 'AUTHORIZED',
        captureCount: p.captureCount,
      };
      const e: PaymentEvent = { ctor: 'paymentAuthorized', orderId: p.orderId };
      return [next, e];
    }
    case 'declined': {
      const next: Payment = {
        paymentId: p.paymentId,
        orderId: p.orderId,
        amount: p.amount,
        status: 'DECLINED',
        captureCount: p.captureCount,
      };
      const e: PaymentEvent = { ctor: 'authorizationDeclined', orderId: p.orderId };
      return [next, e];
    }
    case 'unknown':
      return [p, null];
  }
}

/** capture(): AUTHORIZED → CAPTURED once; a repeated capture answers with the same event. */
export function capture(p: Payment): [Payment, PaymentEvent | null] {
  if (p.status === 'AUTHORIZED') {
    const next: Payment = {
      paymentId: p.paymentId,
      orderId: p.orderId,
      amount: p.amount,
      status: 'CAPTURED',
      captureCount: p.captureCount + 1n,
    };
    const e: PaymentEvent = { ctor: 'paymentCaptured', orderId: p.orderId, amount: p.amount };
    return [next, e];
  }
  if (p.status === 'CAPTURED') {
    const e: PaymentEvent = { ctor: 'paymentCaptured', orderId: p.orderId, amount: p.amount };
    return [p, e];
  }
  return [p, null];
}

/** void(): AUTHORIZED → VOIDED; a repeated void answers with the same event. */
export function voidAuthorization(p: Payment): [Payment, PaymentEvent | null] {
  if (p.status === 'AUTHORIZED') {
    const next: Payment = {
      paymentId: p.paymentId,
      orderId: p.orderId,
      amount: p.amount,
      status: 'VOIDED',
      captureCount: p.captureCount,
    };
    const e: PaymentEvent = { ctor: 'authorizationVoided', orderId: p.orderId };
    return [next, e];
  }
  if (p.status === 'VOIDED') {
    const e: PaymentEvent = { ctor: 'authorizationVoided', orderId: p.orderId };
    return [p, e];
  }
  return [p, null];
}

model(requestAuthorization, {
  refines: spec.requestAuthorizationSpec,
  ensures: {
    inv_pay_001: spec.requestInvPay001,
    inv_pay_002: spec.requestInvPay002,
    inv_pay_003: spec.requestInvPay003,
  },
});
model(recordAuthorizationResult, {
  refines: spec.recordAuthorizationResultSpec,
  requires: spec.validWith,
  ensures: {
    inv_pay_001: spec.resultInvPay001,
    inv_pay_002: spec.resultInvPay002,
    inv_pay_003: spec.resultInvPay003,
  },
});
model(recordTimeout, {
  refines: spec.recordTimeoutSpec,
  requires: spec.valid,
  ensures: {
    inv_pay_001: spec.invPay001,
    inv_pay_002: spec.invPay002,
    inv_pay_003: spec.invPay003,
  },
});
model(recordQueryResult, {
  refines: spec.recordQueryResultSpec,
  requires: spec.validWithQuery,
  ensures: {
    inv_pay_001: spec.queryInvPay001,
    inv_pay_002: spec.queryInvPay002,
    inv_pay_003: spec.queryInvPay003,
  },
});
model(capture, {
  refines: spec.captureSpec,
  requires: spec.valid,
  ensures: {
    inv_pay_001: spec.invPay001,
    inv_pay_002: spec.invPay002,
    inv_pay_003: spec.invPay003,
  },
});
model(voidAuthorization, {
  refines: spec.voidSpec,
  requires: spec.valid,
  ensures: {
    inv_pay_001: spec.invPay001,
    inv_pay_002: spec.invPay002,
    inv_pay_003: spec.invPay003,
  },
});

model(newOrderId, {
  refines: spec.newOrderIdSpec,
  ensures: {
    valid: spec.newOrderIdValid,
  },
});
model(newPaymentId, {
  refines: spec.newPaymentIdSpec,
  ensures: {
    valid: spec.newPaymentIdValid,
  },
});
model(newMoney, {
  refines: spec.newMoneySpec,
  ensures: {
    valid: spec.newMoneyValid,
  },
});

export { spec };
