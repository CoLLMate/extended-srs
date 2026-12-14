# Auto-generated from examples/order-saga/srs.md (do not edit by hand).
# Regenerate with: node examples/order-saga/bdd/scripts/generate-features.mjs

@UC-001
Feature: UC-001 商品を注文する
  顧客が 1 つの商品と数量を指定して注文する。システムは注文を受け付け、在庫の引き当て、クレジットの与信、
  注文の確定の順に進める。注文の確定と同時に売上を確定する。在庫が足りなければ不成立にし、
  与信に失敗したら引き当てを戻して不成立にする。与信の結果が不明なら決済の状態を問い合わせて定める。
  各段階で、キャンセル要求（UC-002）が記録されていれば補償に切り替える。
  関連する集約は注文（Order）、在庫（Inventory）、決済（Payment）。

  @AC-UC001-01
  Scenario: 正常な注文
    Given SKU-A の在庫数が 3、引き当て済みの数量が 0
    When 顧客が注文 O1 で SKU-A を 2 個注文する
    And 決済代行サービスが与信に成功する
    Then O1 は CONFIRMED になる
    And SKU-A の引当記録 O1 は HELD、数量 2
    And O1 の決済は CAPTURED、captureCount は 1

  @AC-UC001-02
  Scenario: 同時の注文が最後の在庫を取り合う
    Given SKU-A の在庫数が 1、引き当て済みの数量が 0
    When 注文 O1 と O2 が、それぞれ SKU-A を 1 個ずつ同時に注文する
    Then O1 と O2 のうち一方だけが引き当てに成功する
    And もう一方は FAILED（failureReason = OUT_OF_STOCK）になり、決済は作られない
    And SKU-A の HELD の数量の合計は 1 を超えない（INV-INV-001）

  @AC-UC001-03
  Scenario: 与信失敗
    Given SKU-A の在庫数が 3、引き当て済みの数量が 0
    When 顧客が注文 O1 で SKU-A を 2 個注文する
    And 決済代行サービスが与信を断る
    Then O1 は FAILED（failureReason = AUTHORIZATION_DECLINED）になる
    And SKU-A の引当記録 O1 は RELEASED、引き当て済みの数量は 0 に戻る
    And O1 の決済は DECLINED、captureCount は 0

  @AC-UC001-04
  Scenario: 与信の結果不明を問い合わせで解決する
    Given SKU-A の在庫数が 3
    And 決済代行サービスは O1 の与信に成功しているが、応答がタイムアウトする
    When 顧客が注文 O1 で SKU-A を 1 個注文する
    Then O1 の決済は AUTH_UNKNOWN になり、システムは決済の状態を問い合わせる
    And 問い合わせで AUTHORIZED に定まり、O1 は CONFIRMED になる
    And 結果不明の間、SKU-A の引当記録 O1 は HELD のまま戻されない（SAF-003）

  @AC-UC001-05
  Scenario: 重複した注文と重複した与信の結果
    Given 注文 O1 が CONFIRMED で、決済は CAPTURED
    When 注文 O1 の注文コマンドが再送される
    And O1 の与信成功の通知が重複して届く
    Then 新しい注文・引当記録・決済は作られない
    And O1 の決済の captureCount は 1 のまま（SAF-001）
