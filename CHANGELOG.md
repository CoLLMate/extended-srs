# Changelog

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
