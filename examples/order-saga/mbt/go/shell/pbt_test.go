// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

package shell

import (
	"testing"

	"example.com/ordersaga/inventory"
	"example.com/ordersaga/order"
	"example.com/ordersaga/payment"
	"pgregory.net/rapid"
)

func TestPBTDomainPrimitives(t *testing.T) {
	if _, ok := order.NewOrderId(""); ok {
		t.Fatal("empty OrderId must be rejected")
	}
	if _, ok := order.NewCustomerId(""); ok {
		t.Fatal("empty CustomerId must be rejected")
	}
	if _, ok := order.NewSku(""); ok {
		t.Fatal("empty Sku must be rejected")
	}
	if _, ok := inventory.NewOrderId(""); ok {
		t.Fatal("empty inventory OrderId must be rejected")
	}
	if _, ok := inventory.NewSku(""); ok {
		t.Fatal("empty inventory Sku must be rejected")
	}
	if _, ok := payment.NewPaymentId(""); ok {
		t.Fatal("empty PaymentId must be rejected")
	}
	if _, ok := payment.NewOrderId(""); ok {
		t.Fatal("empty payment OrderId must be rejected")
	}

	rapid.Check(t, func(rt *rapid.T) {
		s := rapid.StringMatching(`.+`).Draw(rt, "nonEmpty")
		if v, ok := order.NewOrderId(s); !ok || v.Value != s {
			rt.Fatalf("NewOrderId(%q) failed", s)
		}
		if v, ok := order.NewCustomerId(s); !ok || v.Value != s {
			rt.Fatalf("NewCustomerId(%q) failed", s)
		}
		if v, ok := order.NewSku(s); !ok || v.Value != s {
			rt.Fatalf("NewSku(%q) failed", s)
		}
		if v, ok := inventory.NewOrderId(s); !ok || v.Value != s {
			rt.Fatalf("inventory.NewOrderId(%q) failed", s)
		}
		if v, ok := inventory.NewSku(s); !ok || v.Value != s {
			rt.Fatalf("inventory.NewSku(%q) failed", s)
		}
		if v, ok := payment.NewPaymentId(s); !ok || v.Value != s {
			rt.Fatalf("payment.NewPaymentId(%q) failed", s)
		}
		if v, ok := payment.NewOrderId(s); !ok || v.Value != s {
			rt.Fatalf("payment.NewOrderId(%q) failed", s)
		}

		badQty := rapid.Int64Range(-1000, 0).Draw(rt, "badQty")
		if _, ok := order.NewQuantity(badQty); ok {
			rt.Fatalf("order.NewQuantity(%d) must fail", badQty)
		}
		if _, ok := inventory.NewQuantity(badQty); ok {
			rt.Fatalf("inventory.NewQuantity(%d) must fail", badQty)
		}
		if badQty < 0 {
			if _, ok := order.NewMoney(badQty); ok {
				rt.Fatalf("order.NewMoney(%d) must fail", badQty)
			}
			if _, ok := payment.NewMoney(badQty); ok {
				rt.Fatalf("payment.NewMoney(%d) must fail", badQty)
			}
		} else {
			if v, ok := order.NewMoney(0); !ok || v.Value != 0 {
				rt.Fatal("order.NewMoney(0) must succeed")
			}
			if v, ok := payment.NewMoney(0); !ok || v.Value != 0 {
				rt.Fatal("payment.NewMoney(0) must succeed")
			}
		}

		goodQty := rapid.Int64Range(1, 500).Draw(rt, "goodQty")
		if v, ok := order.NewQuantity(goodQty); !ok || v.Value != goodQty {
			rt.Fatalf("order.NewQuantity(%d) failed", goodQty)
		}
		if v, ok := inventory.NewQuantity(goodQty); !ok || v.Value != goodQty {
			rt.Fatalf("inventory.NewQuantity(%d) failed", goodQty)
		}
		if v, ok := order.NewMoney(goodQty); !ok || v.Value != goodQty {
			rt.Fatalf("order.NewMoney(%d) failed", goodQty)
		}
		if v, ok := payment.NewMoney(goodQty); !ok || v.Value != goodQty {
			rt.Fatalf("payment.NewMoney(%d) failed", goodQty)
		}
	})
}

func TestPBTFakeGatewayGuards(t *testing.T) {
	decisions := []Decision{Approve, Decline}
	rapid.Check(t, func(rt *rapid.T) {
		key := rapid.StringMatching(`.+`).Draw(rt, "key")
		d1 := rapid.SampledFrom(decisions).Draw(rt, "d1")
		d2 := rapid.SampledFrom(decisions).Draw(rt, "d2")

		gw := &FakeGateway{requested: map[string]bool{}, decisions: map[string]Decision{}}
		if gw.Decide(key, d1) {
			rt.Fatalf("Decide before submit must return false for %q", key)
		}
		if _, ok := gw.Decision(key); ok {
			rt.Fatalf("Decision before submit must be absent for %q", key)
		}
		if gw.status(key) != payment.OrderSagaPaymentQueryResultUnknown() {
			rt.Fatal("status before submit must be unknown")
		}

		gw.submit(key)
		if !gw.Decide(key, d1) {
			rt.Fatalf("first Decide after submit must return true for %q", key)
		}
		got, ok := gw.Decision(key)
		if !ok || got != d1 {
			rt.Fatalf("expected decision %v, got %v (ok=%v)", d1, got, ok)
		}
		if gw.Decide(key, d2) {
			rt.Fatalf("duplicate Decide must return false for %q", key)
		}
		got2, ok2 := gw.Decision(key)
		if !ok2 || got2 != d1 {
			rt.Fatalf("duplicate Decide must not overwrite %v with %v", d1, got2)
		}
	})
}

func TestPBTShellBoundaryGuards(t *testing.T) {
	rapid.Check(t, func(rt *rapid.T) {
		unknownID := rapid.StringMatching(`[a-z0-9_-]{1,12}`).Filter(func(s string) bool {
			return s != "o1" && s != "badSku"
		}).Draw(rt, "unknownID")
		badQty := rapid.Int64Range(-1000, 0).Draw(rt, "badQty")
		goodQty := rapid.Int64Range(1, 100).Draw(rt, "goodQty")

		s := New(map[string]int64{"s1": 10}, map[string]string{
			"o1":     "s1",
			"":       "s1",
			"badSku": "",
			"ghost":  "missing-sku",
		})

		if s.PlaceOrder(unknownID, goodQty) {
			rt.Fatalf("unknown order %q must be rejected", unknownID)
		}
		if s.PlaceOrder("", goodQty) {
			rt.Fatal("empty order ID must be rejected")
		}
		if s.PlaceOrder("badSku", goodQty) {
			rt.Fatal("empty SKU must be rejected")
		}
		if s.PlaceOrder("o1", badQty) {
			rt.Fatalf("non-positive quantity %d must be rejected", badQty)
		}
		if s.CancelOrder(unknownID) {
			rt.Fatalf("CancelOrder on unknown %q must return false", unknownID)
		}

		// Invalid DP / unknown entity deliveries must not mutate state
		s.Deliver(Msg{Kind: Reserve, Order: "", Outcome: NoOutcome, Quantity: 1})
		s.Deliver(Msg{Kind: Reserve, Order: "o1", Outcome: NoOutcome, Quantity: badQty})
		s.Deliver(Msg{Kind: Reserve, Order: "ghost", Outcome: NoOutcome, Quantity: 1})
		s.Deliver(Msg{Kind: Release, Order: "", Outcome: NoOutcome})
		s.Deliver(Msg{Kind: Release, Order: "ghost", Outcome: NoOutcome})
		s.Deliver(Msg{Kind: Authorize, Order: "unknown", Outcome: NoOutcome})
		s.Deliver(Msg{Kind: Capture, Order: "unknown", Outcome: NoOutcome})
		s.Deliver(Msg{Kind: Void, Order: "unknown", Outcome: NoOutcome})
		s.GatewayResponds("unknown")
		s.GatewayTimesOut("unknown")
		s.QueryGateway("unknown")
		s.Retry("unknown")

		if len(s.Sent()) != 0 {
			rt.Fatalf("expected 0 sent messages, got %d", len(s.Sent()))
		}

		// Valid place, duplicate place rejected, cancel returns true while reserving
		if !s.PlaceOrder("o1", goodQty) {
			rt.Fatal("valid PlaceOrder must succeed")
		}
		if s.PlaceOrder("o1", goodQty) {
			rt.Fatal("duplicate PlaceOrder must return false")
		}
		if !s.CancelOrder("o1") {
			rt.Fatal("CancelOrder on reserving order must return true")
		}
	})
}

func TestPBTMonetaryCalculation(t *testing.T) {
	rapid.Check(t, func(rt *rapid.T) {
		qty := rapid.Int64Range(1, 500).Draw(rt, "qty")
		s := New(map[string]int64{"s1": qty + 10}, map[string]string{"o1": "s1"})
		if !s.PlaceOrder("o1", qty) {
			rt.Fatalf("PlaceOrder(o1, %d) failed", qty)
		}
		o, ok := s.Order("o1")
		if !ok {
			rt.Fatal("order o1 not found")
		}
		expected := qty * unitPrice
		if o.Quantity.Value != qty {
			rt.Fatalf("quantity mismatch: got %d, want %d", o.Quantity.Value, qty)
		}
		if o.Amount.Value != expected {
			rt.Fatalf("amount mismatch: got %d, want %d", o.Amount.Value, expected)
		}

		s.Deliver(Msg{Kind: Reserve, Order: "o1", Outcome: NoOutcome, Quantity: qty})
		s.Deliver(Msg{Kind: ReserveResult, Order: "o1", Outcome: OutHeld})
		s.Deliver(Msg{Kind: Authorize, Order: "o1", Outcome: NoOutcome})
		p, ok := s.Payment("o1")
		if !ok {
			rt.Fatal("payment o1 not found")
		}
		if p.Amount.Value != expected {
			rt.Fatalf("payment amount mismatch: got %d, want %d", p.Amount.Value, expected)
		}
	})
}

func TestPBTStatefulSafetyInvariants(t *testing.T) {
	orderIDs := []string{"o1", "o2"}
	decisions := []Decision{Approve, Decline}

	rapid.Check(t, func(rt *rapid.T) {
		stock := rapid.Int64Range(0, 5).Draw(rt, "stock")
		nSteps := rapid.IntRange(1, 35).Draw(rt, "nSteps")
		s := New(map[string]int64{"s1": stock}, map[string]string{"o1": "s1", "o2": "s1"})

		for i := 0; i < nSteps; i++ {
			action := rapid.IntRange(0, 7).Draw(rt, "action")
			oid := rapid.SampledFrom(orderIDs).Draw(rt, "oid")
			switch action {
			case 0:
				qty := rapid.Int64Range(1, 4).Draw(rt, "qty")
				s.PlaceOrder(oid, qty)
			case 1:
				s.CancelOrder(oid)
			case 2:
				sent := s.Sent()
				if len(sent) > 0 {
					idx := rapid.IntRange(0, len(sent)-1).Draw(rt, "msgIdx")
					s.Deliver(sent[idx])
				}
			case 3:
				d := rapid.SampledFrom(decisions).Draw(rt, "decision")
				s.Gateway.Decide(oid, d)
			case 4:
				s.GatewayResponds(oid)
			case 5:
				s.GatewayTimesOut(oid)
			case 6:
				s.QueryGateway(oid)
			case 7:
				s.Retry(oid)
			}

			// INV-INV-001 & SAF-001
			inv, _ := s.Inventory("s1")
			var reserved int64
			for idx, status := range inv.Statuses {
				if status == 0 { // Held
					reserved += inv.Quantities[idx]
				}
			}
			if inv.OnHand < 0 || reserved > inv.OnHand {
				rt.Fatalf("SAF-001 violated: reserved=%d onHand=%d", reserved, inv.OnHand)
			}

			for _, id := range orderIDs {
				o, hasO := s.Order(id)
				p, hasP := s.Payment(id)
				if hasO {
					if o.Quantity.Value <= 0 || o.Amount.Value != o.Quantity.Value*unitPrice {
						rt.Fatalf("INV-ORD-001 violated for %s: qty=%d amt=%d", id, o.Quantity.Value, o.Amount.Value)
					}
					if o.Status == order.OrderSagaOrderOrderStatusConfirmed() {
						if o.ReservationStep != order.OrderSagaOrderReservationStepHeld() {
							rt.Fatalf("SAF-002 violated: confirmed order %s without held stock", id)
						}
						if !hasP || (p.Status != payment.OrderSagaPaymentPaymentStatusAuthorized() &&
							p.Status != payment.OrderSagaPaymentPaymentStatusCaptured()) {
							rt.Fatalf("SAF-002 violated: confirmed order %s without authorized/captured payment", id)
						}
					}
					if o.Status == order.OrderSagaOrderOrderStatusFailed() ||
						o.Status == order.OrderSagaOrderOrderStatusCancelled() {
						if hasP && p.Status == payment.OrderSagaPaymentPaymentStatusCaptured() {
							rt.Fatalf("SAF-004 violated: failed/cancelled order %s has captured payment", id)
						}
					}
				}
				if hasP {
					if !hasO || p.Amount.Value != o.Amount.Value {
						rt.Fatalf("INV-PAY-001 violated for %s", id)
					}
					if p.Status == payment.OrderSagaPaymentPaymentStatusAuthorized() ||
						p.Status == payment.OrderSagaPaymentPaymentStatusCaptured() {
						if d, ok := s.Gateway.Decision(id); !ok || d != Approve {
							rt.Fatalf("SAF-003 violated: payment %s authorized/captured without Approve", id)
						}
					}
					if p.Status == payment.OrderSagaPaymentPaymentStatusDeclined() {
						if d, ok := s.Gateway.Decision(id); !ok || d != Decline {
							rt.Fatalf("SAF-003 violated: payment %s declined without Decline", id)
						}
					}
				}
			}
		}
	})
}
