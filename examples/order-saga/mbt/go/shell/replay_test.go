// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

package shell

// Replays the trace set (../../trace-set.json, generated into ../../traces by
// ../../scripts/gen-traces.ts) against the Go shell. After every step the abstract state of the
// shell must equal the model state of the trace.

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"testing"

	"example.com/ordersaga/inventory"
	"example.com/ordersaga/order"
	"example.com/ordersaga/payment"
)

// The instance of the model (module order_saga_mbt).
var (
	orderIDs = []string{"o1", "o2", "o3"}
	skuOf    = map[string]string{"o1": "A", "o2": "A", "o3": "A"}
	stock    = map[string]int64{"A": 2}
)

const mbtDir = "../.."

// --- ITF ---

// decode turns an ITF value into plain JSON: #bigint to a number, #map to an object, #set to a
// sorted array, a variant without a payload to its tag. It follows ../../ts/itf.ts.
func decode(v any) any {
	switch x := v.(type) {
	case []any:
		out := make([]any, len(x))
		for i, e := range x {
			out[i] = decode(e)
		}
		return out
	case map[string]any:
		if b, ok := x["#bigint"]; ok {
			n, err := strconv.ParseInt(b.(string), 10, 64)
			if err != nil {
				panic(err)
			}
			return n
		}
		if m, ok := x["#map"]; ok {
			out := map[string]any{}
			for _, kv := range m.([]any) {
				pair := kv.([]any)
				out[fmt.Sprint(decode(pair[0]))] = decode(pair[1])
			}
			return out
		}
		if s, ok := x["#set"]; ok {
			return sortedByCanon(decode(s).([]any))
		}
		if t, ok := x["#tup"]; ok {
			return decode(t)
		}
		if tag, ok := x["tag"]; ok && len(x) == 2 {
			if val, ok := x["value"]; ok {
				d := decode(val)
				if arr, isArr := d.([]any); isArr && len(arr) == 0 {
					return tag
				}
				return map[string]any{"tag": tag, "value": d}
			}
		}
		out := map[string]any{}
		for k, e := range x {
			out[k] = decode(e)
		}
		return out
	default:
		return v
	}
}

// canon is JSON with sorted object keys, as encoding/json writes maps.
func canon(v any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		panic(err)
	}
	return string(bytes.TrimRight(buf.Bytes(), "\n"))
}

func sortedByCanon(xs []any) []any {
	sort.Slice(xs, func(i, j int) bool { return canon(xs[i]) < canon(xs[j]) })
	return xs
}

type traceRow struct {
	Name     string `json:"name"`
	Step     string `json:"step"`
	Seed     string `json:"seed"`
	Samples  int    `json:"samples"`
	MaxSteps int    `json:"maxSteps"`
}

type traceSet struct {
	Spec string     `json:"spec"`
	Main string     `json:"main"`
	Rows []traceRow `json:"rows"`
}

type rowManifest struct {
	Traces  int            `json:"traces"`
	States  int            `json:"states"`
	Digest  string         `json:"digest"`
	Actions map[string]int `json:"actions"`
}

func readJSON(t *testing.T, path string, v any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, v); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
}

var seqRe = regexp.MustCompile(`_(\d+)\.itf\.json$`)

func traceFiles(t *testing.T, row traceRow) []string {
	files, err := filepath.Glob(filepath.Join(mbtDir, "traces", row.Name, "*.itf.json"))
	if err != nil {
		t.Fatal(err)
	}
	seq := func(f string) int {
		n, _ := strconv.Atoi(seqRe.FindStringSubmatch(f)[1])
		return n
	}
	sort.Slice(files, func(i, j int) bool { return seq(files[i]) < seq(files[j]) })
	return files
}

type state struct {
	action string
	picks  map[string]any
	world  any
}

// readTrace returns the decoded states of a trace file and the raw states, `#meta` left in.
func readTrace(t *testing.T, file, main string) ([]state, any) {
	var raw struct {
		States []map[string]any `json:"states"`
	}
	readJSON(t, file, &raw)
	all := make([]any, len(raw.States))
	out := make([]state, len(raw.States))
	for i, s := range raw.States {
		all[i] = s
		picks := map[string]any{}
		for k, v := range decode(s["mbt::nondetPicks"]).(map[string]any) {
			if m, ok := v.(map[string]any); ok && m["tag"] == "Some" {
				picks[k] = m["value"]
			}
		}
		out[i] = state{
			action: s["mbt::actionTaken"].(string),
			picks:  picks,
			world:  decode(s[main+"::order_saga::world"]),
		}
	}
	return out, decode(all)
}

// --- Shell → abstract state (the model's `world`) ---

var statusName = map[order.OrderSagaOrderOrderStatus]string{
	order.OrderSagaOrderOrderStatusReserving():    "Reserving",
	order.OrderSagaOrderOrderStatusAuthorizing():  "Authorizing",
	order.OrderSagaOrderOrderStatusAuthorized():   "Authorized",
	order.OrderSagaOrderOrderStatusConfirmed():    "Confirmed",
	order.OrderSagaOrderOrderStatusCompensating(): "Compensating",
	order.OrderSagaOrderOrderStatusCancelled():    "Cancelled",
	order.OrderSagaOrderOrderStatusFailed():       "Failed",
}

var reservationStepName = map[order.OrderSagaOrderReservationStep]string{
	order.OrderSagaOrderReservationStepRequested():        "RsRequested",
	order.OrderSagaOrderReservationStepHeld():             "RsHeld",
	order.OrderSagaOrderReservationStepRejected():         "RsRejected",
	order.OrderSagaOrderReservationStepReleaseRequested(): "RsReleaseRequested",
	order.OrderSagaOrderReservationStepReleased():         "RsReleased",
}

var authorizationStepName = map[order.OrderSagaOrderAuthorizationStep]string{
	order.OrderSagaOrderAuthorizationStepNotRequested():     "AzNotRequested",
	order.OrderSagaOrderAuthorizationStepRequested():        "AzRequested",
	order.OrderSagaOrderAuthorizationStepUnknown():          "AzUnknown",
	order.OrderSagaOrderAuthorizationStepAuthorized():       "AzAuthorized",
	order.OrderSagaOrderAuthorizationStepDeclined():         "AzDeclined",
	order.OrderSagaOrderAuthorizationStepVoidRequested():    "AzVoidRequested",
	order.OrderSagaOrderAuthorizationStepVoided():           "AzVoided",
	order.OrderSagaOrderAuthorizationStepCaptureRequested(): "AzCaptureRequested",
	order.OrderSagaOrderAuthorizationStepCaptured():         "AzCaptured",
}

var failureName = map[order.OrderSagaOrderFailureReason]string{
	order.OrderSagaOrderFailureReasonNone():                  "NoFailure",
	order.OrderSagaOrderFailureReasonOutOfStock():            "OutOfStock",
	order.OrderSagaOrderFailureReasonAuthorizationDeclined(): "AuthorizationDeclined",
}

var paymentName = map[payment.OrderSagaPaymentPaymentStatus]string{
	payment.OrderSagaPaymentPaymentStatusAuthPending(): "AuthPending",
	payment.OrderSagaPaymentPaymentStatusAuthUnknown(): "AuthUnknown",
	payment.OrderSagaPaymentPaymentStatusAuthorized():  "PayAuthorized",
	payment.OrderSagaPaymentPaymentStatusDeclined():    "PayDeclined",
	payment.OrderSagaPaymentPaymentStatusVoided():      "PayVoided",
	payment.OrderSagaPaymentPaymentStatusCaptured():    "PayCaptured",
}

// reservationName names the status codes of inventory.InventoryGo.
var reservationName = map[int64]string{0: "Held", 1: "Rejected", 2: "Released"}

// record returns the first record of the order in the parallel slices of inv, as Reserve finds it.
func record(inv inventory.InventoryGo, id string) (status int64, quantity int64, ok bool) {
	for i, o := range inv.OrderIds {
		if o == id {
			return inv.Statuses[i], inv.Quantities[i], true
		}
	}
	return 0, 0, false
}

var outcomeName = map[Outcome]string{
	NoOutcome: "NoOutcome", OutHeld: "OutHeld", OutRejected: "OutRejected",
	OutAuthorized: "OutAuthorized", OutDeclined: "OutDeclined", OutUnknown: "OutUnknown",
}

func abstractWorld(s *Shell) any {
	orders := map[string]any{}
	payments := map[string]any{}
	gateway := map[string]any{}
	for _, id := range orderIDs {
		if o, ok := s.Order(id); ok {
			orders[id] = map[string]any{
				"status":            statusName[o.Status],
				"cancelRequested":   o.CancelRequested,
				"reservationStep":   reservationStepName[o.ReservationStep],
				"authorizationStep": authorizationStepName[o.AuthorizationStep],
				"failureReason":     failureName[o.FailureReason],
				"quantity":          o.Quantity.Value,
			}
		} else {
			orders[id] = map[string]any{
				"status": "Unplaced", "cancelRequested": false, "reservationStep": "RsNone",
				"authorizationStep": "AzNotRequested", "failureReason": "NoFailure", "quantity": int64(0),
			}
		}
		if p, ok := s.Payment(id); ok {
			payments[id] = map[string]any{"status": paymentName[p.Status], "captureCount": int64(p.CaptureCount)}
		} else {
			payments[id] = map[string]any{"status": "NoPayment", "captureCount": int64(0)}
		}
		if d, ok := s.Gateway.Decision(id); ok {
			gateway[id] = string(d)
		} else {
			gateway[id] = "Undecided"
		}
	}
	inventories := map[string]any{}
	for sku := range stock {
		inv, _ := s.Inventory(sku)
		reservations := map[string]any{}
		for _, id := range orderIDs {
			reservations[id] = map[string]any{"status": "NoRecord", "quantity": int64(0)}
			if st, q, ok := record(inv, id); ok {
				reservations[id] = map[string]any{"status": reservationName[st], "quantity": q}
			}
		}
		inventories[sku] = map[string]any{"onHand": inv.OnHand, "reservations": reservations}
	}
	network := []any{}
	for _, m := range s.Sent() {
		network = append(network, map[string]any{
			"kind": "M" + string(m.Kind), "order": m.Order, "outcome": outcomeName[m.Outcome], "quantity": m.Quantity,
		})
	}
	return map[string]any{
		"orders": orders, "inventory": inventories, "payments": payments,
		"gateway": gateway, "network": sortedByCanon(network),
	}
}

// --- The driver ---

func concreteMsg(v any) Msg {
	m := v.(map[string]any)
	out := Outcome("")
	for k, name := range outcomeName {
		if name == m["outcome"] {
			out = k
		}
	}
	return Msg{Kind: MsgKind(m["kind"].(string)[1:]), Order: m["order"].(string), Outcome: out, Quantity: m["quantity"].(int64)}
}

func outcomeOf(v any) Outcome {
	return concreteMsg(map[string]any{"kind": "M", "order": "", "outcome": v, "quantity": int64(0)}).Outcome
}

// perform runs one step of a trace on the shell and returns the shell to use from now on.
func perform(s *Shell, action string, p map[string]any) (*Shell, error) {
	id, _ := p["id"].(string)
	deliver := func(m Msg) error {
		if !s.HasSent(m) {
			return fmt.Errorf("%+v was not sent by the shell", m)
		}
		s.Deliver(m)
		return nil
	}
	switch action {
	case "init":
		return New(stock, skuOf), nil
	case "placeOrder", "placeOnly":
		s.PlaceOrder(id, p["q"].(int64))
	case "cancelOrder", "lateCancel":
		s.CancelOrder(id)
	case "invReserve":
		return s, deliver(Msg{Kind: Reserve, Order: id, Outcome: NoOutcome, Quantity: p["q"].(int64)})
	case "orderOnReservation":
		return s, deliver(Msg{Kind: ReserveResult, Order: id, Outcome: outcomeOf(p["resOut"])})
	case "payAuthorize":
		return s, deliver(command(Authorize, id))
	case "gatewayDecide":
		if !s.Gateway.Decide(id, Decision(p["d"].(string))) {
			return s, fmt.Errorf("the gateway did not decide %s", id)
		}
	case "payRespond":
		s.GatewayResponds(id)
	case "payTimeout":
		s.GatewayTimesOut(id)
	case "payQuery":
		s.QueryGateway(id)
	case "orderOnAuthorization":
		return s, deliver(Msg{Kind: AuthResult, Order: id, Outcome: outcomeOf(p["authOut"])})
	case "orderConfirm":
		return s, deliver(command(Confirm, id))
	case "payCapture":
		return s, deliver(command(Capture, id))
	case "orderOnCaptured":
		return s, deliver(command(Captured, id))
	case "payVoid":
		return s, deliver(command(Void, id))
	case "orderOnVoided":
		return s, deliver(command(Voided, id))
	case "invRelease":
		return s, deliver(command(Release, id))
	case "orderOnReleased":
		return s, deliver(command(Released, id))
	case "idle":
	case "redeliver":
		return s, deliver(concreteMsg(p["dup"]))
	case "rejectedCancel":
		s.CancelOrder(p["cancelled"].(string))
	case "retry":
		s.Retry(p["retried"].(string))
	case "queryBeforeDecision":
		s.QueryGateway(p["queried"].(string))
	case "lateTimeout":
		s.GatewayTimesOut(p["timedOut"].(string))
	case "lateAnswer":
		s.GatewayResponds(p["answered"].(string))
	default:
		return s, fmt.Errorf("unknown action %s", action)
	}
	return s, nil
}

func TestReplayTraceSet(t *testing.T) {
	var set traceSet
	readJSON(t, filepath.Join(mbtDir, "trace-set.json"), &set)
	var manifest map[string]rowManifest
	readJSON(t, filepath.Join(mbtDir, "trace-manifest.json"), &manifest)

	for _, row := range set.Rows {
		t.Run(row.Name, func(t *testing.T) {
			files := traceFiles(t, row)
			digest := sha256.New()
			states := 0
			for _, file := range files {
				trace, raw := readTrace(t, file, set.Main)
				digest.Write([]byte(canon(raw) + "\n"))
				states += len(trace)
				s := New(stock, skuOf)
				for i, st := range trace {
					var err error
					if s, err = perform(s, st.action, st.picks); err != nil {
						t.Fatalf("%s: state %d after %s: %v", file, i, st.action, err)
					}
					if got, want := canon(abstractWorld(s)), canon(st.world); got != want {
						t.Fatalf("%s: state %d after %s %v\nshell: %s\nmodel: %s", file, i, st.action, st.picks, got, want)
					}
				}
			}
			want := manifest[row.Name]
			if got := hex.EncodeToString(digest.Sum(nil)); got != want.Digest {
				t.Fatalf("traces differ from trace-manifest.json (%s); run scripts/gen-traces.ts", got)
			}
			if len(files) != want.Traces || states != want.States {
				t.Fatalf("%d traces, %d states; the manifest has %d, %d", len(files), states, want.Traces, want.States)
			}
			t.Logf("%s: %d traces, %d states replayed", row.Name, len(files), states)
		})
	}
}
