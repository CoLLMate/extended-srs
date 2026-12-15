# 検証アーキテクチャ確定記録（E2E 語彙スキーマ要否・アダプター／Skill 配布形態）

本書は、Extended SRS における形式検証・テスト検証統合（`schema/`・`extended-srs-core/`・`mcp-server/` および 6 種の外付けアダプター実装）の実績を踏まえ、以下 2 点の設計判断を確定記録としてまとめたものである。

1. E2E 独立シナリオ文書／語彙スキーマの要否
2. 外付けアダプター（6 種）および AI Skill の配布形態

---

## 1. E2E 独立シナリオ文書／語彙スキーマの要否判断

### 結論

**SRS 本体は受入条件とスイートの参照を管理し、手順と業務語彙は外付けアダプターが管理する。**
既存の `use-cases.list[].acceptance_criteria`（受け入れ条件 ID + Given/When/Then）、`verification-policy.targets[].e2e_channels`、標準 Gherkin `.feature` 自動生成、および `VerificationOutcome` 契約の組み合わせを標準方式として確定する。

### 根拠

1. **既存 Schema でトレーサビリティと網羅判定が完結している**
   - `use-cases.list[].acceptance_criteria` が `id`・`scenario`・`given`・`when`・`then` を構造化して保持しており、`extended-srs-core` の `deriveVerificationProperties` がこれらを `acceptance_criteria` 種別の検証対象として自動抽出できる。
   - `verification-policy.targets[].e2e_channels`（例: `ui`, `api`）により、ターゲット別・チャネル別の必須セルと未検証ギャップ・鮮度（`stale`）を `evaluateVerification` で一意に判定できる。
2. **BDD / E2E アダプターの実証結果**
   - `bdd-e2e` アダプターにより、SRS の受け入れ条件から標準 Gherkin `.feature` ファイルを生成し、テストランナー（Playwright / API テスト等）の実行結果を `VerificationOutcome` JSON に正規化して `record_verification` で取り込む一連のフローが、独自語彙スキーマなしで成立することを確認した。
3. **二重管理と本体肥大化の回避**
   - 独自の E2E 語彙スキーマを本体へ導入すると、Gherkin や各テストフレームワークのステップ定義との二重管理が発生し、UI 操作語彙の保守コストが Schema 本体に流入する。
   - 「本体は契約・評価・ゲートに徹し、実行系とフレームワーク固有の表現は外付けアダプターに分離する」という原則とも整合する。

### 複数手順と途中観測を使う場合

`verification-policy.e2e.suites` は任意の宣言で、スイート ID・索引・操作辞書・省略可能な ID 接頭辞を指定する。手順は [構造化 E2E](../adapters/structured-e2e/README.md) の JSON で定義し、索引から既存の受入条件 ID を参照する。Core が宣言を検査し、MCP が参照先の所在を確認する。アダプターが実行と比較を担い、利用先が業務ごとの操作・観測を実装する。どちらの E2E アダプターも `e2e` レーンを使う。

---

## 2. 外付けアダプター（6 種）および AI Skill の配布形態

### 役割分担の原則

| レイヤー | 責務 | 配布単位・依存方針 |
| --- | --- | --- |
| **Extended SRS 本体**（`schema/`・`extended-srs-core/`・`mcp-server/`） | 契約定義、検証対象抽出、網羅・鮮度・否定対照評価、証拠登録（`record_verification`）、レビュー／承認ゲート連動、MCP ガイドリソース提供 | 製品パッケージとして配布。Quint / Lean / Playwright / fast-check 等の検証ツール依存は一切持たない |
| **外付けアダプター（6 種）**（`quint`・`mbt`・`lean`・`bdd-e2e`・`structured-e2e`・`pbt-mutation`） | 各検証ツールの実行、成果物ハッシュ（`artifact_hashes`）計算、否定対照実行、`VerificationOutcome` JSON の生成 | 公開リポジトリの `adapters/` にソース・ロックファイル・CLI / API を同梱し、利用先は必要なレーンを選んで導入する。[導入手順](../adapters/README.md) |
| **AI Skill / 運用ガイド** | エージェントが検証ワークフローを正しく実行するための手順・規約・コマンド案内 | 汎用手順は MCP 組み込みガイドリソース（`extended-srs://guides/*`）で配布し、環境固有手順は利用リポジトリ側の Skill テンプレートで補完する |

### 6 種アダプターの共通連携契約

6 種すべての外付けアダプターは、以下の共通パイプラインで本体と疎結合に連携する。

1. **入力**: Extended SRS 文書、`verification-policy`、および対象成果物（形式モデル・実装コード・テスト対象）
2. **実行**: 各ツールチェーンで検証および否定対照（`control: true`）を実行し、対象ファイルの SHA-256 を `artifact_hashes` に記録
3. **出力**: `verification-outcome-schema.json` 準拠の `VerificationOutcome` JSON を出力
4. **取り込み**: MCP ツール `record_verification`（インライン JSON または相対ファイルパス指定）で契約検証のうえ `manifest.verification_evidence_dir` へ安全に保存
5. **評価・ゲート連動**: `get_verification_coverage` / `get_verification_gaps` / `submit_for_review` が即座に最新証拠を反映し、`workflow.config.approval_gates[].automated_checks` に `verification_complete` / `no_stale_evidence` / `controls_passed` が設定されている場合は、承認（`approve_review`）およびステータス遷移ゲートで未検証・`stale`・否定対照失敗をブロックする

### AI Skill の二層配布方針

- **第 1 層（本体同梱・MCP ガイドリソース）**:
  - `extended-srs://guides/*` として、検証レーン別の標準手順・`record_verification` の使い方・承認ゲート設定例を MCP サーバーから直接参照可能にする。これにより、特定の AI クライアントに依存せず最新仕様を配布できる。
- **第 2 層（利用プロジェクト側 Skill テンプレート）**:
  - 実行コマンド、ローカルのツールパス、CI キューや並列実行制約などプロジェクト固有の運用事項は、各リポジトリの Skill / ドキュメントとして配置・カスタマイズする。
