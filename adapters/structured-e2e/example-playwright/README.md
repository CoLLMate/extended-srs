<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 在庫 Web アプリを Playwright で検証する

Chromium の画面で商品を 3 個入庫し、2 個引き当て、在庫表示を読み取る。このディレクトリが SRS ルートで、[srs.md](srs.md) に対象 `stock-ui` と経路 `ui` を宣言している。

- `manifest.files` は [受入条件](acceptance.md) を読み込む。
- `verification-policy.e2e.suites` は [シナリオ索引](index.json) と [操作・観測の辞書](operations.json) を指定する。
- 索引は [実行手順](cases.json) と [空在庫の前提](empty.json) を参照する。

## MCP で受入条件を照合する

MCP の `EXTENDED_SRS_ROOT` にこのディレクトリの絶対パスを指定する。`validate_extended_srs` の後、`inspect_e2e_traceability` を `{"suite_id":"reservations","ref":"AC-UC001-01"}` で呼ぶ。アプリを起動せずに次の対応を確認できる。

| [受入条件](acceptance.md) | [ケースの手順](cases.json) |
| --- | --- |
| 空の在庫に 3 個追加 | `setup` の `empty` と `create.input.count` が 3 |
| 2 個引き当てる | `reserve` が `create.key` の商品を 2 個引き当てる |
| 引当前は 3 個、引当後は 1 個 | `before` と `after` が同じ商品を観測し、期待値は順に 3 と 1 |

`receipt` では操作の戻り値も検査する。受入条件で求める在庫表示の確認は `before` と `after` が担う。追加の検査に根拠があるかもレビューする。`{}` で全件を取得すると、索引の `ref` で対応付けた `AC-UC001-02` も確認できる。`matched` はテストの合否を示さない。

## 実行

Node.js 24 でリポジトリのルートから実行する。Playwright はこのサンプルにのみインストールする。

```sh
npm --prefix extended-srs-core ci --include=dev
npm --prefix extended-srs-core run build
npm --prefix adapters/bdd-e2e ci --omit=dev
npm --prefix adapters/structured-e2e ci --omit=dev

sample=adapters/structured-e2e/example-playwright
npm --prefix adapters/structured-e2e run cli -- check --srs "$PWD/$sample/srs.md" --suite reservations
npm --prefix "$sample" ci --include=dev
npm --prefix "$sample" run browser
npm --prefix "$sample" test
```

ブラウザーの動きを見るには `npm --prefix "$sample" test -- --headed` を使う。アプリを手で操作するには `npm --prefix "$sample" start` を実行して表示された URL を開く。サーバーは 127.0.0.1 の空きポートにだけ待ち受け、Ctrl+C で終了する。在庫は各ページのメモリーに保持し、再読み込みすると空になる。

## 操作と観測

ブラウザーを起動する前に `check` で仕様と実行定義の 6 ファイルを検査できる。[起動スクリプト](run.mjs) は [構造化 E2E アダプター](../src/index.ts) の `loadStructuredSuite` でこの [srs.md](srs.md) から `reservations` を読み込む。`runStructuredSuite` に `channel: 'ui'` と Playwright のドライバーを渡し、受入条件ごとにブラウザーコンテキストを作成・破棄する。

[ドライバー](driver.mjs) は商品コードと数量を入力してボタンを押し、入出庫履歴の最新行から商品コードと引当数を読む。照会では商品コードと引当可能数を画面から読み取る。アプリ内部の変数や API にアクセスしない。期待値との比較はアダプターが行う。

| 実行 | 画面で起きること | アダプターの結果 |
| --- | --- | --- |
| `normal` | 3 個から 1 個に減り、別の受入条件で未登録商品は 0 個 | `passed` が 2 件 |
| `after` | [引当数を引き忘れる](faults/after.mjs) ため引当後も 3 個 | 指定した `after` だけが不一致で `failed` |
| `missing` | [未登録商品を 1 個と表示する](faults/missing.mjs) | 指定した `missing-stock` だけが不一致で `failed` |
| `precondition` | 同じ未登録商品の欠陥で、入庫前の空在庫の確認に失敗する | 本体を実行せず `not_run` |

否定対照はブラウザーに配信する [残数計算](web/available.mjs) だけを差し替える。通常実行の成功、狙った 2 件の欠陥の検出、前提失敗の区別がすべて成立するとテストが成功する。

## 証拠を見る

実行ごとに `.verification/playwright/stock-ui-...` を作り、`runs/` に証拠、`traces/` に手順別の記録、`screenshots/` に観測時の PNG を保存する。端末の `Results` 行で保存先を確認できる。`--out <親ディレクトリ>` で変更できるのは結果の保存先だけで、仕様とアプリは常にこのディレクトリから読む。

MCP の `EXTENDED_SRS_ROOT` にこのディレクトリの絶対パス（上の例では `$PWD/$sample`）を指定し、`validate_extended_srs` を実行する。既定の保存先では、`record_verification` の `file_path` に次の 3 件を順に指定する。`<実行ID>` は `Results` 行の `stock-ui-` に続く文字列に置き換える。

```text
.verification/playwright/stock-ui-<実行ID>/runs/normal.json
.verification/playwright/stock-ui-<実行ID>/runs/after.json
.verification/playwright/stock-ui-<実行ID>/runs/missing.json
```

`get_verification_coverage` と `get_verification_gaps` で受入条件 2 件、否定対照 2 件、未検証 0 件を確認する。`diagnostics/precondition.json` は前提失敗を確認するための記録で、欠陥検出の成功証拠から除く。
