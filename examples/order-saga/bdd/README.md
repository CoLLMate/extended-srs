# Given-When-Then 受け入れテスト（BDD）パイプライン

`examples/order-saga/srs.md` の `UC-001`（5 件）と `UC-002`（7 件）に書かれた全 12 件の `acceptance_criteria` を正本とし、Gherkin の `.feature` ファイルを自動生成して 3 言語（TypeScript / Go / Rust）の実外殻と Lean 証明済みの核に対して実行するディレクトリです。

## 構成

```text
examples/order-saga/
  ├── srs.md                       UC-001 の 5 件と UC-002 の 7 件
  ├── bdd/
  │   ├── scripts/generate-features.mjs
  │   ├── features/                uc-001.feature, uc-002.feature
  │   ├── ts/                      Cucumber.js 13.3.0
  │   ├── go/                      Godog v0.15.1
  │   └── rust/                    cucumber-rs 0.21
  ├── mbt/                         各言語の外殻
  ├── impl/                        各言語の集約実装
  └── quint/order_saga_test.qnt    受入条件 12 件を含む Quint テスト 15 件
```

## 実行手順

Node.js 24 を使い、リポジトリのルートから実行します。[生成スクリプト](scripts/generate-features.mjs) は [注文サーガの仕様](../srs.md) を読みます。TypeScript の [ステップ定義](ts/steps.ts) は [外殻](../mbt/ts/shell.ts) を通して [集約実装](../impl/ts/) を呼ぶため、実装側にも依存パッケージが必要です。Go と Rust のテストにはそれぞれのツールチェーンを用意します。

```sh
cd examples/order-saga/bdd
npm ci --include=dev
npm --prefix ../impl/ts ci

# 1. 配布された .feature と ../srs.md が一致することを確認する
npm run check

# 2. 3 言語で同じ 12 シナリオを実行する
npm run test:ts
npm run test:go
npm run test:rust

# 3. 負の対照。ステップ定義で Confirm の配送を止めると 4 シナリオが失敗し、終了コードは非ゼロになる
npm run test:ts:negative
```

受入条件を変更したときは、`bdd/` で `npm run generate` を実行し、`features/` の差分を確認してから `npm run check` を再実行します。

## 検証層との接続

`adapters/bdd-e2e` の `generate-features` は、同じ SRS の受け入れ条件から `.feature` を生成する。利用先で `runE2ESuite` に実装ドライバーと期待値を渡すと、実行結果と否定対照を MCP へ登録できる。上の `test:ts`・`test:go`・`test:rust` は、このサンプルの各言語ランナーを直接実行するコマンドである。[外付け BDD / E2E アダプター](../../../adapters/bdd-e2e/README.md)
