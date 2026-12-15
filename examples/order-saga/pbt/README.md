# 注文サーガの Property-Based Testing（PBT）

Lean 証明の外側に残る 3 言語の作用外殻（`mbt/ts/shell.ts`、`mbt/go/shell/shell.go`、`mbt/rust/src/lib.rs`）と 6 種の Domain Primitive（`OrderId` / `CustomerId` / `Sku` / `PaymentId` / `Quantity` / `Money`）を対象に、ランダム入力とランダム操作列で不変条件と安全性を検証する。

ミューテーションテストのベースライン計測（`mutation/NOTES.md`）で露出した 3 つの実ギャップ（`FakeGateway.decide` の順序外・重複ガード、外殻境界の不正 DP・未知エンティティ、Quint モデルが抽象化していた `quantity * UNIT_PRICE` の金額計算）を直接塞ぐとともに、ランダム操作列に対する `SAF-001〜004` と集約不変条件を検証する。

## テストファイルとツール

| 言語 | ライブラリ | テストファイル | 検証プロパティ数 |
| --- | --- | --- | ---: |
| TypeScript | `fast-check` | `mbt/ts/test/pbt.test.ts` | 9 |
| Go | `pgregory.net/rapid` | `mbt/go/shell/pbt_test.go` | 5 |
| Rust | `proptest` | `mbt/rust/tests/pbt.rs` | 5 |

各テストは `mbt/` の標準テストスイートに組み込まれているため、StrykerJS・`gremlins`・`cargo-mutants` の実行時にも自動的に走る。

## 検証している 5 つのプロパティ群

1. **Domain Primitive の境界**: 文字列系 DP（`OrderId`, `CustomerId`, `Sku`, `PaymentId`）が空文字を拒否し非空文字列を保持すること、`Quantity` が 0 以下を拒否し 1 以上を保持すること、`Money` が負数を拒否し 0 以上を保持すること。
2. **`FakeGateway` の順序外・重複決定ガード**: `submit` 前の `decide` を必ず拒否し、一度確定した決定を後続の `decide` で上書きしないこと。
3. **外殻境界の不正入力と未知エンティティ**: 空文字 SKU での初期化失敗、未知 ID・重複 ID・不正 DP での `placeOrder` / `cancelOrder` / `deliver` が状態を壊さないこと。
4. **金額計算と `INV-ORD-001` / `INV-PAY-001`**: 任意の正の数量に対し `order.amount == quantity * UNIT_PRICE` が成り立ち、`Authorize` 配送後の `payment.amount` にも同額が引き継がれること。
5. **ランダム操作列の安全性（`SAF-001〜004`）**: 注文作成・キャンセル・メッセージ配送・ゲートウェイ応答／タイムアウト／照会・再送の任意列で、売り越し禁止（`SAF-001`）、確定注文の裏付け（`SAF-002`）、ゲートウェイ決定との整合（`SAF-003`）、取消・不成立時の売上確定禁止（`SAF-004`）が毎ステップ成り立つこと。

## 実行コマンド

Node.js 24 を使い、リポジトリのルートから実行する。テストは [mbt/](../mbt/) にあり、[TypeScript のテスト](../mbt/ts/test/pbt.test.ts) は `fast-check` と [集約実装](../impl/ts/) の `leanfran` を使う。Go と Rust のテストにはそれぞれのツールチェーンが必要になる。

```bash
cd examples/order-saga/mbt
npm ci --include=dev
npm --prefix ../impl/ts ci

# TypeScript (fast-check)
npm run pbt:ts

# Go (pgregory.net/rapid)
npm run pbt:go

# Rust (proptest)
npm run pbt:rust

# 負の対照。金額の期待値を quantity + UNIT_PRICE に切り替える
npm run pbt:ts:negative
```

この対照では実装の乗算を維持し、テスト側の期待値だけを変える。数量 1、単価 100 のとき、実測値 100 と期待値 101 が一致せず、最小反例 `[1]` を表示して非ゼロで終了する。ここで確認できるのは、金額の不一致でテストが失敗することまでである。実装に変更を加えて検出力を測る手順は [ミューテーションテスト](../mutation/README.md) を参照する。
