# Given-When-Then 受け入れテスト（BDD）パイプライン

`examples/order-saga/srs.md` の `UC-001`（5 件）と `UC-002`（7 件）に書かれた全 12 件の `acceptance_criteria` を正本とし、Gherkin の `.feature` ファイルを自動生成して 3 言語（TypeScript / Go / Rust）の実外殻と Lean 証明済みの核に対して実行するディレクトリです。

## 構成

```text
srs.md (UC-001: 5 件, UC-002: 7 件 = 12 シナリオ)
  ├── scripts/generate-features.mjs ──▶ features/uc-001.feature, features/uc-002.feature
  │     ├── ts/   (Cucumber.js 13.3.0) ──▶ mbt/ts/shell.ts + impl/ts/
  │     ├── go/   (Godog v0.15.1)      ──▶ mbt/go/shell/   + impl/go/
  │     └── rust/ (cucumber-rs 0.21)   ──▶ mbt/rust/       + impl/rust/
  └── ../quint/order_saga_test.qnt     ──▶ quint test（12/12 シナリオ到達性 + 補助 3 件 = 15 件）
```

## 実行手順

```sh
cd examples/order-saga/bdd

# 1. srs.md から .feature を生成し、差分がないことを確認する
npm run generate
npm run check

# 2. 3 言語で同じ 12 シナリオを実行する
npm run test:ts
npm run test:go
npm run test:rust

# 3. 負の対照（Confirm 配送を欠落させた外殻で 4 シナリオ失敗を検出する）
npm run test:ts:negative
```

## 検証層との接続

`adapters/bdd-e2e` の `generate-features` は、同じ SRS の受け入れ条件から `.feature` を生成する。利用先で `runE2ESuite` に実装ドライバーと期待値を渡すと、実行結果と否定対照を MCP へ登録できる。上の `test:ts`・`test:go`・`test:rust` は、このサンプルの各言語ランナーを直接実行するコマンドである。[外付け BDD / E2E アダプター](../../../adapters/bdd-e2e/README.md)
