// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

package bdd_test

import (
	"context"
	"fmt"
	"testing"

	"example.com/ordersaga/mbt/shell"
	"example.com/ordersaga/order"
	"example.com/ordersaga/payment"
	"github.com/cucumber/godog"
)

const (
	resHeld     int64 = 0
	resRejected int64 = 1
	resReleased int64 = 2
)

type sagaWorld struct {
	sh                          *shell.Shell
	stock                       map[string]int64
	skuOf                       map[string]string
	gatewayTimeoutOrders        map[string]bool
	gatewayDecisionAfterTimeout map[string]shell.Decision
	lastCancelAccepted          bool
	lastDuplicateOrderAccepted  bool
	reservationsCountBeforeDup  int
	voidObservedBeforeRelease   bool
}

func newSagaWorld() *sagaWorld {
	w := &sagaWorld{
		stock:                       map[string]int64{"SKU-A": 3},
		skuOf:                       map[string]string{"O1": "SKU-A", "O2": "SKU-A"},
		gatewayTimeoutOrders:        map[string]bool{},
		gatewayDecisionAfterTimeout: map[string]shell.Decision{},
	}
	w.initShell()
	return w
}

func (w *sagaWorld) initShell() {
	w.sh = shell.New(w.stock, w.skuOf)
}

func (w *sagaWorld) reservationOf(orderID string) (status int64, qty int64, ok bool) {
	sku := w.skuOf[orderID]
	if sku == "" {
		sku = "SKU-A"
	}
	inv, found := w.sh.Inventory(sku)
	if !found {
		return 0, 0, false
	}
	for i, oid := range inv.OrderIds {
		if oid == orderID {
			return inv.Statuses[i], inv.Quantities[i], true
		}
	}
	return 0, 0, false
}

func (w *sagaWorld) heldTotal(sku string) int64 {
	inv, ok := w.sh.Inventory(sku)
	if !ok {
		return 0
	}
	var sum int64
	for i, st := range inv.Statuses {
		if st == resHeld {
			sum += inv.Quantities[i]
		}
	}
	return sum
}

func (w *sagaWorld) driveUntilStable(orderID string) {
	for i := 0; i < 16; i++ {
		o, ok := w.sh.Order(orderID)
		if !ok {
			return
		}
		if o.Status == order.OrderSagaOrderOrderStatusConfirmed() && o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepCaptured() {
			return
		}
		if o.Status == order.OrderSagaOrderOrderStatusFailed() || o.Status == order.OrderSagaOrderOrderStatusCancelled() {
			return
		}

		progressed := false
		for _, m := range w.sh.Sent() {
			if m.Order != orderID {
				continue
			}
			p, hasPay := w.sh.Payment(orderID)
			resStatus, _, hasRes := w.reservationOf(orderID)

			switch m.Kind {
			case shell.Reserve:
				if !hasRes {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.ReserveResult:
				if o.Status == order.OrderSagaOrderOrderStatusReserving() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Authorize:
				if !hasPay {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.AuthResult:
				if o.Status == order.OrderSagaOrderOrderStatusAuthorizing() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Confirm:
				if o.Status == order.OrderSagaOrderOrderStatusAuthorized() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Capture:
				if hasPay && p.Status == payment.OrderSagaPaymentPaymentStatusAuthorized() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Captured:
				if o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepCaptureRequested() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Void:
				if hasPay && p.Status == payment.OrderSagaPaymentPaymentStatusAuthorized() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Voided:
				if o.AuthorizationStep == order.OrderSagaOrderAuthorizationStepVoidRequested() {
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Release:
				if hasRes && resStatus == resHeld {
					if hasPay && p.Status == payment.OrderSagaPaymentPaymentStatusVoided() {
						w.voidObservedBeforeRelease = true
					}
					w.sh.Deliver(m)
					progressed = true
				}
			case shell.Released:
				if o.ReservationStep == order.OrderSagaOrderReservationStepReleaseRequested() {
					w.sh.Deliver(m)
					progressed = true
				}
			}
		}
		if !progressed {
			return
		}
	}
}

func InitializeScenario(ctx *godog.ScenarioContext) {
	var w *sagaWorld

	ctx.Before(func(c context.Context, sc *godog.Scenario) (context.Context, error) {
		w = newSagaWorld()
		return c, nil
	})

	// GIVEN
	ctx.Step(`^(\S+) の在庫数が (\d+)、引き当て済みの数量が (\d+)$`, func(sku string, onHand, reserved int64) error {
		if reserved != 0 {
			return fmt.Errorf("expected reserved=0, got %d", reserved)
		}
		w.stock[sku] = onHand
		w.initShell()
		return nil
	})

	ctx.Step(`^(\S+) の在庫数が (\d+)$`, func(sku string, onHand int64) error {
		w.stock[sku] = onHand
		w.initShell()
		return nil
	})

	ctx.Step(`^決済代行サービスは (\S+) の与信に成功しているが、応答がタイムアウトする$`, func(orderID string) error {
		w.gatewayTimeoutOrders[orderID] = true
		w.gatewayDecisionAfterTimeout[orderID] = shell.Approve
		return nil
	})

	ctx.Step(`^注文 (\S+) が CONFIRMED で、決済は CAPTURED$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		if !w.sh.Gateway.Decide(orderID, shell.Approve) {
			return fmt.Errorf("gateway decide failed for %s", orderID)
		}
		w.sh.GatewayResponds(orderID)
		w.driveUntilStable(orderID)
		o, _ := w.sh.Order(orderID)
		p, _ := w.sh.Payment(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusConfirmed() || p.Status != payment.OrderSagaPaymentPaymentStatusCaptured() {
			return fmt.Errorf("expected CONFIRMED/CAPTURED, got %v/%v", o.Status, p.Status)
		}
		inv, _ := w.sh.Inventory("SKU-A")
		w.reservationsCountBeforeDup = len(inv.OrderIds)
		return nil
	})

	ctx.Step(`^注文 (\S+) が RESERVING で、引き当ての結果はまだ届いていない$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusReserving() {
			return fmt.Errorf("expected RESERVING, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^注文 (\S+) が AUTHORIZING で、与信の結果はまだ届いていない$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		o, _ := w.sh.Order(orderID)
		p, _ := w.sh.Payment(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusAuthorizing() || p.Status != payment.OrderSagaPaymentPaymentStatusAuthPending() {
			return fmt.Errorf("expected AUTHORIZING/AUTH_PENDING, got %v/%v", o.Status, p.Status)
		}
		return nil
	})

	ctx.Step(`^注文 (\S+) の決済が AUTH_UNKNOWN で、問い合わせ中$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		w.sh.GatewayTimesOut(orderID)
		w.sh.Deliver(shell.Msg{Kind: shell.AuthResult, Order: orderID, Outcome: shell.OutUnknown})
		p, _ := w.sh.Payment(orderID)
		if p.Status != payment.OrderSagaPaymentPaymentStatusAuthUnknown() {
			return fmt.Errorf("expected AUTH_UNKNOWN, got %v", p.Status)
		}
		return nil
	})

	ctx.Step(`^注文 (\S+) が AUTHORIZED で、確定の操作はまだ行われていない$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		if !w.sh.Gateway.Decide(orderID, shell.Approve) {
			return fmt.Errorf("gateway decide failed")
		}
		w.sh.GatewayResponds(orderID)
		w.sh.Deliver(shell.Msg{Kind: shell.AuthResult, Order: orderID, Outcome: shell.OutAuthorized})
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusAuthorized() {
			return fmt.Errorf("expected AUTHORIZED, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^注文 (\S+) が CONFIRMED$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		w.sh.Gateway.Decide(orderID, shell.Approve)
		w.sh.GatewayResponds(orderID)
		w.driveUntilStable(orderID)
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusConfirmed() {
			return fmt.Errorf("expected CONFIRMED, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^注文 (\S+) の cancelRequested が true で、補償中$`, func(orderID string) error {
		if !w.sh.PlaceOrder(orderID, 1) {
			return fmt.Errorf("failed to place order %s", orderID)
		}
		w.driveUntilStable(orderID)
		w.sh.Gateway.Decide(orderID, shell.Approve)
		w.sh.GatewayResponds(orderID)
		w.sh.Deliver(shell.Msg{Kind: shell.AuthResult, Order: orderID, Outcome: shell.OutAuthorized})
		if !w.sh.CancelOrder(orderID) {
			return fmt.Errorf("expected cancel accepted")
		}
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusCompensating() || !o.CancelRequested {
			return fmt.Errorf("expected COMPENSATING with cancelRequested=true, got %v/%v", o.Status, o.CancelRequested)
		}
		return nil
	})

	// WHEN
	ctx.Step(`^顧客が注文 (\S+) で (\S+) を (\d+) 個注文する$`, func(orderID, sku string, qty int64) error {
		w.skuOf[orderID] = sku
		if !w.sh.PlaceOrder(orderID, qty) {
			return fmt.Errorf("place order failed")
		}
		w.driveUntilStable(orderID)
		if w.gatewayTimeoutOrders[orderID] {
			w.sh.GatewayTimesOut(orderID)
			w.sh.Deliver(shell.Msg{Kind: shell.AuthResult, Order: orderID, Outcome: shell.OutUnknown})
		}
		return nil
	})

	ctx.Step(`^決済代行サービスが与信に成功する$`, func() error {
		if !w.sh.Gateway.Decide("O1", shell.Approve) {
			return fmt.Errorf("gateway decide failed")
		}
		w.sh.GatewayResponds("O1")
		w.driveUntilStable("O1")
		return nil
	})

	ctx.Step(`^決済代行サービスが与信を断る$`, func() error {
		if !w.sh.Gateway.Decide("O1", shell.Decline) {
			return fmt.Errorf("gateway decide failed")
		}
		w.sh.GatewayResponds("O1")
		w.driveUntilStable("O1")
		return nil
	})

	ctx.Step(`^注文 (\S+) と (\S+) が、それぞれ (\S+) を (\d+) 個ずつ同時に注文する$`, func(o1, o2, sku string, qty int64) error {
		w.skuOf[o1] = sku
		w.skuOf[o2] = sku
		if !w.sh.PlaceOrder(o1, qty) || !w.sh.PlaceOrder(o2, qty) {
			return fmt.Errorf("place orders failed")
		}
		w.sh.Deliver(shell.Msg{Kind: shell.Reserve, Order: o1, Outcome: shell.NoOutcome, Quantity: qty})
		w.sh.Deliver(shell.Msg{Kind: shell.Reserve, Order: o2, Outcome: shell.NoOutcome, Quantity: qty})
		w.driveUntilStable(o1)
		w.driveUntilStable(o2)
		return nil
	})

	ctx.Step(`^注文 (\S+) の注文コマンドが再送される$`, func(orderID string) error {
		w.lastDuplicateOrderAccepted = w.sh.PlaceOrder(orderID, 1)
		return nil
	})

	ctx.Step(`^(\S+) の与信成功の通知が重複して届く$`, func(orderID string) error {
		w.sh.Deliver(shell.Msg{Kind: shell.AuthResult, Order: orderID, Outcome: shell.OutAuthorized})
		w.sh.Deliver(shell.Msg{Kind: shell.Capture, Order: orderID, Outcome: shell.NoOutcome})
		return nil
	})

	ctx.Step(`^顧客が (\S+) のキャンセルを求める$`, func(orderID string) error {
		w.lastCancelAccepted = w.sh.CancelOrder(orderID)
		return nil
	})

	ctx.Step(`^その後、引き当ての結果（HELD）が届く$`, func() error {
		w.sh.Deliver(shell.Msg{Kind: shell.Reserve, Order: "O1", Outcome: shell.NoOutcome, Quantity: 1})
		w.sh.Deliver(shell.Msg{Kind: shell.ReserveResult, Order: "O1", Outcome: shell.OutHeld})
		w.driveUntilStable("O1")
		return nil
	})

	ctx.Step(`^その後、与信成功の結果が届く$`, func() error {
		if !w.sh.Gateway.Decide("O1", shell.Approve) {
			return fmt.Errorf("gateway decide failed")
		}
		w.sh.GatewayResponds("O1")
		w.driveUntilStable("O1")
		return nil
	})

	ctx.Step(`^その後、与信失敗の結果が届く$`, func() error {
		if !w.sh.Gateway.Decide("O1", shell.Decline) {
			return fmt.Errorf("gateway decide failed")
		}
		w.sh.GatewayResponds("O1")
		w.driveUntilStable("O1")
		return nil
	})

	ctx.Step(`^(\S+) のキャンセル要求が再送される$`, func(orderID string) error {
		w.lastCancelAccepted = w.sh.CancelOrder(orderID)
		return nil
	})

	// THEN
	ctx.Step(`^(\S+) は CONFIRMED になる$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusConfirmed() {
			return fmt.Errorf("expected CONFIRMED, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^(\S+) の引当記録 (\S+) は HELD、数量 (\d+)$`, func(_sku, orderID string, qty int64) error {
		st, q, ok := w.reservationOf(orderID)
		if !ok {
			return fmt.Errorf("reservation not found for %s", orderID)
		}
		if st != resHeld || q != qty {
			return fmt.Errorf("expected HELD/%d, got %d/%d", qty, st, q)
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済は CAPTURED、captureCount は (\d+)$`, func(orderID string, count int64) error {
		p, ok := w.sh.Payment(orderID)
		if !ok {
			return fmt.Errorf("payment not found for %s", orderID)
		}
		if p.Status != payment.OrderSagaPaymentPaymentStatusCaptured() || int64(p.CaptureCount) != count {
			return fmt.Errorf("expected CAPTURED/%d, got %v/%d", count, p.Status, p.CaptureCount)
		}
		return nil
	})

	ctx.Step(`^(\S+) と (\S+) のうち一方だけが引き当てに成功する$`, func(o1, o2 string) error {
		s1, _, ok1 := w.reservationOf(o1)
		s2, _, ok2 := w.reservationOf(o2)
		held := 0
		if ok1 && s1 == resHeld {
			held++
		}
		if ok2 && s2 == resHeld {
			held++
		}
		if held != 1 {
			return fmt.Errorf("expected exactly 1 HELD, got %d", held)
		}
		return nil
	})

	ctx.Step(`^もう一方は FAILED（failureReason = OUT_OF_STOCK）になり、決済は作られない$`, func() error {
		o2, _ := w.sh.Order("O2")
		if o2.Status != order.OrderSagaOrderOrderStatusFailed() || o2.FailureReason != order.OrderSagaOrderFailureReasonOutOfStock() {
			return fmt.Errorf("expected FAILED/OUT_OF_STOCK, got %v/%v", o2.Status, o2.FailureReason)
		}
		if _, hasPay := w.sh.Payment("O2"); hasPay {
			return fmt.Errorf("expected no payment for O2")
		}
		return nil
	})

	ctx.Step(`^(\S+) の HELD の数量の合計は (\d+) を超えない（INV-INV-001）$`, func(sku string, maxHeld int64) error {
		if total := w.heldTotal(sku); total > maxHeld {
			return fmt.Errorf("held total %d exceeds %d", total, maxHeld)
		}
		return nil
	})

	ctx.Step(`^(\S+) は FAILED（failureReason = AUTHORIZATION_DECLINED）になる$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusFailed() || o.FailureReason != order.OrderSagaOrderFailureReasonAuthorizationDeclined() {
			return fmt.Errorf("expected FAILED/AUTHORIZATION_DECLINED, got %v/%v", o.Status, o.FailureReason)
		}
		return nil
	})

	ctx.Step(`^(\S+) の引当記録 (\S+) は RELEASED、引き当て済みの数量は (\d+) に戻る$`, func(sku, orderID string, expectedHeld int64) error {
		st, _, ok := w.reservationOf(orderID)
		if !ok || st != resReleased || w.heldTotal(sku) != expectedHeld {
			return fmt.Errorf("expected RELEASED/%d, got %d/%d", expectedHeld, st, w.heldTotal(sku))
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済は DECLINED、captureCount は (\d+)$`, func(orderID string, count int64) error {
		p, _ := w.sh.Payment(orderID)
		if p.Status != payment.OrderSagaPaymentPaymentStatusDeclined() || int64(p.CaptureCount) != count {
			return fmt.Errorf("expected DECLINED/%d, got %v/%d", count, p.Status, p.CaptureCount)
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済は AUTH_UNKNOWN になり、システムは決済の状態を問い合わせる$`, func(orderID string) error {
		p, _ := w.sh.Payment(orderID)
		st, _, ok := w.reservationOf(orderID)
		if p.Status != payment.OrderSagaPaymentPaymentStatusAuthUnknown() || !ok || st != resHeld {
			return fmt.Errorf("expected AUTH_UNKNOWN/HELD, got %v/%d", p.Status, st)
		}
		dec := w.gatewayDecisionAfterTimeout[orderID]
		if dec == "" {
			dec = shell.Approve
		}
		w.sh.Gateway.Decide(orderID, dec)
		w.sh.QueryGateway(orderID)
		return nil
	})

	ctx.Step(`^問い合わせで AUTHORIZED に定まり、(\S+) は CONFIRMED になる$`, func(orderID string) error {
		p, _ := w.sh.Payment(orderID)
		if p.Status != payment.OrderSagaPaymentPaymentStatusAuthorized() {
			return fmt.Errorf("expected AUTHORIZED, got %v", p.Status)
		}
		w.driveUntilStable(orderID)
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusConfirmed() {
			return fmt.Errorf("expected CONFIRMED, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^結果不明の間、(\S+) の引当記録 (\S+) は HELD のまま戻されない（SAF-003）$`, func(_sku, orderID string) error {
		st, _, ok := w.reservationOf(orderID)
		if !ok || st != resHeld {
			return fmt.Errorf("expected HELD, got %d", st)
		}
		return nil
	})

	ctx.Step(`^新しい注文・引当記録・決済は作られない$`, func() error {
		if w.lastDuplicateOrderAccepted {
			return fmt.Errorf("expected duplicate order rejected")
		}
		inv, _ := w.sh.Inventory("SKU-A")
		if len(inv.OrderIds) != w.reservationsCountBeforeDup {
			return fmt.Errorf("reservation count changed")
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済の captureCount は (\d+) のまま（SAF-001）$`, func(orderID string, count int64) error {
		p, _ := w.sh.Payment(orderID)
		if int64(p.CaptureCount) != count {
			return fmt.Errorf("expected captureCount=%d, got %d", count, p.CaptureCount)
		}
		return nil
	})

	ctx.Step(`^キャンセルは受け付けられ、(\S+) の cancelRequested は true になる$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if !w.lastCancelAccepted || !o.CancelRequested {
			return fmt.Errorf("expected cancel accepted and cancelRequested=true")
		}
		return nil
	})

	ctx.Step(`^与信は依頼されない$`, func() error {
		if _, hasPay := w.sh.Payment("O1"); hasPay {
			return fmt.Errorf("expected no payment requested")
		}
		return nil
	})

	ctx.Step(`^SKU の引当記録 (\S+) は RELEASED になり、(\S+) は CANCELLED になる$`, func(orderID, orderID2 string) error {
		st, _, ok := w.reservationOf(orderID)
		o, _ := w.sh.Order(orderID2)
		if !ok || st != resReleased || o.Status != order.OrderSagaOrderOrderStatusCancelled() {
			return fmt.Errorf("expected RELEASED/CANCELLED, got %d/%v", st, o.Status)
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済は VOIDED になり、その後に引当記録 (\S+) が RELEASED になる$`, func(orderID, orderID2 string) error {
		p, _ := w.sh.Payment(orderID)
		st, _, ok := w.reservationOf(orderID2)
		if p.Status != payment.OrderSagaPaymentPaymentStatusVoided() || !ok || st != resReleased || !w.voidObservedBeforeRelease {
			return fmt.Errorf("expected VOIDED then RELEASED, got %v/%d (voidBeforeRelease=%v)", p.Status, st, w.voidObservedBeforeRelease)
		}
		return nil
	})

	ctx.Step(`^(\S+) は CANCELLED になり、決済の captureCount は (\d+)$`, func(orderID string, count int64) error {
		o, _ := w.sh.Order(orderID)
		p, _ := w.sh.Payment(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusCancelled() || int64(p.CaptureCount) != count {
			return fmt.Errorf("expected CANCELLED/%d, got %v/%d", count, o.Status, p.CaptureCount)
		}
		return nil
	})

	ctx.Step(`^引当記録 (\S+) が RELEASED になる$`, func(orderID string) error {
		st, _, ok := w.reservationOf(orderID)
		if !ok || st != resReleased {
			return fmt.Errorf("expected RELEASED, got %d", st)
		}
		return nil
	})

	ctx.Step(`^(\S+) は CANCELLED になる（FAILED ではない）$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusCancelled() {
			return fmt.Errorf("expected CANCELLED, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^キャンセルは受け付けられる$`, func() error {
		if !w.lastCancelAccepted {
			return fmt.Errorf("expected cancel accepted")
		}
		return nil
	})

	ctx.Step(`^問い合わせで結果が定まるまで、引当記録 (\S+) は HELD のまま$`, func(orderID string) error {
		st, _, ok := w.reservationOf(orderID)
		if !ok || st != resHeld {
			return fmt.Errorf("expected HELD, got %d", st)
		}
		return nil
	})

	ctx.Step(`^結果が定まった後、成功なら与信の取消と引き当ての戻し、失敗なら引き当ての戻しを行い、(\S+) は CANCELLED になる$`, func(orderID string) error {
		w.sh.Gateway.Decide(orderID, shell.Approve)
		w.sh.QueryGateway(orderID)
		w.driveUntilStable(orderID)
		p, _ := w.sh.Payment(orderID)
		st, _, ok := w.reservationOf(orderID)
		o, _ := w.sh.Order(orderID)
		if p.Status != payment.OrderSagaPaymentPaymentStatusVoided() || !ok || st != resReleased || o.Status != order.OrderSagaOrderOrderStatusCancelled() {
			return fmt.Errorf("expected VOIDED/RELEASED/CANCELLED, got %v/%d/%v", p.Status, st, o.Status)
		}
		return nil
	})

	ctx.Step(`^(\S+) は記録と同じ操作で COMPENSATING に移り、その後の確定の操作は成功しない$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusCompensating() {
			return fmt.Errorf("expected COMPENSATING, got %v", o.Status)
		}
		w.sh.Deliver(shell.Msg{Kind: shell.Confirm, Order: orderID, Outcome: shell.NoOutcome})
		o, _ = w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusCompensating() {
			return fmt.Errorf("expected still COMPENSATING after Confirm, got %v", o.Status)
		}
		return nil
	})

	ctx.Step(`^(\S+) の決済は VOIDED、その後に引当記録 (\S+) は RELEASED になり、(\S+) は CANCELLED になる$`, func(orderID, orderID2, orderID3 string) error {
		w.driveUntilStable(orderID)
		p, _ := w.sh.Payment(orderID)
		st, _, ok := w.reservationOf(orderID2)
		o, _ := w.sh.Order(orderID3)
		if p.Status != payment.OrderSagaPaymentPaymentStatusVoided() || !ok || st != resReleased || !w.voidObservedBeforeRelease || o.Status != order.OrderSagaOrderOrderStatusCancelled() {
			return fmt.Errorf("expected VOIDED->RELEASED/CANCELLED, got %v/%d/%v", p.Status, st, o.Status)
		}
		return nil
	})

	ctx.Step(`^キャンセルは拒否される$`, func() error {
		if w.lastCancelAccepted {
			return fmt.Errorf("expected cancel rejected")
		}
		return nil
	})

	ctx.Step(`^(\S+) は CONFIRMED のままで、cancelRequested は false のまま$`, func(orderID string) error {
		o, _ := w.sh.Order(orderID)
		if o.Status != order.OrderSagaOrderOrderStatusConfirmed() || o.CancelRequested {
			return fmt.Errorf("expected CONFIRMED/false, got %v/%v", o.Status, o.CancelRequested)
		}
		return nil
	})

	ctx.Step(`^受付済みと応答し、注文の状態は変わらない$`, func() error {
		o, _ := w.sh.Order("O1")
		if !w.lastCancelAccepted || o.Status != order.OrderSagaOrderOrderStatusCompensating() {
			return fmt.Errorf("expected accepted/COMPENSATING, got %v/%v", w.lastCancelAccepted, o.Status)
		}
		return nil
	})

	ctx.Step(`^与信の取消と引き当ての戻しは、それぞれ 1 回分しか効かない$`, func() error {
		w.driveUntilStable("O1")
		p, _ := w.sh.Payment("O1")
		st, _, ok := w.reservationOf("O1")
		o, _ := w.sh.Order("O1")
		if p.Status != payment.OrderSagaPaymentPaymentStatusVoided() || !ok || st != resReleased || o.Status != order.OrderSagaOrderOrderStatusCancelled() {
			return fmt.Errorf("expected VOIDED/RELEASED/CANCELLED, got %v/%d/%v", p.Status, st, o.Status)
		}
		w.sh.Deliver(shell.Msg{Kind: shell.Void, Order: "O1", Outcome: shell.NoOutcome})
		w.sh.Deliver(shell.Msg{Kind: shell.Release, Order: "O1", Outcome: shell.NoOutcome})
		p, _ = w.sh.Payment("O1")
		st, _, _ = w.reservationOf("O1")
		if p.Status != payment.OrderSagaPaymentPaymentStatusVoided() || st != resReleased {
			return fmt.Errorf("idempotency violated")
		}
		return nil
	})
}

func TestFeatures(t *testing.T) {
	suite := godog.TestSuite{
		ScenarioInitializer: InitializeScenario,
		Options: &godog.Options{
			Format:   "pretty",
			NoColors: true,
			Paths:    []string{"../features"},
			TestingT: t,
		},
	}

	if suite.Run() != 0 {
		t.Fatal("non-zero status returned, failed to run feature tests")
	}
}
