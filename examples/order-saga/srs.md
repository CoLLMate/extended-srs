<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

<!--@srs
manifest:
  format: "extended-srs/v1"
  schema_version: "1.0.0"
  project_name: "注文サーガ（Order Saga）"
  created: 1796601600
  updated: 1796601600
  verification_evidence_dir: ".verification/evidence"
@srs-->
# 注文サーガ（Order Saga）

商品の注文を題材にした拡張SRSの例。在庫の引き当て、クレジットの与信、注文の確定を、3 つの集約にまたがるサーガとして記述する。集約の不変条件と、集約をまたぐ安全性・結果整合の性質に ID を付け、形式検証の対象として参照できるようにする。用語の使い分けは「5. ドメインモデル」の末尾に置く。

<!--@srs: project-overview
objective: |
  商品の注文を、在庫の引き当て、クレジットの与信、注文の確定の順に進めるサーガとして定める。
  同時に届く注文が有限の在庫を取り合っても売り越さず、与信の結果が不明になっても、メッセージが重複しても、
  顧客が途中でキャンセルしても、課金と在庫が食い違ったまま終わらないことを目的とする。
  成功の基準は、集約の不変条件と、集約をまたぐ安全性・結果整合の性質が ID 付きで定まり、
  それぞれを検証の対象として参照できることである。
context: |
  注文、在庫、決済は別々の集約で、1 回の処理で 3 つを同時に更新できない。そのため、処理の途中では
  集約の間に食い違いが生じる。どの食い違いを一時的に許し、どの食い違いを一度も許さないかを要求として明示しないと、
  補償の漏れや二重課金を設計やテストで見つけにくい。
  この文書は特定の製品やサービスに依存しない例として書く。
scope:
  in_scope:
    - "有限の在庫を、複数の注文が同時に取り合う"
    - "在庫の引き当て、クレジットの与信、注文の確定の順に進む注文処理。売上は注文の確定と同時に確定する"
    - "与信に失敗した注文の、在庫の引き当ての戻し"
    - "与信の結果の 3 通り（成功・失敗・結果不明）。結果不明はタイムアウトで起き、決済の状態を問い合わせて、いずれ成功か失敗に定める"
    - "メッセージの重複と再試行"
    - "確定前の顧客によるキャンセルと、その時点の段階に応じた補償"
  out_scope:
    - "返金"
    - "確定後のキャンセル（確定後のキャンセル要求は拒否する）"
    - "分納"
    - "配送"
    - "複数の商品をまとめた注文。1 つの注文は 1 つの商品（SKU）と数量からなる"
    - "在庫の入荷・補充。在庫数は注文処理の間は変わらないものとする"
    - "決済代行サービスの内部の処理"
@srs-->
## 1. プロジェクト概要

### 1.1 目的

商品の注文を、在庫の引き当て、クレジットの与信、注文の確定の順に進めるサーガとして定める。同時に届く注文が有限の在庫を取り合っても売り越さず、与信の結果が不明になっても、メッセージが重複しても、顧客が途中でキャンセルしても、課金と在庫が食い違ったまま終わらないことを目的とする。成功の基準は、集約の不変条件と、集約をまたぐ安全性・結果整合の性質が ID 付きで定まり、それぞれを検証の対象として参照できることである。

### 1.2 背景

注文、在庫、決済は別々の集約で、1 回の処理で 3 つを同時に更新できない。そのため、処理の途中では集約の間に食い違いが生じる。どの食い違いを一時的に許し、どの食い違いを一度も許さないかを要求として明示しないと、補償の漏れや二重課金を設計やテストで見つけにくい。この文書は特定の製品やサービスに依存しない例として書く。

### 1.3 スコープ

含めるもの:

- 有限の在庫を、複数の注文が同時に取り合う
- 在庫の引き当て、クレジットの与信、注文の確定の順に進む注文処理。売上は注文の確定と同時に確定する
- 与信に失敗した注文の、在庫の引き当ての戻し
- 与信の結果の 3 通り（成功・失敗・結果不明）。結果不明はタイムアウトで起き、決済の状態を問い合わせて、いずれ成功か失敗に定める
- メッセージの重複と再試行
- 確定前の顧客によるキャンセルと、その時点の段階に応じた補償

含めないもの:

- 返金
- 確定後のキャンセル（確定後のキャンセル要求は拒否する）
- 分納
- 配送
- 複数の商品をまとめた注文。1 つの注文は 1 つの商品（SKU）と数量からなる
- 在庫の入荷・補充。在庫数は注文処理の間は変わらないものとする
- 決済代行サービスの内部の処理

<!--@srs: use-cases: list[0]
uc_id: "UC-001"
name: "商品を注文する"
priority: "must"
actors: ["顧客", "決済代行サービス"]
description: |
  顧客が 1 つの商品と数量を指定して注文する。システムは注文を受け付け、在庫の引き当て、クレジットの与信、
  注文の確定の順に進める。注文の確定と同時に売上を確定する。在庫が足りなければ不成立にし、
  与信に失敗したら引き当てを戻して不成立にする。与信の結果が不明なら決済の状態を問い合わせて定める。
  各段階で、キャンセル要求（UC-002）が記録されていれば補償に切り替える。
  関連する集約は注文（Order）、在庫（Inventory）、決済（Payment）。
processing_details:
  preconditions:
    system_state:
      - "注文する商品（SKU）の在庫の集約がある"
    actor_state:
      - "顧客が識別されている"
    data_state:
      - "注文 ID は顧客の操作ごとに一意に払い出され、同じ注文の再送では同じ注文 ID を使う"
  postconditions:
    - "注文は CONFIRMED・CANCELLED・FAILED のいずれかで終わる（EVC-001）"
    - "CONFIRMED の注文は、在庫を引き当てたままで、決済は売上確定済み（SAF-002、EVC-003）"
    - "CANCELLED・FAILED の注文は、在庫の引き当ても有効な与信も残していない（SAF-004）"
  steps:
    - id: "submit-order"
      actor: "顧客"
      action_type: "input"
      description: "注文 ID、商品（SKU）、数量を指定して注文する"
      next:
        - step: "validate-order"
          condition: { type: "always" }
    - id: "validate-order"
      actor: "システム"
      action_type: "validate"
      description: "注文の内容を検証する。同じ注文 ID の注文がすでにあれば、新しく作らずに既存の注文の状態を返す"
      validations:
        - validation_id: "quantity-positive"
          target: "数量"
          rule: "quantity >= 1"
          error_message: "数量は 1 以上を指定してください"
        - validation_id: "sku-exists"
          target: "商品（SKU）"
          rule: "指定した SKU の在庫の集約がある"
          error_message: "指定した商品は注文できません"
      next:
        - step: "create-order"
          condition: { type: "success", description: "新しい注文 ID で、内容が正しい" }
        - step: "END"
          condition: { type: "data_condition", value: "同じ注文 ID の注文がある", description: "重複した注文。既存の注文の状態を返して終わる" }
        - step: "END"
          condition: { type: "error", description: "検証エラー。注文を作らない" }
    - id: "create-order"
      actor: "システム"
      action_type: "process"
      description: "注文を RESERVING で作り、同じ操作で在庫の引き当てを依頼する（OrderPlaced）"
      data_operations:
        - operation: "create"
          target: "注文（Order）"
      next:
        - step: "reserve-stock"
          condition: { type: "always" }
    - id: "reserve-stock"
      actor: "システム"
      action_type: "process"
      description: |
        在庫の集約が引き当てを処理する。同じ注文 ID の引当記録があれば、その結果を返す。
        なければ、引き当て可能数が数量以上なら HELD、足りなければ REJECTED として記録する。
      data_operations:
        - operation: "check"
          target: "在庫（Inventory）の引き当て可能数"
        - operation: "update"
          target: "在庫（Inventory）の引当記録"
      next:
        - step: "apply-reservation-result"
          condition: { type: "success", description: "引き当ての結果（StockReserved または StockReservationRejected）が届いた" }
    - id: "apply-reservation-result"
      actor: "システム"
      action_type: "decision"
      description: |
        注文の集約の 1 回の操作で、引き当ての結果を記録し、キャンセル要求を確認し、次の段階に移る（recordReservationResult）。
        HELD でキャンセル要求がなければ AUTHORIZING（authorizationStep = REQUESTED）、HELD でキャンセル要求があれば
        COMPENSATING（reservationStep = RELEASE_REQUESTED）、REJECTED ならキャンセル要求の有無で CANCELLED か
        FAILED（failureReason = OUT_OF_STOCK）にする。
      data_operations:
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "request-authorization"
          condition: { type: "business_rule", value: "order.status = AUTHORIZING" }
        - step: "release-reservation"
          condition: { type: "business_rule", value: "order.status = COMPENSATING", description: "与信の前のキャンセル。与信を依頼せずに引き当てを戻す" }
        - step: "notify-result"
          condition: { type: "business_rule", value: "order.status in {CANCELLED, FAILED}", description: "在庫不足。注文はこの操作で終わっている" }
    - id: "request-authorization"
      actor: "決済代行サービス"
      action_type: "external_call"
      description: |
        注文 ID を冪等キーとして与信を依頼する（AuthorizationRequested）。決済の集約は 1 つの注文に 1 つだけ作る。
        応答がタイムアウトしたら、決済を AUTH_UNKNOWN にする（AuthorizationTimedOut）。
      data_operations:
        - operation: "create"
          target: "決済（Payment）"
      next:
        - step: "apply-authorization-result"
          condition: { type: "success", description: "与信成功（PaymentAuthorized）" }
        - step: "apply-authorization-result"
          condition: { type: "business_rule", value: "authorization = DECLINED", description: "与信失敗（AuthorizationDeclined）" }
        - step: "apply-authorization-result"
          condition: { type: "timeout", description: "結果不明（AuthorizationTimedOut）" }
    - id: "apply-authorization-result"
      actor: "システム"
      action_type: "decision"
      description: |
        注文の集約の 1 回の操作で、与信の結果を記録し、キャンセル要求を確認し、次の段階に移る（recordAuthorizationResult）。
        結果不明なら AUTHORIZING のまま authorizationStep = UNKNOWN。成功でキャンセル要求がなければ AUTHORIZED。
        成功でキャンセル要求があれば COMPENSATING（authorizationStep = VOID_REQUESTED）。
        失敗なら COMPENSATING（authorizationStep = DECLINED、reservationStep = RELEASE_REQUESTED）にし、
        キャンセル要求がなければ同じ操作で failureReason = AUTHORIZATION_DECLINED を記録する。
      data_operations:
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "query-payment-status"
          condition: { type: "business_rule", value: "order.authorizationStep = UNKNOWN" }
        - step: "confirm-order"
          condition: { type: "business_rule", value: "order.status = AUTHORIZED" }
        - step: "void-authorization"
          condition: { type: "business_rule", value: "order.authorizationStep = VOID_REQUESTED", description: "与信の結果待ちの間にキャンセル要求があった" }
        - step: "release-reservation"
          condition: { type: "business_rule", value: "order.authorizationStep = DECLINED", description: "与信失敗" }
    - id: "query-payment-status"
      actor: "決済代行サービス"
      action_type: "external_call"
      description: "注文 ID で決済の状態を問い合わせる。定まった結果なら決済に記録する。定まらなければ、間隔を空けて問い合わせを繰り返す"
      next:
        - step: "apply-authorization-result"
          condition: { type: "external_event", value: "AUTHORIZED または DECLINED", description: "結果が定まった" }
        - step: "query-payment-status"
          condition: { type: "timeout", description: "まだ定まらない。再度問い合わせる" }
    - id: "confirm-order"
      actor: "システム"
      action_type: "process"
      description: |
        注文を確定する（ピボット、confirm）。status = AUTHORIZED の確認と CONFIRMED への移行を、注文の集約の 1 回の操作で行い、
        同じ操作で authorizationStep = CAPTURE_REQUESTED にする（OrderConfirmed）。以後のキャンセル要求は拒否する。
        確定の前にキャンセル要求が届いていれば、注文はすでに COMPENSATING に移っているため、確定しない。
      data_operations:
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "capture-payment"
          condition: { type: "business_rule", value: "order.status = CONFIRMED" }
        - step: "void-authorization"
          condition: { type: "business_rule", value: "order.status = COMPENSATING", description: "与信の後、確定の前にキャンセル要求があった（UC-002）。確定しない" }
    - id: "capture-payment"
      actor: "決済代行サービス"
      action_type: "external_call"
      description: |
        注文 ID を冪等キーとして売上を確定する（PaymentCaptured）。失敗・タイムアウトなら成功するまで再試行する。
        成功したら注文の集約に記録する（authorizationStep = CAPTURED）。
      data_operations:
        - operation: "update"
          target: "決済（Payment）"
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "END"
          condition: { type: "success" }
        - step: "capture-payment"
          condition: { type: "timeout", description: "再試行する（ASM-004）" }
    - id: "void-authorization"
      actor: "決済代行サービス"
      action_type: "external_call"
      description: |
        注文 ID を冪等キーとして与信を取り消す（AuthorizationVoided）。失敗・タイムアウトなら成功するまで再試行する。
        成功したら、注文の集約の 1 回の操作で authorizationStep = VOIDED、reservationStep = RELEASE_REQUESTED にする（recordVoided）。
      data_operations:
        - operation: "update"
          target: "決済（Payment）"
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "release-reservation"
          condition: { type: "success", description: "与信の取消が済んでから引き当てを戻す" }
        - step: "void-authorization"
          condition: { type: "timeout", description: "再試行する（ASM-004）" }
    - id: "release-reservation"
      actor: "システム"
      action_type: "process"
      description: |
        注文の集約は COMPENSATING、reservationStep = RELEASE_REQUESTED になっている。在庫の集約に引き当ての戻しを依頼する（StockReleased）。
        引当記録が HELD なら RELEASED にし、すでに RELEASED なら何もしない。応答が届くまで送り直す。
      data_operations:
        - operation: "update"
          target: "在庫（Inventory）の引当記録"
      next:
        - step: "finish-order-compensated"
          condition: { type: "success" }
    - id: "finish-order-compensated"
      actor: "システム"
      action_type: "process"
      description: |
        注文の集約の 1 回の操作で、引き当ての戻しを記録し（reservationStep = RELEASED）、注文を終える（recordReleased）。
        キャンセル要求があれば CANCELLED（OrderCancelled）、なければ FAILED（OrderFailed）にする。
      data_operations:
        - operation: "update"
          target: "注文（Order）の status"
      next:
        - step: "notify-result"
          condition: { type: "always" }
    - id: "notify-result"
      actor: "システム"
      action_type: "notify"
      description: "顧客に注文の結果（取消済み・不成立）を知らせる"
      next:
        - step: "END"
          condition: { type: "always" }
  flows:
    main_flow:
      - "submit-order"
      - "validate-order"
      - "create-order"
      - "reserve-stock"
      - "apply-reservation-result"
      - "request-authorization"
      - "apply-authorization-result"
      - "confirm-order"
      - "capture-payment"
    alternative_flows:
      - name: "与信の結果不明を問い合わせで解決する"
        trigger_step: "apply-authorization-result"
        steps:
          - "query-payment-status"
          - "apply-authorization-result"
          - "confirm-order"
          - "capture-payment"
        description: "与信の依頼がタイムアウトした。決済の状態を問い合わせ、成功に定まった"
      - name: "与信の前のキャンセル"
        trigger_step: "apply-reservation-result"
        steps:
          - "release-reservation"
          - "finish-order-compensated"
          - "notify-result"
        description: "引き当ての結果が届いた時点でキャンセル要求が記録されていた"
      - name: "与信の結果待ちのキャンセル（与信成功）"
        trigger_step: "apply-authorization-result"
        steps:
          - "void-authorization"
          - "release-reservation"
          - "finish-order-compensated"
          - "notify-result"
        description: "与信の結果待ちの間にキャンセル要求が記録され、与信は成功した"
      - name: "与信の後、確定の前のキャンセル"
        trigger_step: "confirm-order"
        steps:
          - "void-authorization"
          - "release-reservation"
          - "finish-order-compensated"
          - "notify-result"
        description: "確定の操作より先にキャンセル要求が記録され、注文は COMPENSATING に移っていた"
    exception_flows:
      - name: "在庫不足"
        trigger_step: "apply-reservation-result"
        steps:
          - "notify-result"
        description: "引き当て可能数が数量に足りない。注文は CANCELLED か FAILED で終わる"
      - name: "与信失敗"
        trigger_step: "apply-authorization-result"
        steps:
          - "release-reservation"
          - "finish-order-compensated"
          - "notify-result"
        description: "与信が失敗した。引き当てを戻して不成立にする"
acceptance_criteria:
  - id: "AC-UC001-01"
    scenario: "正常な注文"
    flow_path: ["submit-order", "validate-order", "create-order", "reserve-stock", "apply-reservation-result", "request-authorization", "apply-authorization-result", "confirm-order", "capture-payment"]
    given:
      - "SKU-A の在庫数が 3、引き当て済みの数量が 0"
    when:
      - "顧客が注文 O1 で SKU-A を 2 個注文する"
      - "決済代行サービスが与信に成功する"
    then:
      - "O1 は CONFIRMED になる"
      - "SKU-A の引当記録 O1 は HELD、数量 2"
      - "O1 の決済は CAPTURED、captureCount は 1"
  - id: "AC-UC001-02"
    scenario: "同時の注文が最後の在庫を取り合う"
    given:
      - "SKU-A の在庫数が 1、引き当て済みの数量が 0"
    when:
      - "注文 O1 と O2 が、それぞれ SKU-A を 1 個ずつ同時に注文する"
    then:
      - "O1 と O2 のうち一方だけが引き当てに成功する"
      - "もう一方は FAILED（failureReason = OUT_OF_STOCK）になり、決済は作られない"
      - "SKU-A の HELD の数量の合計は 1 を超えない（INV-INV-001）"
  - id: "AC-UC001-03"
    scenario: "与信失敗"
    flow_path: ["submit-order", "validate-order", "create-order", "reserve-stock", "apply-reservation-result", "request-authorization", "apply-authorization-result", "release-reservation", "finish-order-compensated", "notify-result"]
    given:
      - "SKU-A の在庫数が 3、引き当て済みの数量が 0"
    when:
      - "顧客が注文 O1 で SKU-A を 2 個注文する"
      - "決済代行サービスが与信を断る"
    then:
      - "O1 は FAILED（failureReason = AUTHORIZATION_DECLINED）になる"
      - "SKU-A の引当記録 O1 は RELEASED、引き当て済みの数量は 0 に戻る"
      - "O1 の決済は DECLINED、captureCount は 0"
  - id: "AC-UC001-04"
    scenario: "与信の結果不明を問い合わせで解決する"
    flow_path: ["submit-order", "validate-order", "create-order", "reserve-stock", "apply-reservation-result", "request-authorization", "apply-authorization-result", "query-payment-status", "apply-authorization-result", "confirm-order", "capture-payment"]
    given:
      - "SKU-A の在庫数が 3"
      - "決済代行サービスは O1 の与信に成功しているが、応答がタイムアウトする"
    when:
      - "顧客が注文 O1 で SKU-A を 1 個注文する"
    then:
      - "O1 の決済は AUTH_UNKNOWN になり、システムは決済の状態を問い合わせる"
      - "問い合わせで AUTHORIZED に定まり、O1 は CONFIRMED になる"
      - "結果不明の間、SKU-A の引当記録 O1 は HELD のまま戻されない（SAF-003）"
  - id: "AC-UC001-05"
    scenario: "重複した注文と重複した与信の結果"
    given:
      - "注文 O1 が CONFIRMED で、決済は CAPTURED"
    when:
      - "注文 O1 の注文コマンドが再送される"
      - "O1 の与信成功の通知が重複して届く"
    then:
      - "新しい注文・引当記録・決済は作られない"
      - "O1 の決済の captureCount は 1 のまま（SAF-001）"
business_rules:
  - "BR-001: 1 つの注文は 1 つの商品（SKU）と 1 以上の数量からなる"
  - "BR-002: 注文 ID を冪等キーとする。同じ注文 ID の注文・引き当て・与信・売上の確定・与信の取消・引き当ての戻しを再び受けても、状態は 1 回分しか変わらない"
  - "BR-003: 在庫の引き当て、クレジットの与信、注文の確定の順に進める。引き当てが HELD になる前に与信を依頼しない"
  - "BR-004: 1 つの SKU の在庫の集約は、引き当てと戻しを 1 件ずつ順に処理する。同時に届いた注文は、その順序で引き当て可能数を取り合う"
  - "BR-005: 与信の結果不明は失敗とみなさない。決済の状態を問い合わせ、成功か失敗に定まるまで、引き当てを戻さず、注文も確定しない"
  - "BR-006: 注文の集約は、結果の記録・キャンセル要求の確認・状態の変更を、各段階で 1 回の操作で行う。とくに注文の確定（ピボット）では、status = AUTHORIZED の確認と CONFIRMED への移行を分けない"
  - "BR-007: 売上の確定は、CONFIRMED の注文に対してだけ、1 回だけ行う。失敗・タイムアウトなら成功するまで再試行する"
  - "BR-008: 補償は、与信の取消、引き当ての戻しの順に行う。与信が有効な間（与信の結果待ち・結果不明を含む）は引き当てを戻さない"
  - "BR-009: 注文の集約は、今の段階に合わない結果（重複して届いた結果や、遅れて届いた結果）を無視する"
  - "この注文処理が守る集約をまたぐ性質: SAF-001、SAF-002、SAF-003、SAF-004、EVC-001、EVC-003、EVC-004"
@srs-->
## 2. ユースケース

### UC-001 商品を注文する

顧客の注文を、在庫の引き当て、クレジットの与信、注文の確定の順に進める。主な分岐は次のとおり。

- 在庫不足なら、与信を依頼せずに不成立（`FAILED`）にする。
- 与信失敗なら、引き当てを戻して不成立にする。
- 与信の結果不明（タイムアウト）なら、決済の状態を問い合わせ、成功か失敗に定めてから進む。結果不明の間は引き当てを戻さない。
- 各段階で、UC-002 が記録したキャンセル要求を確認し、記録されていれば補償に切り替える。
- 注文の確定（ピボット）の後に売上を確定する。売上の確定は成功するまで再試行する。

#### 処理の流れ（注文の状態）

![注文の状態遷移図。RESERVING から AUTHORIZING・AUTHORIZED を経て CONFIRMED に進み、キャンセルや失敗では COMPENSATING を経て CANCELLED・FAILED になる](docs/figures/fig-state.svg)

各矢印は、注文の集約への 1 回の操作である。結果の記録、キャンセル要求の確認、状態の変更を同じ操作で行い、その間に別のコマンド（キャンセル要求など）が割り込まないようにする（BR-006）。

与信の結果不明（タイムアウト）は `AUTHORIZING` の中で扱う。決済の状態を問い合わせ、成功か失敗に定まってから先へ進む。

#### ピボット

売上の確定が戻れなくなる点を **ピボット** と呼ぶ。この文書では、注文が `CONFIRMED` に移ることをピボットとする。

- 注文の確定は、注文の集約の中で 1 回の操作として行う。`AUTHORIZED` であることの確認と `CONFIRMED` への移行は分けない。`AUTHORIZED` の注文にキャンセル要求はない（キャンセル要求を受けた時点で `COMPENSATING` に移る）。
- 売上の確定（決済の集約の `CAPTURED`）は、注文の確定の後に行う。売上の確定は再試行すればいずれ成功する処理として扱い（ASM-004）、失敗による補償は設けない。
- 「売上は注文の確定と同時に確定する」は、業務上の確定時点が注文の確定であることを表す。決済の集約での売上の確定は、その後に必ず追いつく（EVC-003）。

<!--@srs: use-cases: list[1]
uc_id: "UC-002"
name: "注文をキャンセルする"
priority: "must"
actors: ["顧客", "決済代行サービス"]
description: |
  顧客が確定前の注文のキャンセルを求める。システムはキャンセルのコマンドを保留せず、
  キャンセル要求を注文の集約に記録して、すぐに受付か拒否かを応答する。補償は、記録した要求をもとに
  UC-001 の処理が、その時点の段階に応じて行う。確定後のキャンセル要求は拒否する。
processing_details:
  preconditions:
    actor_state:
      - "顧客がキャンセルする注文の注文 ID を知っている"
  postconditions:
    - "受け付けたキャンセル要求は、注文の集約の cancelRequested に記録されている"
    - "受け付けた注文は、いずれ CANCELLED になり、与信の取消と引き当ての戻しが済む（EVC-002）"
    - "確定後のキャンセル要求は拒否され、注文の状態は変わらない"
  steps:
    - id: "submit-cancel"
      actor: "顧客"
      action_type: "input"
      description: "注文 ID を指定してキャンセルを求める"
      next:
        - step: "evaluate-cancel"
          condition: { type: "always" }
    - id: "evaluate-cancel"
      actor: "システム"
      action_type: "decision"
      description: "注文の集約の状態から、キャンセル要求の扱いを決める"
      data_operations:
        - operation: "read"
          target: "注文（Order）"
      validations:
        - validation_id: "order-exists"
          target: "注文 ID"
          rule: "指定した注文 ID の注文がある"
          error_message: "指定した注文は見つかりません"
      next:
        - step: "record-cancel-intent"
          condition: { type: "business_rule", value: "order.status in {RESERVING, AUTHORIZING, AUTHORIZED} and order.cancelRequested = false and order.failureReason = NONE" }
        - step: "acknowledge-cancel"
          condition: { type: "business_rule", value: "order.cancelRequested = true", description: "すでにキャンセル要求を記録済み（補償待ち・補償中・CANCELLED）。重複した要求" }
        - step: "reject-cancel"
          condition: { type: "business_rule", value: "order.status = CONFIRMED", description: "確定の後" }
        - step: "reject-cancel"
          condition: { type: "business_rule", value: "order.failureReason != NONE", description: "与信失敗による補償中、または FAILED" }
        - step: "END"
          condition: { type: "error", description: "注文がない" }
    - id: "record-cancel-intent"
      actor: "システム"
      action_type: "process"
      description: |
        注文の集約の 1 回の操作で、状態を確認して cancelRequested = true を記録する（requestCancel、CancellationRequested）。
        RESERVING・AUTHORIZING では記録だけを行い、補償は引き当て・与信の結果が届いたときに UC-001 の処理が行う。
        AUTHORIZED では同じ操作で COMPENSATING（authorizationStep = VOID_REQUESTED）に移り、注文サーガが与信の取消を依頼する
        （UC-001 の void-authorization 以降）。この操作と CONFIRMED への移行（UC-001 の confirm-order）は同じ注文の集約への操作として
        順に処理されるため、両方が成功することはない。
      data_operations:
        - operation: "update"
          target: "注文（Order）"
      next:
        - step: "acknowledge-cancel"
          condition: { type: "success" }
        - step: "reject-cancel"
          condition: { type: "business_rule", value: "order.status = CONFIRMED", description: "記録より先に確定の操作が成功していた" }
    - id: "acknowledge-cancel"
      actor: "システム"
      action_type: "notify"
      description: "キャンセルを受け付けたことを顧客に知らせる。取消の完了は UC-001 の notify-result で知らせる"
      next:
        - step: "END"
          condition: { type: "always" }
    - id: "reject-cancel"
      actor: "システム"
      action_type: "notify"
      description: "キャンセルできないことと、その理由（確定済み・不成立）を顧客に知らせる（CancellationRejected）"
      next:
        - step: "END"
          condition: { type: "always" }
  flows:
    main_flow:
      - "submit-cancel"
      - "evaluate-cancel"
      - "record-cancel-intent"
      - "acknowledge-cancel"
    alternative_flows:
      - name: "重複したキャンセル要求"
        trigger_step: "evaluate-cancel"
        steps:
          - "acknowledge-cancel"
        description: "すでにキャンセル要求が記録されている。状態を変えずに受付済みと応答する"
    exception_flows:
      - name: "確定後のキャンセル"
        trigger_step: "evaluate-cancel"
        steps:
          - "reject-cancel"
        description: "注文はピボットを越えている。拒否する"
      - name: "確定の操作との競合"
        trigger_step: "record-cancel-intent"
        steps:
          - "reject-cancel"
        description: "キャンセル要求の記録より先に注文が確定していた。拒否する"
acceptance_criteria:
  - id: "AC-UC002-01"
    scenario: "与信の前のキャンセル"
    given:
      - "注文 O1 が RESERVING で、引き当ての結果はまだ届いていない"
    when:
      - "顧客が O1 のキャンセルを求める"
      - "その後、引き当ての結果（HELD）が届く"
    then:
      - "キャンセルは受け付けられ、O1 の cancelRequested は true になる"
      - "与信は依頼されない"
      - "SKU の引当記録 O1 は RELEASED になり、O1 は CANCELLED になる"
  - id: "AC-UC002-02"
    scenario: "与信の結果待ちのキャンセル（与信成功）"
    given:
      - "注文 O1 が AUTHORIZING で、与信の結果はまだ届いていない"
    when:
      - "顧客が O1 のキャンセルを求める"
      - "その後、与信成功の結果が届く"
    then:
      - "O1 の決済は VOIDED になり、その後に引当記録 O1 が RELEASED になる"
      - "O1 は CANCELLED になり、決済の captureCount は 0"
  - id: "AC-UC002-03"
    scenario: "与信の結果待ちのキャンセル（与信失敗）"
    given:
      - "注文 O1 が AUTHORIZING で、与信の結果はまだ届いていない"
    when:
      - "顧客が O1 のキャンセルを求める"
      - "その後、与信失敗の結果が届く"
    then:
      - "引当記録 O1 が RELEASED になる"
      - "O1 は CANCELLED になる（FAILED ではない）"
  - id: "AC-UC002-04"
    scenario: "与信の結果不明の間のキャンセル"
    given:
      - "注文 O1 の決済が AUTH_UNKNOWN で、問い合わせ中"
    when:
      - "顧客が O1 のキャンセルを求める"
    then:
      - "キャンセルは受け付けられる"
      - "問い合わせで結果が定まるまで、引当記録 O1 は HELD のまま"
      - "結果が定まった後、成功なら与信の取消と引き当ての戻し、失敗なら引き当ての戻しを行い、O1 は CANCELLED になる"
  - id: "AC-UC002-05"
    scenario: "与信の後、確定の前のキャンセル"
    given:
      - "注文 O1 が AUTHORIZED で、確定の操作はまだ行われていない"
    when:
      - "顧客が O1 のキャンセルを求める"
    then:
      - "O1 は記録と同じ操作で COMPENSATING に移り、その後の確定の操作は成功しない"
      - "O1 の決済は VOIDED、その後に引当記録 O1 は RELEASED になり、O1 は CANCELLED になる"
  - id: "AC-UC002-06"
    scenario: "確定後のキャンセル"
    given:
      - "注文 O1 が CONFIRMED"
    when:
      - "顧客が O1 のキャンセルを求める"
    then:
      - "キャンセルは拒否される"
      - "O1 は CONFIRMED のままで、cancelRequested は false のまま"
  - id: "AC-UC002-07"
    scenario: "重複したキャンセル要求"
    given:
      - "注文 O1 の cancelRequested が true で、補償中"
    when:
      - "O1 のキャンセル要求が再送される"
    then:
      - "受付済みと応答し、注文の状態は変わらない"
      - "与信の取消と引き当ての戻しは、それぞれ 1 回分しか効かない"
business_rules:
  - "BR-101: キャンセルのコマンドは保留しない。キャンセル要求を注文の集約に記録し、すぐに受付か拒否かを応答する"
  - "BR-102: 与信の前（RESERVING）に受け付けた要求は、引き当ての結果が届いた時点で処理を中断し、引き当てていれば戻す。与信は依頼しない"
  - "BR-103: 与信の結果待ち（AUTHORIZING）に受け付けた要求は、結果が届いてから補償する。成功なら与信を取り消して引き当てを戻し、失敗なら引き当てを戻す。結果不明なら、問い合わせで定まってから同じように補償する"
  - "BR-104: 与信の後、確定の前（AUTHORIZED）に受け付けた要求は、記録と同じ操作で注文を COMPENSATING にし、与信の取消、引き当ての戻しの順に補償し、取消済み（CANCELLED）にする"
  - "BR-105: 確定の後（CONFIRMED）のキャンセル要求は拒否する。キャンセル要求の記録と注文の確定は、同じ注文の集約への操作として順に処理し、両方が成功することはない"
  - "BR-106: キャンセル要求を受け付けた注文は、与信の結果にかかわらず CANCELLED で終わる。FAILED にはしない"
  - "BR-107: 与信失敗による補償中、または FAILED の注文へのキャンセル要求は記録せず、不成立である旨を応答する"
  - "BR-108: 重複したキャンセル要求は、受付済みとして応答し、状態を変えない"
  - "このキャンセル処理が守る集約をまたぐ性質: SAF-001、SAF-003、SAF-004、EVC-002"
@srs-->
### UC-002 注文をキャンセルする

キャンセル要求を注文の集約に記録し、すぐに応答する。補償は UC-001 の処理が段階に応じて行う。扱いは次の表のとおり。

#### キャンセルの扱い

キャンセルのコマンドは保留しない。キャンセルの要求を注文の集約（サーガの状態）に記録し、その時点の段階に応じて補償する。ピボットより前なら補償し、後なら拒否する。

| キャンセルが届いた時点 | 注文の状態 | 扱い |
|---|---|---|
| 与信の前 | `RESERVING` | 要求を記録する。引き当ての結果が届いたら中断し、引き当てていれば戻す。与信は依頼しない |
| 与信の結果待ち | `AUTHORIZING` | 要求を記録し、結果が届いてから補償する。成功なら与信を取り消して引き当てを戻し、失敗なら引き当てを戻す。結果不明なら、問い合わせで定まってから同じように補償する |
| 与信の後、確定の前 | `AUTHORIZED` | 要求を記録し、同じ操作で補償中（`COMPENSATING`）に移る。与信の取消、引き当ての戻しの順に補償し、取消済み（`CANCELLED`）にする |
| 確定の後 | `CONFIRMED` | 拒否する |

キャンセル要求が届いた時点で、注文がすでに終わっている場合や補償中の場合は、次のように応答する。

| 注文の状態 | 扱い |
|---|---|
| `COMPENSATING`（キャンセルによる補償中） | 受付済みとして応答する。要求は 1 回分として扱う |
| `COMPENSATING`（与信失敗による補償中） | 記録せず、注文は不成立で終わる旨を応答する |
| `CANCELLED` | 受付済みとして応答する（重複したキャンセル要求） |
| `FAILED` | 記録せず、注文は不成立で終わっている旨を応答する |

<!--@srs: constraints
technical:
  - id: "C-001"
    description: "注文・在庫・決済は別々の集約で、1 回の操作で更新できるのは 1 つの集約だけとする。集約の間はメッセージでつなぐ"
  - id: "C-002"
    description: "集約の間のメッセージは、重複・遅延・順序の入れ替わりが起こりうる。受け手は注文 ID を冪等キーとして、重複を 1 回分として扱う"
  - id: "ASM-001"
    description: "送り手は、応答が届くまでメッセージを送り直し続ける。送り直し続けたメッセージは、いずれ受け手に届く（メッセージ配送の公平性）"
  - id: "ASM-002"
    description: "決済代行サービスへの状態の問い合わせを繰り返せば、いずれ成功か失敗のどちらかに定まった結果が返る"
  - id: "ASM-003"
    description: "決済代行サービスは、同じ注文 ID（冪等キー）の与信の依頼に対して、何度依頼されても同じ 1 件の与信として扱い、問い合わせにも同じ結果を返す。タイムアウトは与信の失敗を意味しない"
  - id: "ASM-004"
    description: "有効な与信に対する売上の確定と与信の取消は、再試行を続ければいずれ成功する。決済代行サービスは、同じ冪等キーの売上の確定・取消を 1 回分として扱う"
  - id: "ASM-005"
    description: "各集約は、1 つのインスタンスへの操作を 1 件ずつ順に処理する（集約単位の直列化）。在庫の集約は SKU ごとに 1 つ"
business:
  - id: "C-101"
    description: "売上は注文の確定と同時に確定する。注文の確定をピボットとし、確定後のキャンセル・返金はこの範囲で扱わない"
  - id: "C-102"
    description: "特定の製品やサービスに依存しない例として記述する"
external_dependencies:
  - service_id: "payment-gateway"
    name: "決済代行サービス"
    purpose: "クレジットの与信、与信の取消、売上の確定、決済の状態の問い合わせ"
    test_mode: "応答の成功・失敗・タイムアウトと、問い合わせの結果を差し替えられるテスト用の実装を使う"
    referenced_by: ["UC-001", "UC-002"]
@srs-->
## 3. 制約条件と前提

`C-*` は設計上の制約、`ASM-*` は外部の環境に置く前提である。結果整合の性質（`EVC-*`）は、これらの前提のもとで成り立つことを求める。前提が崩れると、結果整合の性質は保証できない。安全性の性質（`SAF-*`）は、前提が崩れても破られてはいけない。

| ID | 種類 | 内容 |
|---|---|---|
| C-001 | 技術的制約 | 注文・在庫・決済は別々の集約で、1 回の操作で更新できるのは 1 つの集約だけ。集約の間はメッセージでつなぐ |
| C-002 | 技術的制約 | 集約の間のメッセージは、重複・遅延・順序の入れ替わりが起こりうる。受け手は注文 ID を冪等キーとして、重複を 1 回分として扱う |
| ASM-001 | 前提 | 送り手は応答が届くまでメッセージを送り直し続け、送り直し続けたメッセージはいずれ届く（メッセージ配送の公平性） |
| ASM-002 | 前提 | 決済代行サービスへの状態の問い合わせを繰り返せば、いずれ成功か失敗に定まった結果が返る |
| ASM-003 | 前提 | 決済代行サービスは、同じ注文 ID の与信の依頼を同じ 1 件の与信として扱い、問い合わせにも同じ結果を返す。タイムアウトは与信の失敗を意味しない |
| ASM-004 | 前提 | 有効な与信に対する売上の確定と与信の取消は、再試行を続ければいずれ成功する。同じ冪等キーの売上の確定・取消は 1 回分として扱われる |
| ASM-005 | 前提 | 各集約は、1 つのインスタンスへの操作を 1 件ずつ順に処理する。在庫の集約は SKU ごとに 1 つ |
| C-101 | ビジネス制約 | 売上は注文の確定と同時に確定する。注文の確定をピボットとし、確定後のキャンセル・返金はこの範囲で扱わない |
| C-102 | ビジネス制約 | 特定の製品やサービスに依存しない例として記述する |

外部依存は決済代行サービス（`payment-gateway`）の 1 つで、与信、与信の取消、売上の確定、決済の状態の問い合わせに使う。テストでは、応答の成功・失敗・タイムアウトと問い合わせの結果を差し替えられる実装を使う。UC-001 と UC-002 が参照する。

<!--@srs: non-functional-requirements
list:
  - req_id: "SAF-001"
    name: "課金は確定した注文にだけ、高々 1 回"
    category: "reliability"
    priority: "must"
    tags: ["安全性", "集約横断", "注文", "決済"]
    description: |
      性質の種類: 安全性（途中のどの状態でも成り立つ）
      範囲: 注文（Order）、決済（Payment）
      規則:
        ∀ p ∈ payments: p.captureCount ≥ 1 ⇒ order(p.orderId).status = CONFIRMED
        ∀ o ∈ orders: Σ{ p.captureCount | p ∈ payments, p.orderId = o.orderId } ≤ 1
      説明: 売上の確定は、ピボットを越えた注文に対してだけ行い、注文ごとに 1 回を超えない。
      重複した与信の依頼・売上の確定の依頼・与信の結果が届いても、2 回目の課金は起きない。
      関連: UC-001、UC-002、BR-002、BR-007、INV-PAY-002
    metrics:
      - name: "到達可能な状態のうち、規則を破る状態の数"
        target: "0"
  - req_id: "SAF-002"
    name: "確定した注文には、引き当てと有効な与信がある"
    category: "reliability"
    priority: "must"
    tags: ["安全性", "集約横断", "注文", "在庫", "決済"]
    description: |
      性質の種類: 安全性
      範囲: 注文（Order）、在庫（Inventory）、決済（Payment）
      規則:
        ∀ o ∈ orders: o.status = CONFIRMED ⇒
          reservation(o.sku, o.orderId).status = HELD
          ∧ reservation(o.sku, o.orderId).quantity = o.quantity
          ∧ payment(o.orderId).status ∈ { AUTHORIZED, CAPTURED }
      説明: 注文の確定は、在庫の引き当てと与信がそろってから行う。確定した注文の引き当ては戻されず、与信は取り消されない。
      関連: UC-001、BR-003、BR-006、INV-ORD-005
    metrics:
      - name: "到達可能な状態のうち、規則を破る状態の数"
        target: "0"
  - req_id: "SAF-003"
    name: "有効な与信、または結果の定まらない与信がある間は、引き当てを戻さない"
    category: "reliability"
    priority: "must"
    tags: ["安全性", "集約横断", "在庫", "決済"]
    description: |
      性質の種類: 安全性
      範囲: 在庫（Inventory）、決済（Payment）
      規則:
        ∀ p ∈ payments: p.status ∈ { AUTH_PENDING, AUTH_UNKNOWN, AUTHORIZED, CAPTURED } ⇒
          reservation(sku(p.orderId), p.orderId).status = HELD
      説明: 補償は与信の取消、引き当ての戻しの順に行う。与信の結果待ち・結果不明の間も引き当てを戻さない。
      これにより、与信が成立しているのに在庫が他の注文に回る状態は起きない。
      関連: UC-001、UC-002、BR-005、BR-008、INV-ORD-006
    metrics:
      - name: "到達可能な状態のうち、規則を破る状態の数"
        target: "0"
  - req_id: "SAF-004"
    name: "取消済み・不成立の注文は、引き当ても有効な与信も残さない"
    category: "reliability"
    priority: "must"
    tags: ["安全性", "集約横断", "注文", "在庫", "決済"]
    description: |
      性質の種類: 安全性
      範囲: 注文（Order）、在庫（Inventory）、決済（Payment）
      規則:
        ∀ o ∈ orders: o.status ∈ { CANCELLED, FAILED } ⇒
          ( reservation(o.sku, o.orderId) がない ∨ reservation(o.sku, o.orderId).status ∈ { REJECTED, RELEASED } )
          ∧ ( payment(o.orderId) がない ∨ payment(o.orderId).status ∈ { DECLINED, VOIDED } )
      説明: 注文を CANCELLED・FAILED にするのは、補償がすべて済んでからとする。
      その後に重複・遅延したメッセージ（引き当て・与信の依頼）が届いても、引き当てや与信は復活しない。
      関連: UC-001、UC-002、BR-002、BR-009、INV-ORD-007、INV-ORD-008、INV-INV-002
    metrics:
      - name: "到達可能な状態のうち、規則を破る状態の数"
        target: "0"
  - req_id: "EVC-001"
    name: "受け付けた注文は、いずれ終わる"
    category: "reliability"
    priority: "must"
    tags: ["結果整合", "集約横断", "注文", "在庫", "決済"]
    description: |
      性質の種類: 結果整合（いずれ成り立つ）
      範囲: 注文（Order）、在庫（Inventory）、決済（Payment）
      規則:
        ∀ o ∈ orders: 常に、いずれ o.status ∈ { CONFIRMED, CANCELLED, FAILED }
      前提: ASM-001、ASM-002、ASM-004、ASM-005
      説明: 与信の結果不明や、メッセージの重複・遅延があっても、注文が途中の状態のまま残り続けることはない。
      関連: UC-001、UC-002
    metrics:
      - name: "前提のもとで、規則を破る無限の実行の数"
        target: "0"
  - req_id: "EVC-002"
    name: "キャンセルを受け付けた注文は、いずれ与信の取消と引き当ての戻しが済む"
    category: "reliability"
    priority: "must"
    tags: ["結果整合", "集約横断", "注文", "在庫", "決済"]
    description: |
      性質の種類: 結果整合
      範囲: 注文（Order）、在庫（Inventory）、決済（Payment）
      規則:
        ∀ o ∈ orders: o.cancelRequested = true ならば、いずれ
          o.status = CANCELLED
          ∧ ( reservation(o.sku, o.orderId) がない ∨ reservation(o.sku, o.orderId).status ∈ { REJECTED, RELEASED } )
          ∧ ( payment(o.orderId) がない ∨ payment(o.orderId).status ∈ { DECLINED, VOIDED } )
      前提: ASM-001、ASM-002、ASM-004、ASM-005
      説明: キャンセルの要求はその場で記録するだけで、補償は後から追いつく。途中では与信や引き当てが残っていてよいが、いずれ必ずそろう。
      関連: UC-002、BR-101〜BR-106
    metrics:
      - name: "前提のもとで、規則を破る無限の実行の数"
        target: "0"
  - req_id: "EVC-003"
    name: "確定した注文は、いずれ売上が確定する"
    category: "reliability"
    priority: "must"
    tags: ["結果整合", "集約横断", "注文", "決済"]
    description: |
      性質の種類: 結果整合
      範囲: 注文（Order）、決済（Payment）
      規則:
        ∀ o ∈ orders: o.status = CONFIRMED ならば、いずれ payment(o.orderId).status = CAPTURED
      前提: ASM-001、ASM-004
      説明: 業務上の売上は注文の確定と同時に確定する。決済の集約での売上の確定は、その後に必ず追いつく。
      関連: UC-001、BR-007
    metrics:
      - name: "前提のもとで、規則を破る無限の実行の数"
        target: "0"
  - req_id: "EVC-004"
    name: "与信の結果不明は、いずれ成功か失敗に定まる"
    category: "reliability"
    priority: "must"
    tags: ["結果整合", "集約横断", "注文", "決済"]
    description: |
      性質の種類: 結果整合
      範囲: 注文（Order）、決済（Payment）
      規則:
        ∀ p ∈ payments: p.status = AUTH_UNKNOWN ならば、いずれ
          p.status ∈ { AUTHORIZED, DECLINED, VOIDED, CAPTURED }
          ∧ order(p.orderId).authorizationStep ≠ UNKNOWN
      前提: ASM-001、ASM-002、ASM-003
      説明: タイムアウトで結果不明になった与信は、決済の状態の問い合わせで成功か失敗に定まり、注文の集約もその結果を知る。
      関連: UC-001、BR-005
    metrics:
      - name: "前提のもとで、規則を破る無限の実行の数"
        target: "0"
@srs-->
## 4. 集約をまたぐ性質（安全性・結果整合）

拡張SRSの Schema には、集約をまたぐ性質を書く専用の場所がない。この文書では、ID を持てる `non-functional-requirements.list` に置き、カテゴリを `reliability` とし、タグ `安全性`・`結果整合` で種類を分ける。規則・範囲・前提は `description` に書く。

規則の記法はツールに依存しない述語論理で書く。`reservation(sku, orderId)` は在庫の集約 `sku` の中の、注文 `orderId` の引当記録を、`payment(orderId)` は注文 `orderId` の決済の集約を、`sku(orderId)` は注文 `orderId` の SKU を表す。

### 4.1 安全性

| ID | 性質 | 範囲 |
|---|---|---|
| SAF-001 | 課金は確定した注文にだけ、高々 1 回 | 注文・決済 |
| SAF-002 | 確定した注文には、引き当てと有効な与信がある | 注文・在庫・決済 |
| SAF-003 | 有効な与信、または結果の定まらない与信がある間は、引き当てを戻さない | 在庫・決済 |
| SAF-004 | 取消済み・不成立の注文は、引き当ても有効な与信も残さない | 注文・在庫・決済 |

### 4.2 結果整合

| ID | 性質 | 範囲 | 前提 |
|---|---|---|---|
| EVC-001 | 受け付けた注文は、いずれ終わる | 注文・在庫・決済 | ASM-001、ASM-002、ASM-004、ASM-005 |
| EVC-002 | キャンセルを受け付けた注文は、いずれ与信の取消と引き当ての戻しが済む | 注文・在庫・決済 | ASM-001、ASM-002、ASM-004、ASM-005 |
| EVC-003 | 確定した注文は、いずれ売上が確定する | 注文・決済 | ASM-001、ASM-004 |
| EVC-004 | 与信の結果不明は、いずれ成功か失敗に定まる | 注文・決済 | ASM-001、ASM-002、ASM-003 |

### 4.3 不変条件との関係

SAF-001 の「注文ごとに高々 1 回」は、決済の集約が注文ごとに 1 つなら、決済の集約の不変条件 INV-PAY-002 に帰着する。集約をまたぐ性質として残すのは、決済の集約が注文ごとに 1 つであること（注文 ID を冪等キーとする決済の作成）自体が、集約の外の取り決めだからである。

注文の集約の不変条件（INV-ORD-*）は、注文の集約が知っている範囲（`reservationStep`・`authorizationStep`）での整合を表す。在庫・決済の集約の実際の状態との整合は、SAF-* と EVC-* が受け持つ。

<!--@srs: domain-model
bounded_contexts:
  - context_id: "order-processing"
    name: "注文処理"
    description: |
      注文の受付から確定までを扱う。在庫の引き当てと、決済代行サービスを通じた与信・売上の確定を含む。
      配送・返金は扱わない。
    aggregates:
      - aggregate_id: "order"
        name: "注文"
        description: |
          顧客の 1 件の注文と、そのサーガの進み具合を持つ。キャンセル要求と、在庫・決済の各段階について
          注文の集約が知っている結果を記録する。サーガの状態はこの集約に置く。
        root_entity: "Order"
        entities:
          - name: "Order"
            attributes:
              - name: "orderId"
                type: "OrderId"
                required: true
                description: "注文 ID。冪等キーを兼ねる"
              - name: "customerId"
                type: "CustomerId"
                required: true
                description: "注文した顧客"
              - name: "sku"
                type: "Sku"
                required: true
                description: "注文する商品"
              - name: "quantity"
                type: "Quantity"
                required: true
                description: "注文する数量"
              - name: "amount"
                type: "Money"
                required: true
                description: "与信・売上の確定の金額"
              - name: "status"
                type: "OrderStatus"
                required: true
                description: "サーガの段階。RESERVING・AUTHORIZING・AUTHORIZED・CONFIRMED・COMPENSATING・CANCELLED・FAILED"
              - name: "cancelRequested"
                type: "boolean"
                required: true
                description: "キャンセル要求を受け付けたか。初期値 false"
              - name: "reservationStep"
                type: "ReservationStep"
                required: true
                description: "在庫の引き当てについて、注文の集約が知っている段階"
              - name: "authorizationStep"
                type: "AuthorizationStep"
                required: true
                description: "与信・売上の確定・与信の取消について、注文の集約が知っている段階"
              - name: "failureReason"
                type: "FailureReason"
                required: true
                description: "不成立の理由。NONE・OUT_OF_STOCK・AUTHORIZATION_DECLINED。初期値 NONE"
            behaviors:
              - "place(orderId, customerId, sku, quantity, amount): OrderPlaced  # status = RESERVING, reservationStep = REQUESTED, authorizationStep = NOT_REQUESTED, cancelRequested = false, failureReason = NONE"
              - "requestCancel(): CancellationRequested | CancellationRejected  # RESERVING・AUTHORIZING: cancelRequested = true だけ。AUTHORIZED: cancelRequested = true、status = COMPENSATING、authorizationStep = VOID_REQUESTED。cancelRequested がすでに true: 変えない。CONFIRMED・failureReason ≠ NONE: 拒否"
              - "recordReservationResult(result: HELD | REJECTED): void  # status = RESERVING のときだけ。HELD かつ ¬cancelRequested: AUTHORIZING、reservationStep = HELD、authorizationStep = REQUESTED。HELD かつ cancelRequested: COMPENSATING、reservationStep = RELEASE_REQUESTED。REJECTED: reservationStep = REJECTED、cancelRequested なら CANCELLED、でなければ FAILED と failureReason = OUT_OF_STOCK"
              - "recordAuthorizationResult(result: AUTHORIZED | DECLINED | UNKNOWN): void  # status = AUTHORIZING のときだけ。UNKNOWN: authorizationStep = UNKNOWN。AUTHORIZED かつ ¬cancelRequested: AUTHORIZED。AUTHORIZED かつ cancelRequested: COMPENSATING、authorizationStep = VOID_REQUESTED。DECLINED: COMPENSATING、authorizationStep = DECLINED、reservationStep = RELEASE_REQUESTED、¬cancelRequested なら failureReason = AUTHORIZATION_DECLINED"
              - "confirm(): OrderConfirmed  # status = AUTHORIZED のときだけ。CONFIRMED、authorizationStep = CAPTURE_REQUESTED"
              - "recordCaptured(): void  # authorizationStep = CAPTURE_REQUESTED のときだけ。authorizationStep = CAPTURED"
              - "recordVoided(): void  # authorizationStep = VOID_REQUESTED のときだけ。authorizationStep = VOIDED、reservationStep = RELEASE_REQUESTED"
              - "recordReleased(): OrderCancelled | OrderFailed  # reservationStep = RELEASE_REQUESTED のときだけ。reservationStep = RELEASED、cancelRequested なら CANCELLED、でなければ FAILED"
            constraints:
              - "CONFIRMED・CANCELLED・FAILED は終状態で、そこから status は変わらない"
              - "cancelRequested は false から true にだけ変わる"
              - "requestCancel は status が RESERVING・AUTHORIZING・AUTHORIZED で、failureReason = NONE のときだけ cancelRequested を true にする"
              - "confirm は status = AUTHORIZED のときだけ成功する。AUTHORIZED の注文にキャンセル要求はない（INV-ORD-004）"
              - "各振る舞いは 1 回の操作で、結果の記録・キャンセル要求の確認・状態の変更をまとめて行う（BR-006）"
              - "今の段階に合わない結果（重複・遅延した結果）は状態を変えない"
        value_objects:
          - name: "CustomerId"
            type: "identifier"
            attributes:
              - name: "value"
                type: "string"
                validation: "空でない"
            equality: "value が等しい"
          - name: "OrderId"
            type: "identifier"
            attributes:
              - name: "value"
                type: "string"
                validation: "空でない"
            equality: "value が等しい"
          - name: "Quantity"
            type: "measurement"
            attributes:
              - name: "value"
                type: "integer"
                validation: "1 以上"
            equality: "value が等しい"
          - name: "Money"
            type: "measurement"
            attributes:
              - name: "value"
                type: "integer"
                validation: "0 以上。通貨の最小単位で表す"
              - name: "currency"
                type: "string"
                validation: "ISO 4217 の通貨コード"
            equality: "value と currency が等しい"
          - name: "OrderStatus"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "RESERVING | AUTHORIZING | AUTHORIZED | CONFIRMED | COMPENSATING | CANCELLED | FAILED"
          - name: "ReservationStep"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "REQUESTED | HELD | REJECTED | RELEASE_REQUESTED | RELEASED"
          - name: "AuthorizationStep"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "NOT_REQUESTED | REQUESTED | UNKNOWN | AUTHORIZED | DECLINED | VOID_REQUESTED | VOIDED | CAPTURE_REQUESTED | CAPTURED"
          - name: "FailureReason"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "NONE | OUT_OF_STOCK | AUTHORIZATION_DECLINED"
        invariants:
          - inv_id: "INV-ORD-001"
            name: "数量と金額は正"
            description: "注文の数量は 1 以上、金額は 1 以上"
            rule: "quantity ≥ 1 ∧ amount.value ≥ 1"
            severity: "error"
          - inv_id: "INV-ORD-002"
            name: "引き当て待ちの形"
            description: "RESERVING の注文は、引き当ての結果を待っており、与信を依頼していない"
            rule: "status = RESERVING ⇒ reservationStep = REQUESTED ∧ authorizationStep = NOT_REQUESTED ∧ failureReason = NONE"
            severity: "error"
          - inv_id: "INV-ORD-003"
            name: "与信の結果待ちの形"
            description: "AUTHORIZING の注文は、引き当て済みで、与信の結果を待っている（結果不明を含む）"
            rule: "status = AUTHORIZING ⇒ reservationStep = HELD ∧ authorizationStep ∈ { REQUESTED, UNKNOWN } ∧ failureReason = NONE"
            severity: "error"
          - inv_id: "INV-ORD-004"
            name: "与信の後、確定の前の形"
            description: "AUTHORIZED の注文は、引き当てと与信の成功を知っており、キャンセル要求はない。キャンセル要求を受けたら同じ操作で COMPENSATING に移る"
            rule: "status = AUTHORIZED ⇒ reservationStep = HELD ∧ authorizationStep = AUTHORIZED ∧ cancelRequested = false ∧ failureReason = NONE"
            severity: "error"
          - inv_id: "INV-ORD-005"
            name: "確定の裏付け"
            description: "CONFIRMED の注文は、引き当てと与信の成功を知っており、売上の確定を依頼済み。キャンセル要求はない"
            rule: "status = CONFIRMED ⇒ reservationStep = HELD ∧ authorizationStep ∈ { CAPTURE_REQUESTED, CAPTURED } ∧ cancelRequested = false ∧ failureReason = NONE"
            severity: "error"
          - inv_id: "INV-ORD-006"
            name: "補償中の形と補償の順序"
            description: |
              COMPENSATING の注文は、キャンセル要求か不成立の理由を持つ。与信の取消を待つ間は引き当てを戻さず、
              引き当ての戻しを依頼するのは、与信が有効でない（依頼していない・失敗・取消済み）と知った後だけ
            rule: "status = COMPENSATING ⇒ (cancelRequested = true ∨ failureReason ≠ NONE) ∧ ((reservationStep = HELD ∧ authorizationStep = VOID_REQUESTED) ∨ (reservationStep = RELEASE_REQUESTED ∧ authorizationStep ∈ { NOT_REQUESTED, DECLINED, VOIDED }))"
            severity: "error"
          - inv_id: "INV-ORD-007"
            name: "取消済みの注文は補償が済んでいる"
            description: "CANCELLED の注文は、キャンセル要求を受け付けており、引き当ても有効な与信も残していないと知っている"
            rule: "status = CANCELLED ⇒ cancelRequested = true ∧ failureReason = NONE ∧ reservationStep ∈ { REJECTED, RELEASED } ∧ authorizationStep ∈ { NOT_REQUESTED, DECLINED, VOIDED }"
            severity: "error"
          - inv_id: "INV-ORD-008"
            name: "不成立の注文は理由に合った形で補償が済んでいる"
            description: "FAILED の注文は、キャンセル要求がなく、在庫不足なら引き当てを拒否されて与信を依頼しておらず、与信失敗なら引き当てを戻している"
            rule: "status = FAILED ⇒ cancelRequested = false ∧ ((failureReason = OUT_OF_STOCK ∧ reservationStep = REJECTED ∧ authorizationStep = NOT_REQUESTED) ∨ (failureReason = AUTHORIZATION_DECLINED ∧ reservationStep = RELEASED ∧ authorizationStep = DECLINED))"
            severity: "error"
          - inv_id: "INV-ORD-009"
            name: "取消と不成立は排他"
            description: "キャンセル要求と不成立の理由を同時に持たない"
            rule: "¬(cancelRequested = true ∧ failureReason ≠ NONE)"
            severity: "error"
        domain_events:
          - event_id: "EV-ORD-001"
            name: "OrderPlaced"
            description: "注文を受け付け、在庫の引き当てを依頼した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "sku", type: "Sku", required: true }
              - { name: "quantity", type: "Quantity", required: true }
              - { name: "amount", type: "Money", required: true }
            triggers: ["UC-001 create-order"]
            subscribers: ["在庫"]
          - event_id: "EV-ORD-002"
            name: "CancellationRequested"
            description: "キャンセル要求を受け付け、記録した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "statusAtRequest", type: "OrderStatus", required: true, description: "要求を受け付けた時点の段階" }
            triggers: ["UC-002 record-cancel-intent"]
          - event_id: "EV-ORD-003"
            name: "CancellationRejected"
            description: "キャンセル要求を拒否した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "reason", type: "string", required: true, description: "CONFIRMED または FAILED" }
            triggers: ["UC-002 reject-cancel"]
          - event_id: "EV-ORD-004"
            name: "OrderConfirmed"
            description: "注文を確定した（ピボット）。売上の確定を依頼する"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "amount", type: "Money", required: true }
            triggers: ["UC-001 confirm-order"]
            subscribers: ["決済"]
          - event_id: "EV-ORD-005"
            name: "OrderCancelled"
            description: "キャンセル要求を受け付けた注文の補償が済み、取消済みにした"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 apply-reservation-result", "UC-001 finish-order-compensated"]
          - event_id: "EV-ORD-006"
            name: "OrderFailed"
            description: "在庫不足または与信失敗で、補償が済み、不成立にした"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "failureReason", type: "FailureReason", required: true }
            triggers: ["UC-001 apply-reservation-result", "UC-001 finish-order-compensated"]
      - aggregate_id: "inventory"
        name: "在庫"
        description: |
          1 つの SKU の在庫数と、その SKU に対する注文ごとの引当記録を持つ。商品（SKU）ごとに 1 つ。
          同時に届いた注文の引き当ては、この集約の中で 1 件ずつ順に処理する。
        root_entity: "Inventory"
        entities:
          - name: "Inventory"
            attributes:
              - name: "sku"
                type: "Sku"
                required: true
                description: "商品の識別子。集約の ID"
              - name: "onHand"
                type: "integer"
                required: true
                description: "在庫数。注文処理の間は変わらない"
              - name: "reservations"
                type: "List<Reservation>"
                required: true
                description: "注文ごとの引当記録"
            behaviors:
              - "reserve(orderId, quantity): StockReserved | StockReservationRejected"
              - "release(orderId): StockReleased"
              - "available(): integer  # onHand − Σ{ r.quantity | r ∈ reservations, r.status = HELD }"
            constraints:
              - "reserve は、同じ orderId の引当記録があれば記録を変えずにその結果を返す（冪等）"
              - "reserve は、available() ≥ quantity なら HELD、そうでなければ REJECTED の記録を追加する"
              - "release は、HELD の記録を RELEASED にする。RELEASED・REJECTED の記録や、記録のない orderId には何もしない（冪等）"
              - "RELEASED・REJECTED の記録は変わらない"
          - name: "Reservation"
            attributes:
              - name: "orderId"
                type: "OrderId"
                required: true
                description: "引き当てを求めた注文。在庫の集約の中での識別子"
              - name: "quantity"
                type: "Quantity"
                required: true
                description: "引き当てを求めた数量"
              - name: "status"
                type: "ReservationStatus"
                required: true
                description: "HELD（引当中）・REJECTED（在庫不足で拒否）・RELEASED（戻し済み）"
        value_objects:
          - name: "Sku"
            type: "identifier"
            attributes:
              - name: "value"
                type: "string"
                validation: "空でない"
            equality: "value が等しい"
          - name: "ReservationStatus"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "HELD | REJECTED | RELEASED"
        invariants:
          - inv_id: "INV-INV-001"
            name: "売り越さない"
            description: "HELD の引当記録の数量の合計は、在庫数を超えない"
            rule: "Σ{ r.quantity | r ∈ reservations, r.status = HELD } ≤ onHand"
            severity: "error"
          - inv_id: "INV-INV-002"
            name: "1 つの注文の引当記録は高々 1 件"
            description: "同じ注文 ID の引当記録は 1 件までで、重複した引き当ての依頼で増えない"
            rule: "∀ r1, r2 ∈ reservations: r1.orderId = r2.orderId ⇒ r1 = r2"
            severity: "error"
          - inv_id: "INV-INV-003"
            name: "数量は正、在庫数は非負"
            description: "引当記録の数量は 1 以上、在庫数は 0 以上"
            rule: "onHand ≥ 0 ∧ ∀ r ∈ reservations: r.quantity ≥ 1"
            severity: "error"
        domain_events:
          - event_id: "EV-INV-001"
            name: "StockReserved"
            description: "引き当てた（記録が HELD）"
            payload:
              - { name: "sku", type: "Sku", required: true }
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "quantity", type: "Quantity", required: true }
            triggers: ["UC-001 reserve-stock"]
            subscribers: ["注文"]
          - event_id: "EV-INV-002"
            name: "StockReservationRejected"
            description: "在庫不足で引き当てなかった（記録が REJECTED）"
            payload:
              - { name: "sku", type: "Sku", required: true }
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 reserve-stock"]
            subscribers: ["注文"]
          - event_id: "EV-INV-003"
            name: "StockReleased"
            description: "引き当てを戻した（記録が RELEASED）"
            payload:
              - { name: "sku", type: "Sku", required: true }
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 release-reservation"]
            subscribers: ["注文"]
      - aggregate_id: "payment"
        name: "決済"
        description: |
          1 つの注文の与信・売上の確定・与信の取消を、決済代行サービスとのやり取りとして持つ。注文ごとに 1 つで、注文 ID を冪等キーとする。
        root_entity: "Payment"
        entities:
          - name: "Payment"
            attributes:
              - name: "paymentId"
                type: "PaymentId"
                required: true
                description: "決済の ID"
              - name: "orderId"
                type: "OrderId"
                required: true
                description: "対象の注文。決済代行サービスへの冪等キー"
              - name: "amount"
                type: "Money"
                required: true
                description: "与信・売上の確定の金額"
              - name: "status"
                type: "PaymentStatus"
                required: true
                description: "AUTH_PENDING・AUTH_UNKNOWN・AUTHORIZED・DECLINED・VOIDED・CAPTURED"
              - name: "captureCount"
                type: "integer"
                required: true
                description: "売上の確定を実行した回数。初期値 0"
            behaviors:
              - "requestAuthorization(orderId, amount): Payment  # status = AUTH_PENDING"
              - "recordAuthorizationResult(result: AUTHORIZED | DECLINED): void"
              - "recordTimeout(): void  # AUTH_PENDING → AUTH_UNKNOWN"
              - "recordQueryResult(result: AUTHORIZED | DECLINED | UNKNOWN): void"
              - "capture(): PaymentCaptured"
              - "void(): AuthorizationVoided"
            constraints:
              - "AUTH_PENDING → AUTHORIZED | DECLINED | AUTH_UNKNOWN、AUTH_UNKNOWN → AUTHORIZED | DECLINED、AUTHORIZED → CAPTURED | VOIDED の遷移だけを許す"
              - "DECLINED・VOIDED・CAPTURED は終状態"
              - "capture は status = AUTHORIZED のときだけ captureCount を 1 増やして CAPTURED にする。CAPTURED のときは何もしない（冪等）"
              - "void は status = AUTHORIZED のときだけ VOIDED にする。VOIDED のときは何もしない（冪等）"
              - "定まった結果（AUTHORIZED・DECLINED）の後に届いた結果や、同じ orderId の与信の依頼は状態を変えない"
        value_objects:
          - name: "PaymentId"
            type: "identifier"
            attributes:
              - name: "value"
                type: "string"
                validation: "空でない"
            equality: "value が等しい"
          - name: "PaymentStatus"
            type: "specification"
            attributes:
              - name: "value"
                type: "enum"
                validation: "AUTH_PENDING | AUTH_UNKNOWN | AUTHORIZED | DECLINED | VOIDED | CAPTURED"
        invariants:
          - inv_id: "INV-PAY-001"
            name: "金額は正"
            description: "与信・売上の確定の金額は 1 以上"
            rule: "amount.value ≥ 1"
            severity: "error"
          - inv_id: "INV-PAY-002"
            name: "売上の確定は高々 1 回"
            description: "1 つの決済で売上を確定するのは 1 回まで"
            rule: "captureCount ≤ 1"
            severity: "error"
          - inv_id: "INV-PAY-003"
            name: "売上確定済みの状態と回数が一致する"
            description: "CAPTURED のときだけ、売上を 1 回確定している"
            rule: "status = CAPTURED ⇔ captureCount = 1"
            severity: "error"
        domain_events:
          - event_id: "EV-PAY-001"
            name: "AuthorizationRequested"
            description: "注文 ID を冪等キーとして与信を依頼した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "amount", type: "Money", required: true }
            triggers: ["UC-001 request-authorization"]
            subscribers: ["決済代行サービス"]
          - event_id: "EV-PAY-002"
            name: "PaymentAuthorized"
            description: "与信が成功した（応答または問い合わせで判明）"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 request-authorization", "UC-001 query-payment-status"]
            subscribers: ["注文"]
          - event_id: "EV-PAY-003"
            name: "AuthorizationDeclined"
            description: "与信が失敗した（応答または問い合わせで判明）"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 request-authorization", "UC-001 query-payment-status"]
            subscribers: ["注文"]
          - event_id: "EV-PAY-004"
            name: "AuthorizationTimedOut"
            description: "与信の応答がタイムアウトし、結果不明になった"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 request-authorization"]
            subscribers: ["注文"]
          - event_id: "EV-PAY-005"
            name: "AuthorizationVoided"
            description: "与信を取り消した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
            triggers: ["UC-001 void-authorization"]
            subscribers: ["注文"]
          - event_id: "EV-PAY-006"
            name: "PaymentCaptured"
            description: "売上を確定した"
            payload:
              - { name: "orderId", type: "OrderId", required: true }
              - { name: "amount", type: "Money", required: true }
            triggers: ["UC-001 capture-payment"]
            subscribers: ["注文"]
    ubiquitous_language:
      - term: "不変条件"
        definition: "1 つの集約の中で、いつでも成り立つ条件。DDD でいう不変条件"
        category: "rule"
        notes: "集約をまたぐ性質は不変条件と呼ばない。安全性か結果整合と呼ぶ"
      - term: "安全性"
        definition: "集約をまたぐ性質のうち、途中のどの状態でも破られてはいけないもの"
        category: "rule"
        examples: ["1 つの注文への課金は高々 1 回（SAF-001）"]
      - term: "結果整合"
        definition: "集約をまたぐ性質のうち、途中では食い違ってよいが、いずれ必ずそろうもの"
        category: "rule"
        examples: ["キャンセルを受け付けた注文は、いずれ与信の取消と引き当ての戻しが済む（EVC-002）"]
      - term: "引き当て"
        definition: "注文のために在庫の数量を確保すること。在庫の集約の引当記録（HELD）で表す"
        category: "action"
      - term: "引き当ての戻し"
        definition: "確保した数量を、他の注文が使えるように戻すこと。引当記録を RELEASED にする"
        category: "action"
      - term: "与信"
        definition: "決済代行サービスに、注文の金額をクレジットで支払えるか確認し、枠を確保してもらうこと"
        category: "action"
      - term: "与信の取消"
        definition: "確保してもらった与信の枠を解放してもらうこと。決済を VOIDED にする"
        category: "action"
      - term: "売上の確定"
        definition: "与信した金額を実際に請求すること。決済を CAPTURED にする。課金と同じ意味"
        category: "action"
        synonyms: ["課金"]
      - term: "結果不明"
        definition: "与信の依頼がタイムアウトし、成功か失敗かわからない状態。決済の AUTH_UNKNOWN"
        category: "state"
      - term: "ピボット"
        definition: "売上の確定が戻れなくなる点。この文書では注文が CONFIRMED に移ること"
        category: "state"
      - term: "補償"
        definition: "サーガの途中で中断するとき、済ませた処理を逆の処理で打ち消すこと。与信の取消、引き当ての戻しの順に行う"
        category: "action"
      - term: "キャンセル要求"
        definition: "顧客による確定前のキャンセルの求め。注文の集約の cancelRequested に記録する"
        category: "action"
      - term: "冪等キー"
        definition: "同じ処理の重複を見分けるためのキー。この文書では注文 ID"
        category: "rule"
domain_services:
  - service_id: "order-saga"
    name: "注文サーガ"
    description: |
      注文・在庫・決済の 3 つの集約と決済代行サービスの間で、メッセージを受けて次のコマンドを送る。
      自分では状態を持たず、サーガの状態は注文の集約に置く。
    operations:
      - name: "onOrderPlaced"
        description: "在庫の集約に引き当てを依頼する"
        params: ["orderId: OrderId", "sku: Sku", "quantity: Quantity"]
      - name: "onReservationResult"
        description: "注文の recordReservationResult を呼ぶ。注文が AUTHORIZING になれば与信を依頼し、COMPENSATING になれば引き当ての戻しを依頼する"
        params: ["orderId: OrderId", "result: HELD | REJECTED"]
        business_rules: ["BR-003", "BR-006", "BR-102"]
      - name: "onAuthorizationResult"
        description: "注文の recordAuthorizationResult を呼ぶ。結果不明なら問い合わせ、AUTHORIZED になれば確定し、VOID_REQUESTED になれば与信の取消を、DECLINED なら引き当ての戻しを依頼する"
        params: ["orderId: OrderId", "result: AUTHORIZED | DECLINED | UNKNOWN"]
        business_rules: ["BR-005", "BR-006", "BR-103"]
      - name: "onCancellationRequested"
        description: "キャンセル要求で注文が COMPENSATING（authorizationStep = VOID_REQUESTED）に移っていれば、与信の取消を依頼する"
        params: ["orderId: OrderId"]
        business_rules: ["BR-101", "BR-104"]
      - name: "onOrderConfirmed"
        description: "売上の確定を依頼し、成功するまで再試行する。成功したら注文の recordCaptured を呼ぶ"
        params: ["orderId: OrderId"]
        business_rules: ["BR-007"]
      - name: "onAuthorizationVoided"
        description: "注文の recordVoided を呼び、引き当ての戻しを依頼する"
        params: ["orderId: OrderId"]
        business_rules: ["BR-008"]
      - name: "onStockReleased"
        description: "注文の recordReleased を呼び、CANCELLED か FAILED で終える"
        params: ["orderId: OrderId"]
        business_rules: ["BR-106"]
    dependencies: ["order", "inventory", "payment", "payment-gateway"]
system_properties:
  - prop_id: "SAF-001"
    kind: "safety"
    description: "課金は確定した注文にだけ、高々 1 回行う"
    aggregates: ["order", "payment"]
    req_id: "SAF-001"
  - prop_id: "SAF-002"
    kind: "safety"
    description: "確定した注文には、対応する在庫の引き当てと有効な与信がある"
    aggregates: ["order", "inventory", "payment"]
    req_id: "SAF-002"
  - prop_id: "SAF-003"
    kind: "safety"
    description: "有効な与信、または結果の定まらない与信がある間は、在庫の引き当てを戻さない"
    aggregates: ["inventory", "payment"]
    req_id: "SAF-003"
  - prop_id: "SAF-004"
    kind: "safety"
    description: "取消済み・不成立の注文は、在庫の引き当ても有効な与信も残さない"
    aggregates: ["order", "inventory", "payment"]
    req_id: "SAF-004"
  - prop_id: "EVC-001"
    kind: "eventual_consistency"
    description: "受け付けた注文は、いずれ確定・取消済み・不成立のいずれかで終わる"
    aggregates: ["order", "inventory", "payment"]
    assumptions: ["ASM-001", "ASM-002", "ASM-004", "ASM-005"]
    req_id: "EVC-001"
  - prop_id: "EVC-002"
    kind: "eventual_consistency"
    description: "キャンセルを受け付けた注文は、いずれ与信の取消と引き当ての戻しが済む"
    aggregates: ["order", "inventory", "payment"]
    assumptions: ["ASM-001", "ASM-002", "ASM-004", "ASM-005"]
    req_id: "EVC-002"
  - prop_id: "EVC-003"
    kind: "eventual_consistency"
    description: "確定した注文は、いずれ売上が確定する"
    aggregates: ["order", "payment"]
    assumptions: ["ASM-001", "ASM-004"]
    req_id: "EVC-003"
  - prop_id: "EVC-004"
    kind: "eventual_consistency"
    description: "与信の結果不明は、いずれ成功か失敗に定まる"
    aggregates: ["order", "payment"]
    assumptions: ["ASM-001", "ASM-002", "ASM-003"]
    req_id: "EVC-004"
formal_models:
  - id: "fm-order-saga"
    name: "注文サーガ Quint モデル"
    language: "quint"
    files:
      - path: "quint/order_saga.qnt"
        description: "3 集約と決済代行サービスの並列状態遷移モデル、不変条件・安全性・結果整合の定義"
    formalizes:
      - ref: "INV-ORD-001"
        as: "invariant"
        definition: "INV_ORD_001"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-002"
        as: "invariant"
        definition: "INV_ORD_002"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-003"
        as: "invariant"
        definition: "INV_ORD_003"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-004"
        as: "invariant"
        definition: "INV_ORD_004"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-005"
        as: "invariant"
        definition: "INV_ORD_005"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-006"
        as: "invariant"
        definition: "INV_ORD_006"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-007"
        as: "invariant"
        definition: "INV_ORD_007"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-008"
        as: "invariant"
        definition: "INV_ORD_008"
        file: "quint/order_saga.qnt"
      - ref: "INV-ORD-009"
        as: "invariant"
        definition: "INV_ORD_009"
        file: "quint/order_saga.qnt"
      - ref: "INV-INV-001"
        as: "invariant"
        definition: "INV_INV_001"
        file: "quint/order_saga.qnt"
      - ref: "INV-INV-003"
        as: "invariant"
        definition: "INV_INV_003"
        file: "quint/order_saga.qnt"
      - ref: "INV-PAY-002"
        as: "invariant"
        definition: "INV_PAY_002"
        file: "quint/order_saga.qnt"
      - ref: "INV-PAY-003"
        as: "invariant"
        definition: "INV_PAY_003"
        file: "quint/order_saga.qnt"
      - ref: "SAF-001"
        as: "invariant"
        definition: "SAF_001"
        file: "quint/order_saga.qnt"
      - ref: "SAF-002"
        as: "invariant"
        definition: "SAF_002"
        file: "quint/order_saga.qnt"
      - ref: "SAF-003"
        as: "invariant"
        definition: "SAF_003"
        file: "quint/order_saga.qnt"
      - ref: "SAF-004"
        as: "invariant"
        definition: "SAF_004"
        file: "quint/order_saga.qnt"
      - ref: "EVC-001"
        as: "temporal"
        definition: "EVC_001"
        file: "quint/order_saga.qnt"
      - ref: "EVC-002"
        as: "temporal"
        definition: "EVC_002"
        file: "quint/order_saga.qnt"
      - ref: "EVC-003"
        as: "temporal"
        definition: "EVC_003"
        file: "quint/order_saga.qnt"
      - ref: "EVC-004"
        as: "temporal"
        definition: "EVC_004"
        file: "quint/order_saga.qnt"
      - ref: "C-001"
        as: "structure"
        file: "quint/order_saga.qnt"
        note: "withOrder・withInventory・withPayment が 1 回の遷移で 1 集約のみを更新し、集約間を network 上のメッセージで接続する構造としてモデル化"
      - ref: "C-002"
        as: "structure"
        file: "quint/order_saga.qnt"
        note: "送信済みメッセージを network（Set[Msg]）に保持し続けるモデルで重複・遅延・順序逆転を許容し、各集約のガードで注文 ID 単位の冪等性を表現"
      - ref: "C-101"
        as: "structure"
        file: "quint/order_saga.qnt"
        note: "confirm をピボットとして CONFIRMED への遷移と売上確定要求を同時に行い、canRequestCancel で確定後キャンセルを除外する構造としてモデル化"
      - ref: "ASM-001"
        as: "assumption"
        definition: "systemFairness"
        file: "quint/order_saga.qnt"
        note: "メッセージの永続保持（network）と systemStep の弱公平性（systemFairness）により配送の公平性を表現"
      - ref: "ASM-002"
        as: "assumption"
        definition: "systemFairness"
        file: "quint/order_saga.qnt"
        note: "systemFairness のもとで gatewayDecide と payQuery が実行され、結果不明がいずれ成功・失敗に定まる前提を表現"
      - ref: "ASM-003"
        as: "assumption"
        definition: "canGatewayDecide"
        file: "quint/order_saga.qnt"
        note: "注文 ID ごとに gateway が高々 1 回だけ判定し（canGatewayDecide）、応答と問い合わせで同一結果を返す前提を表現"
      - ref: "ASM-004"
        as: "assumption"
        definition: "systemFairness"
        file: "quint/order_saga.qnt"
        note: "systemFairness のもとで payCapture・payVoid が必ず完了し、かつ各ガードで冪等に 1 回分のみ適用される前提を表現"
      - ref: "ASM-005"
        as: "structure"
        file: "quint/order_saga.qnt"
        note: "Quint のインターリーブ意味論で各集約操作を 1 件ずつ原子的に実行し、inventory を Sku ごとの Map で表現"
    omits:
      - ref: "INV-INV-002"
        reason: "Quint モデルでは在庫の引当記録を OrderId をキーとする Map で表しており、1 注文あたり高々 1 件であることは型構造上つねに成り立つため個別述語としては省略する"
      - ref: "INV-PAY-001"
        reason: "Quint モデルでは金額（Money）を抽象化しており、金額の正値性は Lean 仕様・実装証明と 3 言語 PBT で検証する"
      - ref: "C-102"
        reason: "特定製品・サービスに依存しない記述方針に関する文書上の制約であり、形式モデルの検証対象外"
@srs-->
## 5. ドメインモデル

境界づけられたコンテキストは「注文処理」の 1 つで、3 つの集約を持つ。

| 集約 | ルート | 単位 | 不変条件 |
|---|---|---|---|
| 注文 | `Order` | 注文ごと | INV-ORD-001〜INV-ORD-009 |
| 在庫 | `Inventory` | 商品（SKU）ごと | INV-INV-001〜INV-INV-003 |
| 決済 | `Payment` | 注文ごと | INV-PAY-001〜INV-PAY-003 |

不変条件の `rule` は、その集約のエンティティの属性だけを使う述語で書く。注文の集約では、`status` の値ごとに他の属性がとりうる形を INV-ORD-002〜INV-ORD-008 で定め、どの状態も不変条件で覆われるようにする。状態の遷移に関する決まり（終状態から変わらない、など）は、状態の述語ではないため、エンティティの `constraints` に書く。

サーガの状態は注文の集約に置く。ドメインサービス「注文サーガ」は状態を持たず、メッセージを受けて次のコマンドを送る。

### ドメインイベント

注文の集約は OrderPlaced・CancellationRequested・CancellationRejected・OrderConfirmed・OrderCancelled・OrderFailed を、在庫の集約は StockReserved・StockReservationRejected・StockReleased を、決済の集約は AuthorizationRequested・PaymentAuthorized・AuthorizationDeclined・AuthorizationTimedOut・AuthorizationVoided・PaymentCaptured を発行する。

### 用語の使い分け

この文書では、次の 3 つを区別する。

| 用語 | 意味 | 書く場所 |
|---|---|---|
| **不変条件** | 1 つの集約の中で、いつでも成り立つ条件。DDD でいう不変条件 | `domain-model` の各集約の `invariants`（ID は `INV-ORD-*`・`INV-INV-*`・`INV-PAY-*`） |
| **安全性** | 集約をまたぐ性質のうち、途中のどの状態でも破られてはいけないもの | `domain-model` の `system_properties` と `non-functional-requirements`（ID は `SAF-*`） |
| **結果整合** | 集約をまたぐ性質のうち、途中では食い違ってよいが、いずれ必ずそろうもの | 同上（ID は `EVC-*`） |

集約をまたぐ性質は、不変条件と呼ばない。

このほか、引き当て、引き当ての戻し、与信、与信の取消、売上の確定（課金）、結果不明、ピボット、補償、キャンセル要求、冪等キーをユビキタス言語として定める。

<!--@srs: verification-policy
required_lanes:
  invariant: ["model-check", "lean-impl"]
  safety: ["model-check", "lean-spec"]
  eventual_consistency: ["model-check"]
  acceptance_criteria: ["e2e"]
model_check:
  profiles:
    - name: "small"
      description: "結果整合性（EVC-*）の有界・時相検査向け最小構成"
      bounds: { orders: 1, skus: 1, stock: 1, max_qty: 1 }
    - name: "concurrent"
      description: "同時注文による在庫競合（SAF-*・INV-*）の検査構成"
      bounds: { orders: 2, skus: 1, stock: 1, max_qty: 1 }
targets:
  - id: "order-saga-ts"
    language: "typescript"
    description: "TypeScript 実装（核・外殻・MBT・BDD・PBT・ミューテーション）"
    e2e_channels: ["in-process"]
  - id: "order-saga-go"
    language: "go"
    description: "Go 実装（核・外殻・MBT・BDD・PBT・ミューテーション）"
    e2e_channels: ["in-process"]
  - id: "order-saga-rust"
    language: "rust"
    description: "Rust 実装（核・外殻・MBT・BDD・PBT・ミューテーション）"
    e2e_channels: ["in-process"]
@srs-->
## 6. 検証ポリシー

検証対象の性質（`INV-*`・`SAF-*`・`EVC-*`・`ASM-*`・`C-*`・`AC-*`）は本書 `srs.md` から自動導出し、各検証の段（モデル検査・MBT・Lean 証明・BDD/E2E・PBT/ミューテーション）の実行結果は外付けアダプターが機械生成する `VerificationOutcome` JSON として `.verification/evidence/` 配下に記録する。
