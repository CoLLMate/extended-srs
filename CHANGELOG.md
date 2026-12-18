# Changelog

## [v1.2.1] - 2026-12-17

### セキュリティ

`extended-srs-core` の開発依存である Vite を 8.3.5 から 8.3.7 に更新しました。Vite の開発サーバーをネットワークに公開した場合に、第三者がリモートからコードを実行できる脆弱性（[CVE-2026-140097](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7)）に対応しています。

ソースから開発・テストする場合は、v1.2.1 に更新後、リポジトリのルートで `npm --prefix extended-srs-core ci` を実行してください。Vite は MCP サーバーの実行時依存に含まれません。既存の SRS や MCP の設定を変更する必要はありません。

## [v1.2.0] - 2026-12-15

### 構造化 E2E アダプター

- 受入条件の ID と実行シナリオを結び付け、前提の準備、操作、途中の観測、期待値との比較を手順ごとに定義できます。観測ドライバーが返す実測値をアダプターが比較します。
- [同一プロセスでの実行例](https://github.com/CoLLMate/extended-srs/tree/v1.2.0/adapters/structured-e2e/example-in-process) と [Playwright で在庫管理アプリを操作する例](https://github.com/CoLLMate/extended-srs/tree/v1.2.0/adapters/structured-e2e/example-playwright) を追加しました。それぞれに独立した仕様、受入条件、シナリオがあります。

### MCP での照合とレビュー

- `inspect_e2e_traceability` で、受入条件の Given・When・Then と、対応する前提、操作、観測、期待値を並べて確認できます。`matched` は ID の対応を示します。条件の意味や境界値の一致はレビューで確認してください。
- 構造化 E2E の定義がレビュー中に変わると、承認前の再照合で変更を検出します。定義を変更した場合は、対象のスイートを再実行し、最新の結果でレビューしてください。

### BDD / E2E の修正

- 前提の準備や実行中に例外が起きた場合は `error` を記録し、否定対照を不合格とします。保存済みの証拠は自動更新されません。旧版で例外が起きた可能性のある否定対照は再実行し、`record_verification` で結果を更新してください。
- 等価性の比較では、両方の対象が指定した経路を実際に使ったことを確認します。UI を指定した場合、API 経由の結果が一致しても合格しません。

### 導入

MCP は `@collmate/extended-srs-mcp-server@1.2.0` に更新してください。外付けアダプターは [v1.2.0 のソース一式](https://github.com/CoLLMate/extended-srs/tree/v1.2.0/adapters) から導入します。構造化 E2E を使う場合は、[導入手順](https://github.com/CoLLMate/extended-srs/blob/v1.2.0/adapters/structured-e2e/README.md) に従って `verification-policy` の `e2e.suites` を設定します。既存の `extended-srs/v1` と `schema_version: 1.0.0` は引き続き利用できます。

### 既知の制約

汎用 Lean アダプターには、v1.1.1 で記載した複数の不変条件の扱い、日本語の集約名からのファイル生成、leanfran の出力判定に関する制約が引き続きあります。

## [v1.1.1] - 2026-12-14

v1.0.3 から更新する利用者向けの変更です。

### 検証アダプター

- リリースのソースに Quint、MBT、Lean、BDD / E2E、PBT / Mutation の5種類のアダプターを同梱しました。`adapters/` からプロジェクトに必要なものを選んで導入できます。[検証アダプターの導入手順](https://github.com/CoLLMate/extended-srs/blob/v1.1.1/adapters/README.md)
- 注文サーガの例で、SRS の要件に対して Quint の正常系と否定対照を実行し、結果を MCP に登録する手順を確認できます。[Quint の実行例](https://github.com/CoLLMate/extended-srs/blob/v1.1.1/examples/order-saga/quint/README.md)

### SRS と MCP

- `inspect_formal_traceability` で、要件の説明・規則と形式モデルの定義を照合できます。
- `manifest.verification_evidence_dir` で証拠の保存先を指定し、`record_verification` で要件に結果を登録できます。`get_verification_coverage` と `get_verification_gaps` で、未検証の要件、古くなった結果、不足している否定対照を確認できます。

### Lean アダプターの既知の制約

- `run --lane lean-spec` は複数の不変条件名をカンマ区切りの1引数で Quint に渡します。Quint 0.35.0 では、個別に証明できる条件も `failed` と報告される場合があります。
- `scaffold` では、異なる日本語の集約名から同じ証明ファイル名が生成され、一部のひな形がスキップされる場合があります。
- `verify-output leanfran` は leanfran 0.16.0 の `src/order.ts:confirm [inv_ord_001]: proved` 形式を読み取れず、証明済みの不変条件を不足として報告します。
