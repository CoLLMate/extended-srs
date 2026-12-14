// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Package shell is the effectful shell of the order saga around the proven pure cores of
// ../../../impl/go (Order, Inventory, Payment).
//
// The shell owns what the cores leave out: storage of the aggregates, the saga that turns an
// order's state into commands (a transactional outbox), at-least-once message delivery, and the
// payment gateway. Every state change goes through a core function; the shell only loads, calls and
// stores.
//
// The shell does not run by itself. Each entry point is one step that a dispatcher, a timer or a
// customer would trigger, so that a test can replay a trace of the Quint model step by step.
package shell

import (
	"fmt"

	"example.com/ordersaga/inventory"
	"example.com/ordersaga/order"
	"example.com/ordersaga/payment"
)

type MsgKind string

const (
	Reserve       MsgKind = "Reserve"
	ReserveResult MsgKind = "ReserveResult"
	Authorize     MsgKind = "Authorize"
	AuthResult    MsgKind = "AuthResult"
	Confirm       MsgKind = "Confirm"
	Capture       MsgKind = "Capture"
	Captured      MsgKind = "Captured"
	Void          MsgKind = "Void"
	Voided        MsgKind = "Voided"
	Release       MsgKind = "Release"
	Released      MsgKind = "Released"
)

type Outcome string

const (
	NoOutcome     Outcome = "None"
	OutHeld       Outcome = "Held"
	OutRejected   Outcome = "Rejected"
	OutAuthorized Outcome = "Authorized"
	OutDeclined   Outcome = "Declined"
	OutUnknown    Outcome = "Unknown"
)

// Msg is a message on the bus. A command carries the quantity only for a reservation.
type Msg struct {
	Kind     MsgKind
	Order    string
	Outcome  Outcome
	Quantity int64
}

func command(kind MsgKind, id string) Msg { return Msg{Kind: kind, Order: id, Outcome: NoOutcome} }

type Decision string

const (
	Approve Decision = "Approve"
	Decline Decision = "Decline"
)

// FakeGateway decides once per idempotency key (the order ID) and answers with that decision from
// then on (ASM-003). The answer to an authorization may come back in time or be lost to a timeout;
// a status query returns the decision, or unknown while there is none.
type FakeGateway struct {
	requested map[string]bool
	decisions map[string]Decision
}

func (g *FakeGateway) submit(key string) { g.requested[key] = true }

// Decide: the request reaches the gateway, which decides. Returns whether it decided now.
func (g *FakeGateway) Decide(key string, d Decision) bool {
	if _, done := g.decisions[key]; !g.requested[key] || done {
		return false
	}
	g.decisions[key] = d
	return true
}

func (g *FakeGateway) Decision(key string) (Decision, bool) {
	d, ok := g.decisions[key]
	return d, ok
}

func (g *FakeGateway) status(key string) payment.OrderSagaPaymentQueryResult {
	switch d, ok := g.decisions[key]; {
	case ok && d == Approve:
		return payment.OrderSagaPaymentQueryResultAuthorized()
	case ok:
		return payment.OrderSagaPaymentQueryResultDeclined()
	default:
		return payment.OrderSagaPaymentQueryResultUnknown()
	}
}

// unitPrice is the price of one unit. The model has no amounts; the shell needs one for the cores.
const unitPrice = 100

// CommandFor is the saga: the command an order's state asks for. It is published in the same step
// as the order change (transactional outbox).
func CommandFor(o order.OrderGo) (Msg, bool) {
	id := o.OrderId.Value
	switch {
	case o.Status == order.OrderSagaOrderOrderStatusReserving():
		return Msg{Kind: Reserve, Order: id, Outcome: NoOutcome, Quantity: o.Quantity.Value}, true
	case o.Status == order.OrderSagaOrderOrderStatusAuthorizing() &&
		o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepRequested():
		return command(Authorize, id), true
	case o.Status == order.OrderSagaOrderOrderStatusAuthorized():
		return command(Confirm, id), true
	case o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepCaptureRequested():
		return command(Capture, id), true
	case o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepVoidRequested():
		return command(Void, id), true
	case o.ReservationStep == order.OrderSagaOrderReservationStepReleaseRequested():
		return command(Release, id), true
	}
	return Msg{}, false
}

type Shell struct {
	skuOf       map[string]string
	orders      map[string]order.OrderGo
	inventories map[string]inventory.InventoryGo
	payments    map[string]payment.PaymentGo
	Gateway     *FakeGateway
	// sent holds every message sent so far: a sent message can be delivered again at any later time.
	sent map[Msg]bool
}

func New(stock map[string]int64, skuOf map[string]string) *Shell {
	s := &Shell{
		skuOf:       skuOf,
		orders:      map[string]order.OrderGo{},
		inventories: map[string]inventory.InventoryGo{},
		payments:    map[string]payment.PaymentGo{},
		Gateway:     &FakeGateway{requested: map[string]bool{}, decisions: map[string]Decision{}},
		sent:        map[Msg]bool{},
	}
	for sku, n := range stock {
		skuDP, ok := inventory.NewSku(sku)
		if !ok {
			panic(fmt.Sprintf("invalid sku %q", sku))
		}
		s.inventories[sku] = inventory.InventoryGo{Sku: skuDP, OnHand: n}
	}
	return s
}

func (s *Shell) Order(id string) (order.OrderGo, bool) {
	o, ok := s.orders[id]
	return o, ok
}

func (s *Shell) Inventory(sku string) (inventory.InventoryGo, bool) {
	i, ok := s.inventories[sku]
	return i, ok
}

func (s *Shell) Payment(id string) (payment.PaymentGo, bool) {
	p, ok := s.payments[id]
	return p, ok
}

func (s *Shell) Sent() []Msg {
	out := make([]Msg, 0, len(s.sent))
	for m := range s.sent {
		out = append(out, m)
	}
	return out
}

func (s *Shell) HasSent(m Msg) bool { return s.sent[m] }

func (s *Shell) publish(m Msg) { s.sent[m] = true }

func (s *Shell) saveOrder(o order.OrderGo) {
	if c, ok := CommandFor(o); ok {
		s.publish(c)
	}
	s.orders[o.OrderId.Value] = o
}

// --- Customer API ---

// PlaceOrder places an order. A second order with the same ID is ignored.
func (s *Shell) PlaceOrder(id string, quantity int64) bool {
	sku, known := s.skuOf[id]
	if _, exists := s.orders[id]; exists || !known {
		return false
	}
	oid, validID := order.NewOrderId(id)
	cid, validCustomer := order.NewCustomerId("c-" + id)
	skuDP, validSku := order.NewSku(sku)
	qty, validQty := order.NewQuantity(quantity)
	amt, validAmt := order.NewMoney(quantity * unitPrice)
	if !validID || !validCustomer || !validSku || !validQty || !validAmt {
		return false
	}
	o, _, ok := order.Place(oid, cid, skuDP, qty, amt)
	if ok {
		s.saveOrder(o)
	}
	return ok
}

// CancelOrder asks to cancel. Returns whether the order took the request; an unknown order, a
// confirmed or failing one rejects it, and a repeated request is taken again without a change.
func (s *Shell) CancelOrder(id string) bool {
	o, ok := s.orders[id]
	if !ok {
		return false
	}
	next, e := order.RequestCancel(o)
	s.saveOrder(next)
	return e.Kind == order.KindCancellationRequested()
}

// --- Message delivery ---

// Deliver hands a message to the aggregate that handles it. Every handler is idempotent: a
// duplicate, or a message that arrives after its stage, changes nothing.
func (s *Shell) Deliver(m Msg) {
	id := m.Order
	switch m.Kind {
	case Reserve:
		s.onReserve(id, m.Quantity)
	case Release:
		s.onRelease(id)
	case Authorize:
		s.onAuthorize(id)
	case Capture:
		s.withPayment(id, payment.Capture)
	case Void:
		s.withPayment(id, payment.Void)
	case ReserveResult:
		r := order.OrderSagaOrderReservationResultRejected()
		if m.Outcome == OutHeld {
			r = order.OrderSagaOrderReservationResultHeld()
		}
		s.withOrder(id, func(o order.OrderGo) (order.OrderGo, order.EventGo) { return order.RecordReservationResult(o, r) })
	case AuthResult:
		r := order.OrderSagaOrderAuthorizationOutcomeUnknown()
		switch m.Outcome {
		case OutAuthorized:
			r = order.OrderSagaOrderAuthorizationOutcomeAuthorized()
		case OutDeclined:
			r = order.OrderSagaOrderAuthorizationOutcomeDeclined()
		}
		s.withOrder(id, func(o order.OrderGo) (order.OrderGo, order.EventGo) { return order.RecordAuthorizationResult(o, r) })
	case Confirm:
		s.withOrder(id, order.Confirm)
	case Captured:
		s.withOrder(id, order.RecordCaptured)
	case Voided:
		s.withOrder(id, order.RecordVoided)
	case Released:
		s.withOrder(id, order.RecordReleased)
	default:
		panic(fmt.Sprintf("unknown message kind %q", m.Kind))
	}
}

func (s *Shell) withOrder(id string, f func(order.OrderGo) (order.OrderGo, order.EventGo)) {
	if o, ok := s.orders[id]; ok {
		next, _ := f(o)
		s.saveOrder(next)
	}
}

func (s *Shell) onReserve(id string, quantity int64) {
	sku := s.skuOf[id]
	inv, ok := s.inventories[sku]
	if !ok {
		return
	}
	oid, validID := inventory.NewOrderId(id)
	qty, validQty := inventory.NewQuantity(quantity)
	if !validID || !validQty {
		return
	}
	next, e := inventory.Reserve(inv, oid, qty)
	s.inventories[sku] = next
	switch e.Kind {
	case inventory.KindStockReserved():
		s.publish(Msg{Kind: ReserveResult, Order: id, Outcome: OutHeld})
	case inventory.KindStockReservationRejected():
		s.publish(Msg{Kind: ReserveResult, Order: id, Outcome: OutRejected})
	}
}

func (s *Shell) onRelease(id string) {
	sku := s.skuOf[id]
	inv, ok := s.inventories[sku]
	if !ok {
		return
	}
	oid, validID := inventory.NewOrderId(id)
	if !validID {
		return
	}
	next, e := inventory.Release(inv, oid)
	s.inventories[sku] = next
	if e.Kind == inventory.KindStockReleased() {
		s.publish(command(Released, id))
	}
}

// onAuthorize: one payment per order, so a second authorize command for the same order is ignored.
// The command carries the amount of the order; the model's messages leave amounts out.
func (s *Shell) onAuthorize(id string) {
	o, placed := s.orders[id]
	if _, exists := s.payments[id]; exists || !placed {
		return
	}
	pid, validPID := payment.NewPaymentId("pay-" + id)
	oid, validID := payment.NewOrderId(id)
	amt, validAmt := payment.NewMoney(o.Amount.Value)
	if !validPID || !validID || !validAmt {
		return
	}
	if p, _, ok := payment.RequestAuthorization(pid, oid, amt); ok {
		s.payments[id] = p
		s.Gateway.submit(id)
	}
}

func (s *Shell) withPayment(id string, f func(payment.PaymentGo) (payment.PaymentGo, payment.EventGo)) {
	p, ok := s.payments[id]
	if !ok {
		return
	}
	next, e := f(p)
	s.payments[id] = next
	switch e.Kind {
	case payment.KindPaymentAuthorized():
		s.publish(Msg{Kind: AuthResult, Order: id, Outcome: OutAuthorized})
	case payment.KindAuthorizationDeclined():
		s.publish(Msg{Kind: AuthResult, Order: id, Outcome: OutDeclined})
	case payment.KindAuthorizationTimedOut():
		s.publish(Msg{Kind: AuthResult, Order: id, Outcome: OutUnknown})
	case payment.KindPaymentCaptured():
		s.publish(command(Captured, id))
	case payment.KindAuthorizationVoided():
		s.publish(command(Voided, id))
	}
}

// --- Payment gateway ---

// GatewayResponds: the gateway's answer to the authorization comes back in time.
func (s *Shell) GatewayResponds(id string) {
	d, ok := s.Gateway.Decision(id)
	if !ok {
		return
	}
	r := payment.OrderSagaPaymentAuthorizationResultDeclined()
	if d == Approve {
		r = payment.OrderSagaPaymentAuthorizationResultAuthorized()
	}
	s.withPayment(id, func(p payment.PaymentGo) (payment.PaymentGo, payment.EventGo) {
		return payment.RecordAuthorizationResult(p, r)
	})
}

// GatewayTimesOut: the authorization call times out, so the result is unknown.
func (s *Shell) GatewayTimesOut(id string) { s.withPayment(id, payment.RecordTimeout) }

// QueryGateway asks the gateway for the status of the authorization.
func (s *Shell) QueryGateway(id string) {
	r := s.Gateway.status(id)
	s.withPayment(id, func(p payment.PaymentGo) (payment.PaymentGo, payment.EventGo) {
		return payment.RecordQueryResult(p, r)
	})
}

// --- Outbox relay ---

// Retry sends the pending command of an order again (at least once).
func (s *Shell) Retry(id string) {
	if o, ok := s.orders[id]; ok {
		if c, ok := CommandFor(o); ok {
			s.publish(c)
		}
	}
}
