package order

import "testing"

func mustOrderId(t *testing.T, s string) OrderId {
	t.Helper()
	id, ok := NewOrderId(s)
	if !ok {
		t.Fatalf("NewOrderId(%q) failed", s)
	}
	return id
}

func mustCustomerId(t *testing.T, s string) CustomerId {
	t.Helper()
	id, ok := NewCustomerId(s)
	if !ok {
		t.Fatalf("NewCustomerId(%q) failed", s)
	}
	return id
}

func mustSku(t *testing.T, s string) Sku {
	t.Helper()
	sku, ok := NewSku(s)
	if !ok {
		t.Fatalf("NewSku(%q) failed", s)
	}
	return sku
}

func mustQuantity(t *testing.T, n int64) Quantity {
	t.Helper()
	q, ok := NewQuantity(n)
	if !ok {
		t.Fatalf("NewQuantity(%d) failed", n)
	}
	return q
}

func mustMoney(t *testing.T, n int64) Money {
	t.Helper()
	m, ok := NewMoney(n)
	if !ok {
		t.Fatalf("NewMoney(%d) failed", n)
	}
	return m
}

func TestDomainPrimitiveConstructors(t *testing.T) {
	if _, ok := NewOrderId(""); ok {
		t.Fatal("empty OrderId was accepted")
	}
	if id, ok := NewOrderId("o-1"); !ok || id.Value != "o-1" {
		t.Fatalf("NewOrderId(o-1): %+v %v", id, ok)
	}
	if _, ok := NewCustomerId(""); ok {
		t.Fatal("empty CustomerId was accepted")
	}
	if _, ok := NewSku(""); ok {
		t.Fatal("empty Sku was accepted")
	}
	if _, ok := NewQuantity(0); ok {
		t.Fatal("zero Quantity was accepted")
	}
	if _, ok := NewMoney(-1); ok {
		t.Fatal("negative Money was accepted")
	}
	if m, ok := NewMoney(0); !ok || m.Value != 0 {
		t.Fatalf("NewMoney(0): %+v %v", m, ok)
	}
}

func TestOrderRunsTheSagaToConfirmation(t *testing.T) {
	o, e, ok := Place(mustOrderId(t, "o-1"), mustCustomerId(t, "c-1"), mustSku(t, "sku-1"), mustQuantity(t, 2), mustMoney(t, 500))
	if !ok || e.Kind != KindOrderPlaced() || o.Status != OrderSagaOrderOrderStatusReserving() {
		t.Fatalf("place: %+v %+v %v", o, e, ok)
	}
	o, _ = RecordReservationResult(o, OrderSagaOrderReservationResultHeld())
	o, _ = RecordAuthorizationResult(o, OrderSagaOrderAuthorizationOutcomeAuthorized())
	o, e = Confirm(o)
	if o.Status != OrderSagaOrderOrderStatusConfirmed() || e.Kind != KindOrderConfirmed() || e.Amount != mustMoney(t, 500) {
		t.Fatalf("confirm: %+v %+v", o, e)
	}
	after, rejected := RequestCancel(o)
	if after != o || rejected.Kind != KindCancellationRejected() || rejected.Reason != OrderSagaOrderRejectionReasonConfirmed() {
		t.Fatalf("cancel after the pivot: %+v %+v", after, rejected)
	}
}

func TestOrderFailsWhenAuthorizationIsDeclined(t *testing.T) {
	o, _, _ := Place(mustOrderId(t, "o-2"), mustCustomerId(t, "c-1"), mustSku(t, "sku-1"), mustQuantity(t, 1), mustMoney(t, 100))
	o, _ = RecordReservationResult(o, OrderSagaOrderReservationResultHeld())
	o, _ = RecordAuthorizationResult(o, OrderSagaOrderAuthorizationOutcomeDeclined())
	o, e := RecordReleased(o)
	if o.Status != OrderSagaOrderOrderStatusFailed() || e.FailureReason != OrderSagaOrderFailureReasonAuthorizationDeclined() {
		t.Fatalf("released: %+v %+v", o, e)
	}
	if _, _, ok := Place(mustOrderId(t, "o-3"), mustCustomerId(t, "c-1"), mustSku(t, "sku-1"), Quantity{Value: 0}, mustMoney(t, 100)); ok {
		t.Fatal("a quantity of 0 was placed")
	}
	if _, _, ok := Place(mustOrderId(t, "o-4"), mustCustomerId(t, "c-1"), mustSku(t, "sku-1"), mustQuantity(t, 1), mustMoney(t, 0)); ok {
		t.Fatal("an amount of 0 was placed")
	}
}
