# 注文サーガ外殻のミューテーションテスト

Lean 証明の外側に残る 3 言語の作用外殻（`mbt/ts/shell.ts`、`mbt/go/shell/shell.go`、`mbt/rust/src/lib.rs`）に対し、既存の MBT（350 トレース）と BDD（12 シナリオ）がどこまでバグを検出できるかを実測する。

## 前提

- Node.js 24、`go`、`cargo` が入っていること
- `examples/order-saga/impl/ts`、`examples/order-saga/mbt`、`examples/order-saga/bdd`、`examples/order-saga/mutation` で `npm ci` 済みであること
- `examples/order-saga/mbt` で `npm run traces` によりトレースが生成済みであること
- Go: `gremlins`（`go install github.com/go-gremlins/gremlins/cmd/gremlins@latest`）
- Rust: `cargo-mutants`（`cargo install --locked cargo-mutants`）

## 実行コマンド

### TypeScript（StrykerJS: MBT + BDD）

`examples/order-saga/` から実行する。各ミュータントに対して `bdd/ts`（12 シナリオ）と `mbt/ts`（350 トレース）の両方を走らせる。

```bash
cd examples/order-saga
./mutation/node_modules/.bin/stryker run mutation/stryker.config.mjs
```

### Go（gremlins: MBT）

```bash
cd examples/order-saga/mutation
./run-go.sh
```

`run-go.sh` は `mbt/go` モジュール内で `--invert-logical --invert-assignments --invert-loopctrl --remove-self-assignments` を有効にして `gremlins unleash ./shell/...` を実行する。`bdd/go` は別 Go モジュール（`replace` 参照）のため `gremlins` の単一モジュール実行には含まれない。

### Rust（cargo-mutants: MBT）

```bash
cd examples/order-saga/mutation
./run-rust.sh
```

`run-rust.sh` は `mbt/node_modules/.bin`（quint 0.35.0）を `PATH` の先頭に追加し、`mbt/rust` で `cargo-mutants mutants --in-place` を実行する。

## 結果と分析

ベースラインの実測スコア、生き残ったミュータントの全件分類（実ギャップと等価ミュータント）、次の PBT で狙う対象は [NOTES.md](NOTES.md) にまとめた。
