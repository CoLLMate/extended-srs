# Extended SRS External BDD / E2E Adapter

`extended-srs-core` および `mcp-server` へ Playwright / Cucumber 等のテストランナー依存を持ち込まずに、`srs.md` の受け入れ条件（`acceptance_criteria[].id`）から Gherkin（`.feature`）生成・経路区別付き E2E 実行・複数実装ターゲット等価性比較・`VerificationOutcome` JSON 出力を行う外付けアダプター。

## 受け入れ条件から Gherkin を生成する

[共通の準備](../README.md)を済ませて、Extended SRS のルートで実行します。Node.js 24 とアダプターの依存で `.feature` を生成できます。

```sh
npm --prefix adapters/bdd-e2e ci --omit=dev
out_dir="$(mktemp -d)"
npm --prefix adapters/bdd-e2e run cli -- generate-features --srs "$PWD/examples/order-saga/srs.md" --out "$out_dir"
```

生成したファイルには受け入れ条件の ID と Given / When / Then が入ります。ステップを実装して実行する例は[注文サーガの BDD](../../examples/order-saga/bdd/README.md)にあります。

## 実装に対して検証する

1. 利用先で `E2EAdapterContract` の `setupScenario`・`executeAction`・`observeResult`・`teardownScenario` を実装します。ブラウザー操作には Playwright 等、API の操作には利用先の HTTP クライアントを使えます。`observeResult` は実際に観測した `channelVerified` と応答・永続状態を返します。[ドライバー契約](src/types.ts)
2. `runE2ESuite` に `adapter`、検証する `channel`（`ui` / `api` / `in-process`）、シナリオ、期待値を検査する `assertScenario`、対象成果物の `artifactHashes` を渡します。結果は `outcome` に入ります。複数実装の観測結果は `compareTargetsEquivalence` で比較できます。[実行 API](src/runner.ts)
3. 壊した実装に対して同じシナリオを `control: true` で実行し、対象の受け入れ条件が `failed` になることを確認します。得られた `outcome` を MCP の `record_verification` に渡します。UI を指定して API の結果を返した場合も経路の不一致として検出します。[注文サーガの否定対照](../../examples/order-saga/bdd/README.md)

## 判定結果の読み方

- 期待値と異なる結果を観測したときは、`assertScenario` から `{ passed: false }` を返します。ランナーは期待値の不一致と実行経路の不一致を `failed` として記録します。core は、否定対照の証拠が最新で `failed` の場合に限り、欠陥を検出できたと判定します。
- `setupScenario`、`executeAction`、`observeResult`、`assertScenario` が例外を投げると、ランナーは `control` の値を保って `error` を記録し、`teardownScenario` を呼び出します。`error` の否定対照は不合格です。
- `compareTargetsEquivalence` は両対象に観測があり、それぞれの `channelVerified` が指定した `channel` と一致し、かつ `statusCode` と `persistedRecord` が等しいときに等価と判定します。たとえば UI 指定で両方とも API を使った場合は、`differences` に対象ごとの要求経路と実測経路が残ります。

旧版のランナーは実行中の例外も `failed` として記録していました。保存済みの証拠は自動で更新されません。例外が起きた可能性のある否定対照は再実行し、`record_verification` で結果を更新してください。
