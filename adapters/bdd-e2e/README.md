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
