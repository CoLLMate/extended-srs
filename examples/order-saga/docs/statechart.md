<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 注文サーガの状態遷移図（TLC 検証済み）

単一注文モデル（注文 1 件、SKU 1 種類、在庫 1、数量 1）を `statechart-qnt` で TLC 検証し、正常モデルと障害再現モデル（B1）の状態遷移図を生成した。正常モデルは 80 状態・123 遷移で 22 個の不変条件とデッドロック不在をすべて満たし（終了コード 0）、B1 モデルは 104 状態・175 遷移の中で最短 7 ステップの `SAF_003` 違反経路を検出した（終了コード 1）。

## 正常モデルの状態遷移図

正常モデル（[order_saga_statechart.qnt](../quint/order_saga_statechart.qnt)）は、注文の受付から在庫引当、決済与信、注文確定・売上確定、またはキャンセル・失敗時の補償処理までの全到達状態を TLC で網羅している。状態図では、運用者から見た 13 状態・22 本の矢印に集約して表示している（同一状態内にとどまる 65 遷移は省略）。

![正常モデルの状態遷移図](statechart/clean/chart.svg)

| 項目 | 値 |
| --- | --- |
| 対象仕様 | `examples/order-saga/quint/order_saga_statechart.qnt` |
| ビュー定義 | `examples/order-saga/docs/statechart/order-saga-view.mjs` |
| 終了コード | `0`（全ルール成立） |
| TLC 到達状態数 / 遷移数 | 80 状態 / 123 遷移 |
| 図の状態数 / 矢印数 | 13 状態 / 22 矢印 |
| 検証したルール（22 件） | `SAF_001`〜`SAF_004`, `EVC_001_quiescent`〜`EVC_004_quiescent`, `INV_ORD_001`〜`INV_ORD_009`, `INV_INV_001`, `INV_INV_003`, `INV_PAY_002`, `INV_PAY_003`, `NoDeadlock` |

### 正常モデルの Mermaid ソース

```mermaid
---
title: "注文サーガ 状態遷移図 - 単一注文モデル"
---
stateDiagram-v2
  state "Legend" as legend {
    lg0: 進行中
    lg1: 結果不明
    lg2: 補償中
    lg3: 確定
    lg4: 終了
  }
  class lg0 blue
  class lg1 yellow
  class lg2 orange
  class lg3 teal
  class lg4 purple
  s0: 注文前
  s1: 在庫引当中
  s2: 在庫引当中 / 取消受付済み
  s3: 与信処理中
  s4: 補償中 / 在庫戻し待ち
  s5: 与信処理中 / 取消受付済み
  s6: 与信結果不明 / 照会待ち
  s7: キャンセル完了
  s8: 与信承認済み / 確定待ち
  s9: 注文確定 / 売上確定待ち
  s10: 補償中 / 与信取消待ち
  s11: 注文失敗
  s12: 注文確定 / 売上確定済み
  [*] --> s0
  s0 --> s1: 注文を送信
  s1 --> s2: キャンセルを要求
  s1 --> s3: 在庫確保を記録
  s2 --> s4: 在庫確保を記録
  s3 --> s5: キャンセルを要求
  s3 --> s6: 与信がタイムアウト or 結果不明を記録
  s5 --> s6: 与信がタイムアウト or 結果不明を記録
  s4 --> s7: 在庫戻しを記録
  s6 --> s3: 決済基盤へ照会
  s3 --> s8: 与信承認を記録
  s3 --> s4: 与信拒否を記録
  s6 --> s5: 決済基盤へ照会
  s8 --> s9: 注文を確定
  s8 --> s10: キャンセルを要求
  s5 --> s10: 与信承認を記録
  s5 --> s4: 与信拒否を記録
  s6 --> s8: 与信承認を記録
  s4 --> s11: 在庫戻しを記録
  s6 --> s4: 与信拒否を記録
  s6 --> s10: 与信承認を記録
  s9 --> s12: 売上確定を記録
  s10 --> s4: 与信取消を記録
  class s0 purple
  class s1 blue
  class s2 blue
  class s3 blue
  class s4 orange
  class s5 blue
  class s6 yellow
  class s7 purple
  class s8 blue
  class s9 teal
  class s10 orange
  class s11 purple
  class s12 teal
```

## 障害再現モデル（B1）の最短違反経路

B1 モデル（[order_saga_b1_statechart.qnt](../quint/order_saga_b1_statechart.qnt)）は、決済与信がタイムアウトして結果不明になったときに、与信拒否と誤判定して在庫戻しへ進む不具合を再現している。図中では、違反が起きる状態が赤枠（`breaks`）、そこに至る最短経路が青枠（`bugPath`）で示される。

![障害再現モデル B1 の状態遷移図](statechart/bug-b1/chart.svg)

| 項目 | 値 |
| --- | --- |
| 対象仕様 | `examples/order-saga/quint/order_saga_b1_statechart.qnt` |
| 終了コード | `1`（ルール違反を検出） |
| TLC 到達状態数 / 遷移数 | 104 状態 / 175 遷移 |
| 図の状態数 / 矢印数 | 15 状態 / 31 矢印 |
| 違反したルール | `SAF_003`, `SAF_004`, `EVC_002_quiescent` |

### 検出された最短違反経路

- **`SAF_003`（与信が有効または結果不明の間は在庫を確保したままにする）**: 状態「在庫戻し済み - 与信結果不明のまま補償中」で違反（7 ステップ）
  0. 注文前
  1. 注文を送信: 在庫引当中
  2. 在庫を引当: 在庫引当中
  3. 在庫確保を記録: 与信処理中
  4. 与信を開始: 与信処理中
  5. 与信がタイムアウト: 与信結果不明 / 照会待ち
  6. 結果不明を拒否と誤判定 B1: 補償中 / 在庫戻し待ち
  7. 在庫を戻す: 在庫戻し済み - 与信結果不明のまま補償中
- **`SAF_004`（キャンセル完了・注文失敗の注文に在庫引当と有効な与信を残さない）**: 状態「在庫戻し済み - 与信結果不明のまま終了」で違反（8 ステップ、上記 7 ステップの直後に「在庫戻しを記録」）
- **`EVC_002_quiescent`（キャンセル要求された注文は静止時にキャンセル完了となり在庫・与信が残らない）**: 状態「在庫戻し済み - 与信結果不明のまま終了」で違反（11 ステップ、詳細は [bug-b1/report.md](statechart/bug-b1/report.md) を参照）

## 単一注文モデルが省略している点とビューの扱い

### モデルが省略している範囲

- **複数注文の在庫競合**: 単一注文（注文 1 件、在庫 1、数量 1）に絞っているため、複数注文による在庫不足（`OutOfStock`）や競合の検証は含まない。複数注文の検証は [order_saga.qnt](../quint/order_saga.qnt) の `order_saga_verify` / `order_saga_run` で行っている。
- **時相論理式（Liveness）**: `statechart-qnt` は状態不変条件と `NoDeadlock` を検査する。弱公平性のもとでの時相論理式 `EVC_001`〜`EVC_004` は、静止状態での等価な不変条件 `EVC_001_quiescent`〜`EVC_004_quiescent` に置き換えて検証している。
- **金額・外部ネットワークの細部**: 金額計算や通信遅延の具体値は抽象化している。
- **自己完結モジュールとして切り出した理由**: `statechart-qnt` はインポート先モジュールの `const` 宣言も未解決定数として扱うため、元の `order_saga.qnt` を変更せずに済むよう、単一注文インスタンスを定数なしの自己完結モジュールとして記述した。

### ビュー（`--view`）による集約と省略

- `order-saga-view.mjs` の `step()` で `null` を返して非表示にしたステップはない（全アクションに日本語ラベルを付与している）。
- 一方、`state()` による状態集約の結果、同一の表示状態内にとどまる内部遷移（在庫サービス側の引当実行、決済基盤の内部判定、静止ステップ `Done` など）は図の矢印から自動的に省かれる（正常モデルで 65 遷移、B1 モデルで 82 遷移）。

## 再生成コマンド

ツール本体（`yuk1ty/skills` と `pele@1.9.0`）はリポジトリ外のディレクトリ（例: `/tmp/statechart-qnt-tools`）に配置し、[Quint アダプターの準備](../../../adapters/quint/README.md)で Quint 0.35.0 を入れ、Java 21 以降と `timeout` を `PATH` に用意する。TLC はツールの `mise` セットアップを使うか、`TLA2TOOLS` に `tla2tools.jar` のパスを指定する。モデルごとに新しい `--out` ディレクトリを指定し、次の 2 件を順に実行する。

```sh
export QUINT="$PWD/adapters/quint/node_modules/@informalsystems/quint/dist/src/cli.js"
export QUINT_JAVA="$(command -v java)"

# 正常モデル（終了コード 0）
timeout 300 \
  /tmp/statechart-qnt-tools/skills/skills/statechart-qnt/scripts/statechart \
  examples/order-saga/quint/order_saga_statechart.qnt \
  --view examples/order-saga/docs/statechart/order-saga-view.mjs \
  --out /tmp/statechart-qnt-tools/out-clean

# 障害再現モデル B1（終了コード 1）
timeout 300 \
  /tmp/statechart-qnt-tools/skills/skills/statechart-qnt/scripts/statechart \
  examples/order-saga/quint/order_saga_b1_statechart.qnt \
  --view examples/order-saga/docs/statechart/order-saga-view.mjs \
  --out /tmp/statechart-qnt-tools/out-b1
```
