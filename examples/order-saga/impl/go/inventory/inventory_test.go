package inventory

import (
	"fmt"
	"math/rand"
	"testing"

	"github.com/conao3/leanfran-go"
)

func mustOrderId(t *testing.T, s string) OrderId {
	t.Helper()
	id, ok := NewOrderId(s)
	if !ok {
		t.Fatalf("NewOrderId(%q) failed", s)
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

func TestDomainPrimitiveConstructors(t *testing.T) {
	if _, ok := NewOrderId(""); ok {
		t.Fatal("empty OrderId was accepted")
	}
	if _, ok := NewSku(""); ok {
		t.Fatal("empty Sku was accepted")
	}
	if _, ok := NewQuantity(0); ok {
		t.Fatal("zero Quantity was accepted")
	}
}

func TestInventoryReservesUntilTheStockRunsOut(t *testing.T) {
	o1 := mustOrderId(t, "o-1")
	o2 := mustOrderId(t, "o-2")
	o3 := mustOrderId(t, "o-3")
	inv := InventoryGo{Sku: mustSku(t, "sku-1"), OnHand: 3}
	inv, e := Reserve(inv, o1, mustQuantity(t, 2))
	if e.Kind != KindStockReserved() || e.Quantity != mustQuantity(t, 2) {
		t.Fatalf("first reserve: %+v", e)
	}
	inv, e = Reserve(inv, o2, mustQuantity(t, 2))
	if e.Kind != KindStockReservationRejected() {
		t.Fatalf("second reserve oversold: %+v", e)
	}
	again, e := Reserve(inv, o1, mustQuantity(t, 2))
	if e.Kind != KindStockReserved() || len(again.OrderIds) != 2 {
		t.Fatalf("a repeated reserve is not idempotent: %+v %+v", again, e)
	}
	inv, e = Release(inv, o1)
	if e.Kind != KindStockReleased() || inv.Statuses[0] != 2 {
		t.Fatalf("release: %+v %+v", inv, e)
	}
	if _, e = Release(inv, o2); e.Kind != KindNone() {
		t.Fatalf("a rejected record was released: %+v", e)
	}
	if _, e = Reserve(inv, o3, Quantity{Value: 0}); e.Kind != KindNone() {
		t.Fatalf("a quantity of 0 was reserved: %+v", e)
	}
}

// The generated random tests rarely draw a valid inventory, so their ensures hold vacuously. This test
// builds valid inventories by running the behaviours from an empty one, and checks the same ensures
// (the compiled Lean predicates) on every step.
func TestInventoryMatchesTheSpecOnValidInventories(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	for run := 0; run < 200; run++ {
		inv := InventoryGo{Sku: mustSku(t, "sku"), OnHand: r.Int63n(20)}
		for step := 0; step < 30; step++ {
			if ok, err := Valid(inv); err != nil || !ok {
				t.Fatalf("run %d step %d: invalid inventory %+v (%v)", run, step, inv, err)
			}
			id := mustOrderId(t, fmt.Sprintf("o-%d", r.Intn(12)))
			var ok bool
			var err error
			if r.Intn(3) == 0 {
				next, e := Release(inv, id)
				ok, err = ReleaseAsSpec(inv, id, leanfran.Pair[InventoryGo, EventGo]{Fst: next, Snd: e})
				inv = next
			} else {
				q := Quantity{Value: r.Int63n(6) - 1}
				next, e := Reserve(inv, id, q)
				ok, err = ReserveAsSpec(inv, id, q, leanfran.Pair[InventoryGo, EventGo]{Fst: next, Snd: e})
				inv = next
			}
			if err != nil || !ok {
				t.Fatalf("run %d step %d: the Go result differs from the spec (%v)", run, step, err)
			}
		}
	}
}
