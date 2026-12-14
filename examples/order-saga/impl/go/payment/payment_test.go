package payment

import "testing"

func mustOrderId(t *testing.T, s string) OrderId {
	t.Helper()
	id, ok := NewOrderId(s)
	if !ok {
		t.Fatalf("NewOrderId(%q) failed", s)
	}
	return id
}

func mustPaymentId(t *testing.T, s string) PaymentId {
	t.Helper()
	id, ok := NewPaymentId(s)
	if !ok {
		t.Fatalf("NewPaymentId(%q) failed", s)
	}
	return id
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
	if _, ok := NewPaymentId(""); ok {
		t.Fatal("empty PaymentId was accepted")
	}
	if _, ok := NewMoney(-1); ok {
		t.Fatal("negative Money was accepted")
	}
}

func TestPaymentIsCapturedAtMostOnce(t *testing.T) {
	p, _, ok := RequestAuthorization(mustPaymentId(t, "p-1"), mustOrderId(t, "o-1"), mustMoney(t, 500))
	if !ok {
		t.Fatal("request refused")
	}
	p, e := RecordTimeout(p)
	if p.Status != OrderSagaPaymentPaymentStatusAuthUnknown() || e.Kind != KindAuthorizationTimedOut() {
		t.Fatalf("timeout: %+v %+v", p, e)
	}
	p, _ = RecordQueryResult(p, OrderSagaPaymentQueryResultAuthorized())
	p, _ = Capture(p)
	again, e := Capture(p)
	if again.CaptureCount != 1 || e.Kind != KindPaymentCaptured() {
		t.Fatalf("repeated capture: %+v %+v", again, e)
	}
	if _, _, ok := RequestAuthorization(mustPaymentId(t, "p-2"), mustOrderId(t, "o-2"), mustMoney(t, 0)); ok {
		t.Fatal("an amount of 0 was accepted")
	}
}
