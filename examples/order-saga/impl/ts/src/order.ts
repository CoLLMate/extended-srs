import { lean, type LeanBlock } from 'leanfran';
import { model } from 'leanfran/verify';
import * as spec from './_lean/order.ts';
import type {
  CustomerIdTs as CustomerId,
  MoneyTs as Money,
  OrderIdTs as OrderId,
  OrderSaga_Order_AuthorizationOutcome as AuthorizationOutcome,
  OrderSaga_Order_ReservationResult as ReservationResult,
  OrderEventTs as OrderEvent,
  OrderTs as Order,
  QuantityTs as Quantity,
  SkuTs as Sku,
} from './_lean/order.ts';

export type { CustomerId, Money, OrderId, Quantity, Sku };

// The Order aggregate of srs.md, which holds the state of the saga. The specs are the functions of
// OrderSaga.Order (../../lean/OrderSaga/Order.lean) with string identifiers; as in payment.ts, the
// enumerations are their names in srs.md on the TypeScript side.
export const block: LeanBlock = lean(
  'spec',
  String.raw`
open OrderSaga.Order

/-- The OrderId Domain Primitive as TypeScript holds it. -/
structure OrderIdTs where
  value : String
  deriving DecidableEq, Repr

def newOrderIdSpec (s : String) : Option OrderIdTs :=
  (OrderSaga.OrderId.mk? s).map fun id => ⟨id.value⟩

def newOrderIdValid (_ : String) (r : Option OrderIdTs) : Bool :=
  r.all fun id => OrderSaga.OrderId.isValid ⟨id.value⟩

/-- The CustomerId Domain Primitive as TypeScript holds it. -/
structure CustomerIdTs where
  value : String
  deriving DecidableEq, Repr

def newCustomerIdSpec (s : String) : Option CustomerIdTs :=
  (OrderSaga.CustomerId.mk? s).map fun id => ⟨id.value⟩

def newCustomerIdValid (_ : String) (r : Option CustomerIdTs) : Bool :=
  r.all fun id => OrderSaga.CustomerId.isValid ⟨id.value⟩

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

/-- The Money Domain Primitive as TypeScript holds it. -/
structure MoneyTs where
  value : Int
  deriving DecidableEq, Repr

def newMoneySpec (n : Int) : Option MoneyTs :=
  (OrderSaga.Money.mk? n).map fun m => ⟨m.value⟩

def newMoneyValid (_ : Int) (r : Option MoneyTs) : Bool :=
  r.all fun m => OrderSaga.Money.isValid ⟨m.value⟩

/-- The order as TypeScript holds it: the enumerations are their names in srs.md. -/
structure OrderTs where
  orderId : OrderIdTs
  customerId : CustomerIdTs
  sku : SkuTs
  quantity : QuantityTs
  amount : MoneyTs
  status : String
  cancelRequested : Bool
  reservationStep : String
  authorizationStep : String
  failureReason : String
  deriving DecidableEq, Repr

/-- The events of OrderSaga.Order with Domain Primitives and status names. -/
inductive OrderEventTs where
  | orderPlaced (orderId : OrderIdTs) (sku : SkuTs) (quantity : QuantityTs) (amount : MoneyTs)
  | cancellationRequested (orderId : OrderIdTs) (statusAtRequest : String)
  | cancellationRejected (orderId : OrderIdTs) (reason : String)
  | orderConfirmed (orderId : OrderIdTs) (amount : MoneyTs)
  | orderCancelled (orderId : OrderIdTs)
  | orderFailed (orderId : OrderIdTs) (failureReason : String)
  deriving DecidableEq, Repr

def statusName : OrderStatus → String
  | .reserving => "RESERVING"
  | .authorizing => "AUTHORIZING"
  | .authorized => "AUTHORIZED"
  | .confirmed => "CONFIRMED"
  | .compensating => "COMPENSATING"
  | .cancelled => "CANCELLED"
  | .failed => "FAILED"

def reservationStepName : ReservationStep → String
  | .requested => "REQUESTED"
  | .held => "HELD"
  | .rejected => "REJECTED"
  | .releaseRequested => "RELEASE_REQUESTED"
  | .released => "RELEASED"

def authorizationStepName : AuthorizationStep → String
  | .notRequested => "NOT_REQUESTED"
  | .requested => "REQUESTED"
  | .unknown => "UNKNOWN"
  | .authorized => "AUTHORIZED"
  | .declined => "DECLINED"
  | .voidRequested => "VOID_REQUESTED"
  | .voided => "VOIDED"
  | .captureRequested => "CAPTURE_REQUESTED"
  | .captured => "CAPTURED"

def failureReasonName : FailureReason → String
  | .none => "NONE"
  | .outOfStock => "OUT_OF_STOCK"
  | .authorizationDeclined => "AUTHORIZATION_DECLINED"

def rejectionReasonName : RejectionReason → String
  | .confirmed => "CONFIRMED"
  | .failed => "FAILED"

def statusOf? (s : String) : Option OrderStatus :=
  [OrderStatus.reserving, .authorizing, .authorized, .confirmed, .compensating, .cancelled, .failed].find?
    (statusName · == s)

def reservationStepOf? (s : String) : Option ReservationStep :=
  [ReservationStep.requested, .held, .rejected, .releaseRequested, .released].find?
    (reservationStepName · == s)

def authorizationStepOf? (s : String) : Option AuthorizationStep :=
  [AuthorizationStep.notRequested, .requested, .unknown, .authorized, .declined, .voidRequested, .voided,
    .captureRequested, .captured].find? (authorizationStepName · == s)

def failureReasonOf? (s : String) : Option FailureReason :=
  [FailureReason.none, .outOfStock, .authorizationDeclined].find? (failureReasonName · == s)

def ofTs (o : OrderTs) : Option (Order String) := do
  let status ← statusOf? o.status
  let reservationStep ← reservationStepOf? o.reservationStep
  let authorizationStep ← authorizationStepOf? o.authorizationStep
  let failureReason ← failureReasonOf? o.failureReason
  pure { orderId := o.orderId.value, customerId := o.customerId.value, sku := o.sku.value,
         quantity := o.quantity.value, amount := o.amount.value, status,
         cancelRequested := o.cancelRequested, reservationStep,
         authorizationStep, failureReason }

def toTs (o : Order String) : OrderTs :=
  { orderId := ⟨o.orderId⟩, customerId := ⟨o.customerId⟩, sku := ⟨o.sku⟩,
    quantity := ⟨o.quantity⟩, amount := ⟨o.amount⟩, status := statusName o.status,
    cancelRequested := o.cancelRequested,
    reservationStep := reservationStepName o.reservationStep,
    authorizationStep := authorizationStepName o.authorizationStep,
    failureReason := failureReasonName o.failureReason }

def eventToTs : OrderEvent String → OrderEventTs
  | .orderPlaced o s q a => .orderPlaced ⟨o⟩ ⟨s⟩ ⟨q⟩ ⟨a⟩
  | .cancellationRequested o s => .cancellationRequested ⟨o⟩ (statusName s)
  | .cancellationRejected o r => .cancellationRejected ⟨o⟩ (rejectionReasonName r)
  | .orderConfirmed o a => .orderConfirmed ⟨o⟩ ⟨a⟩
  | .orderCancelled o => .orderCancelled ⟨o⟩
  | .orderFailed o f => .orderFailed ⟨o⟩ (failureReasonName f)

abbrev Out := OrderTs × Option OrderEventTs

/-- A behaviour of the spec on the TypeScript form. The precondition 'valid' rules out a name that
is not in srs.md; such an order is left alone. -/
def lift (f : Order String → Order String × Option (OrderEvent String)) (o : OrderTs) : Out :=
  match ofTs o with
  | some q => (toTs (f q).1, (f q).2.map eventToTs)
  | none => (o, none)

/-- The precondition of every behaviour on an order: names of srs.md, INV-ORD-001 to INV-ORD-009
and the strengthening of OrderSaga/OrderProofs.lean. -/
def valid (o : OrderTs) : Bool := (ofTs o).any Inv
def validWithReservation (o : OrderTs) (_ : ReservationResult) : Bool := valid o
def validWithAuthorization (o : OrderTs) (_ : AuthorizationOutcome) : Bool := valid o

def placeSpec (orderId : OrderIdTs) (customerId : CustomerIdTs) (sku : SkuTs) (quantity : QuantityTs) (amount : MoneyTs) : Option (OrderTs × OrderEventTs) :=
  (place orderId.value customerId.value sku.value quantity.value amount.value).map fun (o, e) => (toTs o, eventToTs e)
def requestCancelSpec (o : OrderTs) : OrderTs × OrderEventTs :=
  match ofTs o with
  | some q => (toTs (requestCancel q).1, eventToTs (requestCancel q).2)
  | none => (o, .cancellationRejected o.orderId "FAILED")
def recordReservationResultSpec (o : OrderTs) (r : ReservationResult) : Out :=
  lift (recordReservationResult · r) o
def recordAuthorizationResultSpec (o : OrderTs) (r : AuthorizationOutcome) : Out :=
  lift (recordAuthorizationResult · r) o
def confirmSpec (o : OrderTs) : Out := lift (confirm ·) o
def recordCapturedSpec (o : OrderTs) : Out := lift (recordCaptured ·) o
def recordVoidedSpec (o : OrderTs) : Out := lift (recordVoided ·) o
def recordReleasedSpec (o : OrderTs) : Out := lift (recordReleased ·) o

/-- An invariant of the spec on the TypeScript form. -/
def holds (inv : Order String → Bool) (o : OrderTs) : Bool := (ofTs o).any inv

def placed (inv : Order String → Bool) (r : Option (OrderTs × OrderEventTs)) : Bool :=
  r.all fun x => holds inv x.1

-- The postconditions: each INV-ORD-* of the next state, one set per argument list.
def placeInvOrd001 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_001 r
def placeInvOrd002 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_002 r
def placeInvOrd003 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_003 r
def placeInvOrd004 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_004 r
def placeInvOrd005 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_005 r
def placeInvOrd006 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_006 r
def placeInvOrd007 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_007 r
def placeInvOrd008 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_008 r
def placeInvOrd009 (_ : OrderIdTs) (_ : CustomerIdTs) (_ : SkuTs) (_ : QuantityTs) (_ : MoneyTs) (r : Option (OrderTs × OrderEventTs)) : Bool := placed inv_ord_009 r
def cancelInvOrd001 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_001 r.1
def cancelInvOrd002 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_002 r.1
def cancelInvOrd003 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_003 r.1
def cancelInvOrd004 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_004 r.1
def cancelInvOrd005 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_005 r.1
def cancelInvOrd006 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_006 r.1
def cancelInvOrd007 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_007 r.1
def cancelInvOrd008 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_008 r.1
def cancelInvOrd009 (_ : OrderTs) (r : OrderTs × OrderEventTs) : Bool := holds inv_ord_009 r.1
def invOrd001 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_001 r.1
def invOrd002 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_002 r.1
def invOrd003 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_003 r.1
def invOrd004 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_004 r.1
def invOrd005 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_005 r.1
def invOrd006 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_006 r.1
def invOrd007 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_007 r.1
def invOrd008 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_008 r.1
def invOrd009 (_ : OrderTs) (r : Out) : Bool := holds inv_ord_009 r.1
def reservationInvOrd001 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_001 r.1
def reservationInvOrd002 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_002 r.1
def reservationInvOrd003 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_003 r.1
def reservationInvOrd004 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_004 r.1
def reservationInvOrd005 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_005 r.1
def reservationInvOrd006 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_006 r.1
def reservationInvOrd007 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_007 r.1
def reservationInvOrd008 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_008 r.1
def reservationInvOrd009 (_ : OrderTs) (_ : ReservationResult) (r : Out) : Bool := holds inv_ord_009 r.1
def authorizationInvOrd001 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_001 r.1
def authorizationInvOrd002 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_002 r.1
def authorizationInvOrd003 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_003 r.1
def authorizationInvOrd004 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_004 r.1
def authorizationInvOrd005 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_005 r.1
def authorizationInvOrd006 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_006 r.1
def authorizationInvOrd007 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_007 r.1
def authorizationInvOrd008 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_008 r.1
def authorizationInvOrd009 (_ : OrderTs) (_ : AuthorizationOutcome) (r : Out) : Bool := holds inv_ord_009 r.1
`,
  {
    imports: [
      'OrderSaga.OrderId',
      'OrderSaga.CustomerId',
      'OrderSaga.Sku',
      'OrderSaga.Quantity',
      'OrderSaga.Money',
      'OrderSaga.Order',
    ],
  },
);

/** Smart constructor for OrderId Domain Primitive; rejects the empty string. */
export function newOrderId(value: string): OrderId | null {
  if (value === '') {
    return null;
  }
  const id: OrderId = { value };
  return id;
}

/** Smart constructor for CustomerId Domain Primitive; rejects the empty string. */
export function newCustomerId(value: string): CustomerId | null {
  if (value === '') {
    return null;
  }
  const id: CustomerId = { value };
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

/** Smart constructor for Money Domain Primitive; rejects negative values. */
export function newMoney(value: bigint): Money | null {
  if (value < 0n) {
    return null;
  }
  const m: Money = { value };
  return m;
}

/** place(orderId, customerId, sku, quantity, amount): a new order waiting for its reservation. */
export function place(
  orderId: OrderId,
  customerId: CustomerId,
  sku: Sku,
  quantity: Quantity,
  amount: Money,
): [Order, OrderEvent] | null {
  if (quantity.value < 1n || amount.value < 1n) {
    return null;
  }
  const o: Order = {
    orderId,
    customerId,
    sku,
    quantity,
    amount,
    status: 'RESERVING',
    cancelRequested: false,
    reservationStep: 'REQUESTED',
    authorizationStep: 'NOT_REQUESTED',
    failureReason: 'NONE',
  };
  const e: OrderEvent = { ctor: 'orderPlaced', orderId, sku, quantity, amount };
  const placed: [Order, OrderEvent] = [o, e];
  return placed;
}

/** requestCancel(): records the request before authorization, compensates an AUTHORIZED order. */
export function requestCancel(o: Order): [Order, OrderEvent] {
  if (o.cancelRequested) {
    const again: OrderEvent = {
      ctor: 'cancellationRequested',
      orderId: o.orderId,
      statusAtRequest: o.status,
    };
    return [o, again];
  }
  if (o.failureReason !== 'NONE') {
    const failing: OrderEvent = {
      ctor: 'cancellationRejected',
      orderId: o.orderId,
      reason: 'FAILED',
    };
    return [o, failing];
  }
  if (o.status === 'RESERVING' || o.status === 'AUTHORIZING') {
    const next: Order = {
      orderId: o.orderId,
      customerId: o.customerId,
      sku: o.sku,
      quantity: o.quantity,
      amount: o.amount,
      status: o.status,
      cancelRequested: true,
      reservationStep: o.reservationStep,
      authorizationStep: o.authorizationStep,
      failureReason: o.failureReason,
    };
    const e: OrderEvent = {
      ctor: 'cancellationRequested',
      orderId: o.orderId,
      statusAtRequest: o.status,
    };
    return [next, e];
  }
  if (o.status === 'AUTHORIZED') {
    const next: Order = {
      orderId: o.orderId,
      customerId: o.customerId,
      sku: o.sku,
      quantity: o.quantity,
      amount: o.amount,
      status: 'COMPENSATING',
      cancelRequested: true,
      reservationStep: o.reservationStep,
      authorizationStep: 'VOID_REQUESTED',
      failureReason: o.failureReason,
    };
    const e: OrderEvent = {
      ctor: 'cancellationRequested',
      orderId: o.orderId,
      statusAtRequest: o.status,
    };
    return [next, e];
  }
  if (o.status === 'CONFIRMED') {
    const confirmed: OrderEvent = {
      ctor: 'cancellationRejected',
      orderId: o.orderId,
      reason: 'CONFIRMED',
    };
    return [o, confirmed];
  }
  const rejected: OrderEvent = {
    ctor: 'cancellationRejected',
    orderId: o.orderId,
    reason: 'FAILED',
  };
  return [o, rejected];
}

/** recordReservationResult(result): only for a RESERVING order. */
export function recordReservationResult(
  o: Order,
  r: ReservationResult,
): [Order, OrderEvent | null] {
  if (o.status !== 'RESERVING') {
    return [o, null];
  }
  switch (r) {
    case 'held': {
      if (o.cancelRequested) {
        const withCancel: Order = {
          orderId: o.orderId,
          customerId: o.customerId,
          sku: o.sku,
          quantity: o.quantity,
          amount: o.amount,
          status: 'COMPENSATING',
          cancelRequested: o.cancelRequested,
          reservationStep: 'RELEASE_REQUESTED',
          authorizationStep: o.authorizationStep,
          failureReason: o.failureReason,
        };
        return [withCancel, null];
      }
      const next: Order = {
        orderId: o.orderId,
        customerId: o.customerId,
        sku: o.sku,
        quantity: o.quantity,
        amount: o.amount,
        status: 'AUTHORIZING',
        cancelRequested: o.cancelRequested,
        reservationStep: 'HELD',
        authorizationStep: 'REQUESTED',
        failureReason: o.failureReason,
      };
      return [next, null];
    }
    case 'rejected': {
      if (o.cancelRequested) {
        const withCancel: Order = {
          orderId: o.orderId,
          customerId: o.customerId,
          sku: o.sku,
          quantity: o.quantity,
          amount: o.amount,
          status: 'CANCELLED',
          cancelRequested: o.cancelRequested,
          reservationStep: 'REJECTED',
          authorizationStep: o.authorizationStep,
          failureReason: o.failureReason,
        };
        const cancelled: OrderEvent = { ctor: 'orderCancelled', orderId: o.orderId };
        return [withCancel, cancelled];
      }
      const next: Order = {
        orderId: o.orderId,
        customerId: o.customerId,
        sku: o.sku,
        quantity: o.quantity,
        amount: o.amount,
        status: 'FAILED',
        cancelRequested: o.cancelRequested,
        reservationStep: 'REJECTED',
        authorizationStep: o.authorizationStep,
        failureReason: 'OUT_OF_STOCK',
      };
      const e: OrderEvent = {
        ctor: 'orderFailed',
        orderId: o.orderId,
        failureReason: 'OUT_OF_STOCK',
      };
      return [next, e];
    }
  }
}

/** recordAuthorizationResult(result): only for an AUTHORIZING order. */
export function recordAuthorizationResult(
  o: Order,
  r: AuthorizationOutcome,
): [Order, OrderEvent | null] {
  if (o.status !== 'AUTHORIZING') {
    return [o, null];
  }
  switch (r) {
    case 'unknown': {
      const next: Order = {
        orderId: o.orderId,
        customerId: o.customerId,
        sku: o.sku,
        quantity: o.quantity,
        amount: o.amount,
        status: o.status,
        cancelRequested: o.cancelRequested,
        reservationStep: o.reservationStep,
        authorizationStep: 'UNKNOWN',
        failureReason: o.failureReason,
      };
      return [next, null];
    }
    case 'authorized': {
      if (o.cancelRequested) {
        const withCancel: Order = {
          orderId: o.orderId,
          customerId: o.customerId,
          sku: o.sku,
          quantity: o.quantity,
          amount: o.amount,
          status: 'COMPENSATING',
          cancelRequested: o.cancelRequested,
          reservationStep: o.reservationStep,
          authorizationStep: 'VOID_REQUESTED',
          failureReason: o.failureReason,
        };
        return [withCancel, null];
      }
      const next: Order = {
        orderId: o.orderId,
        customerId: o.customerId,
        sku: o.sku,
        quantity: o.quantity,
        amount: o.amount,
        status: 'AUTHORIZED',
        cancelRequested: o.cancelRequested,
        reservationStep: o.reservationStep,
        authorizationStep: 'AUTHORIZED',
        failureReason: o.failureReason,
      };
      return [next, null];
    }
    case 'declined': {
      const next: Order = {
        orderId: o.orderId,
        customerId: o.customerId,
        sku: o.sku,
        quantity: o.quantity,
        amount: o.amount,
        status: 'COMPENSATING',
        cancelRequested: o.cancelRequested,
        reservationStep: 'RELEASE_REQUESTED',
        authorizationStep: 'DECLINED',
        failureReason: o.cancelRequested ? 'NONE' : 'AUTHORIZATION_DECLINED',
      };
      return [next, null];
    }
  }
}

/** confirm(): the pivot, only for an AUTHORIZED order. */
export function confirm(o: Order): [Order, OrderEvent | null] {
  if (o.status !== 'AUTHORIZED') {
    return [o, null];
  }
  const next: Order = {
    orderId: o.orderId,
    customerId: o.customerId,
    sku: o.sku,
    quantity: o.quantity,
    amount: o.amount,
    status: 'CONFIRMED',
    cancelRequested: o.cancelRequested,
    reservationStep: o.reservationStep,
    authorizationStep: 'CAPTURE_REQUESTED',
    failureReason: o.failureReason,
  };
  const e: OrderEvent = { ctor: 'orderConfirmed', orderId: o.orderId, amount: o.amount };
  return [next, e];
}

/** recordCaptured(): only while the capture is requested. */
export function recordCaptured(o: Order): [Order, OrderEvent | null] {
  if (o.authorizationStep !== 'CAPTURE_REQUESTED') {
    return [o, null];
  }
  const next: Order = {
    orderId: o.orderId,
    customerId: o.customerId,
    sku: o.sku,
    quantity: o.quantity,
    amount: o.amount,
    status: o.status,
    cancelRequested: o.cancelRequested,
    reservationStep: o.reservationStep,
    authorizationStep: 'CAPTURED',
    failureReason: o.failureReason,
  };
  return [next, null];
}

/** recordVoided(): only while the void is requested; then the stock is released. */
export function recordVoided(o: Order): [Order, OrderEvent | null] {
  if (o.authorizationStep !== 'VOID_REQUESTED') {
    return [o, null];
  }
  const next: Order = {
    orderId: o.orderId,
    customerId: o.customerId,
    sku: o.sku,
    quantity: o.quantity,
    amount: o.amount,
    status: o.status,
    cancelRequested: o.cancelRequested,
    reservationStep: 'RELEASE_REQUESTED',
    authorizationStep: 'VOIDED',
    failureReason: o.failureReason,
  };
  return [next, null];
}

/** recordReleased(): only while the release is requested; the order ends CANCELLED or FAILED. */
export function recordReleased(o: Order): [Order, OrderEvent | null] {
  if (o.reservationStep !== 'RELEASE_REQUESTED') {
    return [o, null];
  }
  if (o.cancelRequested) {
    const withCancel: Order = {
      orderId: o.orderId,
      customerId: o.customerId,
      sku: o.sku,
      quantity: o.quantity,
      amount: o.amount,
      status: 'CANCELLED',
      cancelRequested: o.cancelRequested,
      reservationStep: 'RELEASED',
      authorizationStep: o.authorizationStep,
      failureReason: o.failureReason,
    };
    const cancelled: OrderEvent = { ctor: 'orderCancelled', orderId: o.orderId };
    return [withCancel, cancelled];
  }
  const next: Order = {
    orderId: o.orderId,
    customerId: o.customerId,
    sku: o.sku,
    quantity: o.quantity,
    amount: o.amount,
    status: 'FAILED',
    cancelRequested: o.cancelRequested,
    reservationStep: 'RELEASED',
    authorizationStep: o.authorizationStep,
    failureReason: o.failureReason,
  };
  const e: OrderEvent = { ctor: 'orderFailed', orderId: o.orderId, failureReason: o.failureReason };
  return [next, e];
}

model(place, {
  refines: spec.placeSpec,
  ensures: {
    inv_ord_001: spec.placeInvOrd001,
    inv_ord_002: spec.placeInvOrd002,
    inv_ord_003: spec.placeInvOrd003,
    inv_ord_004: spec.placeInvOrd004,
    inv_ord_005: spec.placeInvOrd005,
    inv_ord_006: spec.placeInvOrd006,
    inv_ord_007: spec.placeInvOrd007,
    inv_ord_008: spec.placeInvOrd008,
    inv_ord_009: spec.placeInvOrd009,
  },
});
model(requestCancel, {
  refines: spec.requestCancelSpec,
  requires: spec.valid,
  ensures: {
    inv_ord_001: spec.cancelInvOrd001,
    inv_ord_002: spec.cancelInvOrd002,
    inv_ord_003: spec.cancelInvOrd003,
    inv_ord_004: spec.cancelInvOrd004,
    inv_ord_005: spec.cancelInvOrd005,
    inv_ord_006: spec.cancelInvOrd006,
    inv_ord_007: spec.cancelInvOrd007,
    inv_ord_008: spec.cancelInvOrd008,
    inv_ord_009: spec.cancelInvOrd009,
  },
});
model(recordReservationResult, {
  refines: spec.recordReservationResultSpec,
  requires: spec.validWithReservation,
  ensures: {
    inv_ord_001: spec.reservationInvOrd001,
    inv_ord_002: spec.reservationInvOrd002,
    inv_ord_003: spec.reservationInvOrd003,
    inv_ord_004: spec.reservationInvOrd004,
    inv_ord_005: spec.reservationInvOrd005,
    inv_ord_006: spec.reservationInvOrd006,
    inv_ord_007: spec.reservationInvOrd007,
    inv_ord_008: spec.reservationInvOrd008,
    inv_ord_009: spec.reservationInvOrd009,
  },
});
model(recordAuthorizationResult, {
  refines: spec.recordAuthorizationResultSpec,
  requires: spec.validWithAuthorization,
  ensures: {
    inv_ord_001: spec.authorizationInvOrd001,
    inv_ord_002: spec.authorizationInvOrd002,
    inv_ord_003: spec.authorizationInvOrd003,
    inv_ord_004: spec.authorizationInvOrd004,
    inv_ord_005: spec.authorizationInvOrd005,
    inv_ord_006: spec.authorizationInvOrd006,
    inv_ord_007: spec.authorizationInvOrd007,
    inv_ord_008: spec.authorizationInvOrd008,
    inv_ord_009: spec.authorizationInvOrd009,
  },
});
model(confirm, {
  refines: spec.confirmSpec,
  requires: spec.valid,
  ensures: {
    inv_ord_001: spec.invOrd001,
    inv_ord_002: spec.invOrd002,
    inv_ord_003: spec.invOrd003,
    inv_ord_004: spec.invOrd004,
    inv_ord_005: spec.invOrd005,
    inv_ord_006: spec.invOrd006,
    inv_ord_007: spec.invOrd007,
    inv_ord_008: spec.invOrd008,
    inv_ord_009: spec.invOrd009,
  },
});
model(recordCaptured, {
  refines: spec.recordCapturedSpec,
  requires: spec.valid,
  ensures: {
    inv_ord_001: spec.invOrd001,
    inv_ord_002: spec.invOrd002,
    inv_ord_003: spec.invOrd003,
    inv_ord_004: spec.invOrd004,
    inv_ord_005: spec.invOrd005,
    inv_ord_006: spec.invOrd006,
    inv_ord_007: spec.invOrd007,
    inv_ord_008: spec.invOrd008,
    inv_ord_009: spec.invOrd009,
  },
});
model(recordVoided, {
  refines: spec.recordVoidedSpec,
  requires: spec.valid,
  ensures: {
    inv_ord_001: spec.invOrd001,
    inv_ord_002: spec.invOrd002,
    inv_ord_003: spec.invOrd003,
    inv_ord_004: spec.invOrd004,
    inv_ord_005: spec.invOrd005,
    inv_ord_006: spec.invOrd006,
    inv_ord_007: spec.invOrd007,
    inv_ord_008: spec.invOrd008,
    inv_ord_009: spec.invOrd009,
  },
});
model(recordReleased, {
  refines: spec.recordReleasedSpec,
  requires: spec.valid,
  ensures: {
    inv_ord_001: spec.invOrd001,
    inv_ord_002: spec.invOrd002,
    inv_ord_003: spec.invOrd003,
    inv_ord_004: spec.invOrd004,
    inv_ord_005: spec.invOrd005,
    inv_ord_006: spec.invOrd006,
    inv_ord_007: spec.invOrd007,
    inv_ord_008: spec.invOrd008,
    inv_ord_009: spec.invOrd009,
  },
});

model(newOrderId, {
  refines: spec.newOrderIdSpec,
  ensures: {
    valid: spec.newOrderIdValid,
  },
});
model(newCustomerId, {
  refines: spec.newCustomerIdSpec,
  ensures: {
    valid: spec.newCustomerIdValid,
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
model(newMoney, {
  refines: spec.newMoneySpec,
  ensures: {
    valid: spec.newMoneyValid,
  },
});

export { spec };
