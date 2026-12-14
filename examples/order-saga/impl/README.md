<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 集約の中核（Lean の仕様と 3 言語の実装）

[`../srs.md`](../srs.md) の 3 つの集約（注文・在庫・決済）を、Lean の実行できる仕様と、TypeScript・Go・Rust の純粋な関数（入出力も並行性もない中核）として書き、leanfran で両者を証明でつないだもの。結果、言語ごとの制約と回避策、仕様の判断は [`NOTES.md`](NOTES.md) にある。

| ディレクトリ | 内容 |
|---|---|
| `lean/` | 共通の Lake パッケージ `order-saga-aggregates`。`OrderSaga/<集約>.lean` が型・振る舞い・INV-* の述語、`OrderSaga/<集約>Proofs.lean` が不変条件の保存の証明。Lean の標準ライブラリだけを使う |
| `ts/` | TypeScript の中核（`src/`）、leanfran の証明義務の証明（`lean/Proofs/`）、単体テスト（`test/`） |
| `go/` | Go の中核（`order/`・`payment/`・`inventory/`）、証明（`lean/Proofs/`）、単体テスト（`*_test.go`。`leanfran_model_test.go` は leanfran が生成するランダムテスト） |
| `rust/` | Rust の中核（`src/`）、証明（`lean/Proofs/`）、Aeneas が翻訳しない標準ライブラリ関数のモデル（`lean/Proofs/External.lean`） |

各言語のディレクトリは `leanfran.toml` の `[[require]] path = "../lean"` で共通のパッケージを読む。`refines=` の先は「ホストの型を仕様の型に直して `OrderSaga.*` の関数を呼び、戻す」関数で、各ソースの `lean` ブロックにある。`leanfran.lock`・`leanfran.manifest.json`・生成されたファイル（TypeScript の `src/_lean/`、Go の `leanfran_*_gen.go`、Rust の `.leanfran/rust/cache/`）はコミットする。

## 実行環境

スパイク（[`../spike/lean-chain/NOTES.md`](../spike/lean-chain/NOTES.md)）と同じツールを使う。Lean v4.35.0（elan）、leanfran 0.16.0（`nix build 'github:conao3/lean-leanfran/v0.16.0#rust'` が leanfran・`cargo-leanfran`・Charon・Aeneas をまとめて作る）、Node.js 24、Go 1.26、Rust（安定版。Charon は自前の nightly で翻訳する）。`../spike/lean-chain/env.sh` で PATH を通せる。

Rust の検査は Aeneas と Mathlib を `lean/.lake/packages` から読む（`rust/leanfran.toml` の `packages-dir`）。最初の `leanfran --lang rust check` がこのディレクトリに Aeneas を取得し、`lake exe cache get` で Mathlib のビルド結果を取る。今回は、スパイクで取得・ビルド済みのパッケージ（`aeneas`・`mathlib`・`batteries`・`Qq`・`aesop`・`proofwidgets`・`importGraph`・`LeanSearchClient`・`plausible`・`Cli`）を `lean/.lake/packages` に複製して使った。何もない状態から取得・ビルドする手順は試しておらず、所要時間も測っていない。TypeScript と Go の検査は共通のパッケージだけを読み、数秒でビルドできる。

## 再現の手順

```sh
export SPIKE_TOOLS=...   # ../spike/lean-chain/NOTES.md のツールディレクトリ
source ../spike/lean-chain/env.sh

# 共通の仕様と、不変条件の保存の証明
(cd lean && lake build)

# TypeScript
(cd ts && npm ci && leanfran --lang typescript check --require proved && npm test)

# Go
(cd go && leanfran --lang go check --require proved && go test ./...)

# Rust（Charon と Aeneas で翻訳する）
(cd rust && leanfran --lang rust check --require proved && cargo test)

# check の終了コードは証明ファイルのビルド失敗を検出しないので、証明は別にビルドする
(cd ts/.leanfran/typescript/workspace && lake build Proofs.Payment Proofs.Order Proofs.Inventory)
(cd go/.leanfran/go/workspace && lake build Proofs.Payment Proofs.Order Proofs.Inventory)
(cd rust/.leanfran/rust/workspace && lake build Proofs.Payment Proofs.Order Proofs.Inventory)
```

`check` は、証明義務ごとに `<関数> [<ラベル>]: proved` を 1 行ずつ出す。ラベルは `refines` と、INV-* ごとの `inv_ord_001` などの `ensures`。
