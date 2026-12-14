# Auto-generated from examples/order-saga/srs.md (do not edit by hand).
# Regenerate with: node examples/order-saga/bdd/scripts/generate-features.mjs

@UC-002
Feature: UC-002 注文をキャンセルする
  顧客が確定前の注文のキャンセルを求める。システムはキャンセルのコマンドを保留せず、
  キャンセル要求を注文の集約に記録して、すぐに受付か拒否かを応答する。補償は、記録した要求をもとに
  UC-001 の処理が、その時点の段階に応じて行う。確定後のキャンセル要求は拒否する。

  @AC-UC002-01
  Scenario: 与信の前のキャンセル
    Given 注文 O1 が RESERVING で、引き当ての結果はまだ届いていない
    When 顧客が O1 のキャンセルを求める
    And その後、引き当ての結果（HELD）が届く
    Then キャンセルは受け付けられ、O1 の cancelRequested は true になる
    And 与信は依頼されない
    And SKU の引当記録 O1 は RELEASED になり、O1 は CANCELLED になる

  @AC-UC002-02
  Scenario: 与信の結果待ちのキャンセル（与信成功）
    Given 注文 O1 が AUTHORIZING で、与信の結果はまだ届いていない
    When 顧客が O1 のキャンセルを求める
    And その後、与信成功の結果が届く
    Then O1 の決済は VOIDED になり、その後に引当記録 O1 が RELEASED になる
    And O1 は CANCELLED になり、決済の captureCount は 0

  @AC-UC002-03
  Scenario: 与信の結果待ちのキャンセル（与信失敗）
    Given 注文 O1 が AUTHORIZING で、与信の結果はまだ届いていない
    When 顧客が O1 のキャンセルを求める
    And その後、与信失敗の結果が届く
    Then 引当記録 O1 が RELEASED になる
    And O1 は CANCELLED になる（FAILED ではない）

  @AC-UC002-04
  Scenario: 与信の結果不明の間のキャンセル
    Given 注文 O1 の決済が AUTH_UNKNOWN で、問い合わせ中
    When 顧客が O1 のキャンセルを求める
    Then キャンセルは受け付けられる
    And 問い合わせで結果が定まるまで、引当記録 O1 は HELD のまま
    And 結果が定まった後、成功なら与信の取消と引き当ての戻し、失敗なら引き当ての戻しを行い、O1 は CANCELLED になる

  @AC-UC002-05
  Scenario: 与信の後、確定の前のキャンセル
    Given 注文 O1 が AUTHORIZED で、確定の操作はまだ行われていない
    When 顧客が O1 のキャンセルを求める
    Then O1 は記録と同じ操作で COMPENSATING に移り、その後の確定の操作は成功しない
    And O1 の決済は VOIDED、その後に引当記録 O1 は RELEASED になり、O1 は CANCELLED になる

  @AC-UC002-06
  Scenario: 確定後のキャンセル
    Given 注文 O1 が CONFIRMED
    When 顧客が O1 のキャンセルを求める
    Then キャンセルは拒否される
    And O1 は CONFIRMED のままで、cancelRequested は false のまま

  @AC-UC002-07
  Scenario: 重複したキャンセル要求
    Given 注文 O1 の cancelRequested が true で、補償中
    When O1 のキャンセル要求が再送される
    Then 受付済みと応答し、注文の状態は変わらない
    And 与信の取消と引き当ての戻しは、それぞれ 1 回分しか効かない
