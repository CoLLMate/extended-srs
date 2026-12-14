# Extended SRS Quint Adapter

SRS の `formal_models` と検証方針から検査計画を導き、Quint を実行して `VerificationOutcome` JSON を出力します。

## 準備と CLI

[共通の準備](../README.md)で core をビルドした後、Extended SRS のルートで実行します。Quint 0.35.0 はアダプターの実行時依存に含まれます。

```sh
npm --prefix adapters/quint ci --omit=dev
srs="$PWD/examples/order-saga/srs.md"
npm --prefix adapters/quint run cli -- plan "$srs"
npm --prefix adapters/quint run cli -- check-syntax "$srs"
```

`plan` は検査対象、TLA+ の `.cfg` 相当の設定、定義から SRS ID への逆引き表を表示します。`check-syntax` は `formalizes[].as` と定義の種類を照合します。SRS の各条件が式に反映されたかは、MCP の `inspect_formal_traceability` で原文と比較します。

自分の SRS には `manifest.verification_evidence_dir` を設定します。複数のモジュールを含むモデルには、`formal_models[]` の `x-quint.main` に定数を具体化したモジュール名を指定します。

```sh
npm --prefix adapters/quint run cli -- run /absolute/path/to/srs.md
```

`run` は型検査・テスト・不変条件ごとのサンプリングを順に実行し、証拠の保存先 `evidencePath`、反例、実行エラーを返します。この経路で時相性質は `not_run` になります。[TLC / Apalache による検査](../../examples/order-saga/quint/README.md)

## 否定対照を含む実行

[`runQuintAdapter`](src/index.ts) の `negativeControls` に、壊したモデルと違反すべき `ref`・`invariant` を渡します。意図した違反の検出は `control: true`・`result: "failed"`、設定やコンパイルのエラーは `error` です。[正常版と否定対照を実行して MCP に登録する例](../../examples/order-saga/quint/README.md#quint-の結果を-mcp-に登録する)
