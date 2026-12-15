---
name: extended-srs-verification
description: >-
  Orchestrate Extended SRS formal verification, MCP tools, and external verification adapters
  (Quint, MBT, Lean 4, BDD/E2E, structured E2E, PBT/Mutation). Use when the user asks to verify an SRS,
  fill verification gaps, check verification coverage or stale evidence, run formal verification,
  or extract and verify a brownfield specification ("SRS を検証して", "未検証ギャップを埋めて",
  "形式検証を回して", "ブラウンフィールドの仕様を抽出して検証して", "verify SRS",
  "fill verification gaps", "run formal verification", "brownfield spec extraction").
---

# Extended SRS 検証オーケストレーション Skill

この Skill は、Extended SRS の MCP サーバーツール・MCP ガイドリソース・6 種の外付け検証アダプター（Quint / MBT / Lean / BDD-E2E / 構造化 E2E / PBT-Mutation）を正しい順序で組み合わせて運用するための実行手順を定める。

各検証レーンの詳細仕様・チェックリスト・型規約・ドライバー契約は MCP ガイドリソースを正本とし、本書では**いつ何をどの順で呼ぶか**のオーケストレーションと安全ガードに徹する。

## 前提と参照先 MCP リソース

作業開始前に、対象レーンに応じて以下の MCP ガイドリソースを読む。

| 用途 | MCP リソース URI |
| --- | --- |
| Lv.0〜Lv.4 選定基準と Quint 接続手順 | `extended-srs://guides/verification-levels-and-quint-workflow` |
| SRS から Quint モデルと `formalizes` / `omits` を書く手順 | `extended-srs://guides/quint-modeling` |
| 否定対照（壊したモデル）の設計と Quint 型規約 | `extended-srs://guides/quint-negative-controls-and-types` |
| MBT トレース生成・ドライバー結線・抽象状態射影 | `extended-srs://guides/mbt-trace-replay-and-driver-contract` |
| Lean 4 仕様証明（Veil）・実装証明（leanfran / Aeneas） | `extended-srs://guides/lean-proof-workflow` |
| E2E アダプター契約とブラウンフィールド 2 段階フロー | `extended-srs://guides/e2e-and-brownfield-workflow` |

---

## ワークフロー 1: グリーンフィールド検証ループ

新規開発や既存 SRS の継続検証では、以下の順序でループを回す。

### 1. 静的検証とギャップ把握
1. `validate_extended_srs` を実行し、スキーマ違反・ファイル参照切れ・`formalizes` / `omits` の矛盾がないことを確認する。
2. `get_verification_gaps` と `get_verification_coverage` を実行し、未検証セル・鮮度切れ（`stale`）・否定対照不足・形式モデル未対応の項目を棚卸しする。
3. 必要に応じて `get_project_state`・`get_unblocked_elements`・`check_consistency` で対象要素の状態と YAML↔Markdown 整合性を確認する。

### 2. 段階導入レベル（Lv.0〜Lv.4）とレーンの選定
- `extended-srs://guides/verification-levels-and-quint-workflow` を参照し、対象領域のリスクと変更頻度に応じて Lv.0〜Lv.4 を選ぶ。
- `srs.md` の `verification-policy`（`required_lanes`, `targets`, `model_check.profiles`, `targets[].e2e_channels`, 必要に応じて `e2e.suites`）と `manifest.verification_evidence_dir` を設定する。

### 3. 形式モデルと否定対照の準備（Lv.2 以上）
- `extended-srs://guides/quint-modeling` と `extended-srs://guides/quint-negative-controls-and-types` を参照して `.qnt` モデルを作成する。
- `.qnt` を作成・編集するときは、`formalizes` で対応付ける各 `val` / `action` / `temporal` / `def` 定義の直前コメントに必ず `// @srs-ref <SRS-ID>: <要件要約>` を記載する。
- `domain-model.formal_models[]` に `formalizes` と理由付き `omits` を登録し、`validate_extended_srs` で静的整合性（`@srs-ref` 双方向照合を含む）を確認する。
- `.qnt` 作成・更新後、`inspect_formal_traceability` を呼び出し、SRS の自然言語要件の各条件が Quint 式に 1 つずつ落ちているかを 1 対 1 で突合レビューする（条件の抜けがある場合は Quint 式を補強するか、`partial: true` と理由 `note` を明示する）。
- 仕様違反を起こす最小の変更を加えた否定対照（壊したモデル／壊した実装）を用意する。

### 構造化 E2E の実行前レビュー（導入レベルを問わず、スイートを宣言した場合）

1. `validate_extended_srs` の後で `inspect_e2e_traceability` を `{}` で呼ぶ。個別調査には `suite_id` と `ref` を使える。提出対象の UC は全スイート・全受入条件を確認する。
2. `items[].srs` の Given と `fixtures`・`setup`、When と操作順・入力・`$result`、Then と各観測の `scope`・`expected`・`comparison` を両方向に読み比べる。対象、途中の状態、境界値、件数や順序、仕様に根拠のない追加制約も確認する。前提の確認を本体の検査に数えない。
3. `matched` は ID の対応だけを示す。`unmapped`、欠落、矛盾、追加の仮定を受入条件 ID と手順 ID ごとに報告する。必須の対応漏れや矛盾を解消して再照合する。実行の合否と否定対照は別に確認する。

### 4. 外付けアダプターの実行（必要なレーンのみ）
取得した Extended SRS のルートにある `adapters/README.md` に従って core をビルドし、選んだ `adapters/<名前>/` の依存をインストールする。各アダプターの README に記載の CLI または API へ利用先の `srs.md` を指定し、`VerificationOutcome` JSON を生成する。

| レーン | 対象アダプター | 主なコマンド | 詳細ガイド |
| --- | --- | --- | --- |
| `model_check` | Quint アダプター | `plan` / `check-syntax` / `run` | `extended-srs://guides/verification-levels-and-quint-workflow` |
| `mbt` | MBT アダプター | `derive-config` / `generate-traces` / `scaffold-driver` | `extended-srs://guides/mbt-trace-replay-and-driver-contract` |
| `lean-spec` / `lean-impl` | Lean アダプター | `plan` / `scaffold` / `verify-output` / `run` | `extended-srs://guides/lean-proof-workflow` |
| `e2e` | BDD / E2E アダプター | `generate-features --srs <srs.md> --out <dir>` | `extended-srs://guides/e2e-and-brownfield-workflow` |
| `e2e` | 構造化 E2E | `check --srs <srs.md> --suite <id>` で参照を検査し、`runStructuredSuite` で実行 | `adapters/structured-e2e/README.md` |
| `pbt` / `mutation` | PBT / Mutation アダプター | `mutation --srs <srs.md> --report <mutation-report.json>` | `verification-policy` の閾値・`VerificationOutcome` 契約に従う |

- 正常系の検証に加え、必ず否定対照（`control: true`）を実行し、`result: "failed"`（欠陥を正しく検出）になることを確認する。
- 構造化 E2E では索引と受入条件の対応を確認し、期待値を観測の取得条件から分離する。欠陥を入れた実装に対して `control: {ref, step}` で狙った不一致を確認する。準備や後始末の失敗と経路不明は検出成功に数えない。
- `artifact_hashes` に SRS・モデル・証明ファイル・対象実装の SHA-256 を記録し、鮮度（`stale`）検知を有効にする。

### 5. 検証証拠の取り込みと網羅・鮮度確認
1. `record_verification` にアダプターが出力した `VerificationOutcome` JSON を `outcome` または SRS ルートからの相対 `file_path` で渡す。ツールは契約検証後に `manifest.verification_evidence_dir` へ保存し、`written_path` に保存先の相対パスを返す。
2. `get_verification_coverage` と `get_verification_gaps` を再実行し、以下を確認する。
   - 必須レーンの未検証ギャップが 0 であること
   - 鮮度切れ（`stale`）の証拠が残っていないこと
   - 否定対照（`control: true`）がすべて合格していること

### 6. レビュー提出と承認ゲート
- すべての必須検証が揃ったら `submit_for_review` でレビューを提出する。
- 構造化 E2E のある UC では、照合時の `result.e2e_review_hashes[UCのID]` を `consistency_check_result.e2e_review_hash` に渡す。照合後に仕様・対応・手順・前提・辞書が変わった場合、変更点を読み直し、影響する検証を再実行して再提出する。提出後のハッシュは `get_review_history` で確認できる。
- `workflow.config.approval_gates[].automated_checks` に `verification_complete` / `no_stale_evidence` / `controls_passed` が設定されている場合、`approve_review` およびステータス遷移時に未検証・`stale`・否定対照失敗があると自動でブロックされる。

---

## ワークフロー 2: ブラウンフィールド 2 段階フロー

既存システムの刷新・局所置換では、`extended-srs://guides/e2e-and-brownfield-workflow` に従い 2 段階で進める。

### Stage A: As-Is 仕様抽出と To-Be `srs.md` 確定
1. 既存コード・画面・API・データストアから現行挙動（As-Is）を抽出し、ユースケースと受け入れ条件（安定 ID `AC-*` 付き）を仮記述する。
2. 複雑な状態遷移や不変条件がある領域は、調査用の仮 `.qnt` モデルを書いて暗黙仕様やエッジケースを洗い出す。
3. **人のレビューによる To-Be 確定**: 維持する挙動と改める挙動を人が判断し、正本となる To-Be `srs.md` を確定する。確定後に `validate_extended_srs` を通す。

### Stage B: 局所グリーンフィールド置換と旧新同一 E2E 比較
1. 置換対象の境界を定め、`verification-policy.targets[]` に旧実装と新実装、および `e2e_channels`（例: `ui`, `api`）を宣言する。
2. 確定した To-Be `srs.md` に対して、グリーンフィールド検証ループ（形式検証・MBT・E2E 等）を局所適用する。
3. 同一の受け入れ条件（`AC-*`）・同一の実行経路で旧実装と新実装に E2E を実行し、実出力・実保存結果の等価性を比較する。
4. 双方の `VerificationOutcome` を `record_verification` で取り込み、`get_verification_coverage` と `get_verification_gaps` で全ターゲット × 全経路の網羅・鮮度・否定対照を確認する。

---

## 安全ガード・禁止事項

- **既存コードから起こした仮 `.qnt` を正本にしない**: Stage A の仮モデルは調査用であり、必ず人のレビューで To-Be `srs.md` を確定してから正本化する。
- **API テスト結果を UI 確認済みに読み替えない**: `e2e_channels` と `VerificationOutcome.channel`（`ui` / `api` / `in-process`）を厳密に区別する。
- **否定対照を省略しない**: 壊したモデル・実装で `result: "failed"` を確認し、`control: true` として記録する。壊した版で通過した場合は性質またはテストの欠陥として修正する。
- **Lean 証明に `sorry` を残さない**: `sorry`・`admit`・独自 `axiom` の残存を禁止し、終了コード 0 だけで合格判定せず証明出力を直接検査する。
- **未対応の性質を黙って省かない**: 形式モデルに含めない性質は `domain-model.formal_models[].omits` に理由を明記する。
- **本体パッケージに検証ツール依存を入れない**: `extended-srs-core` と `mcp-server` に Quint / Lean / Playwright / fast-check 等の依存を追加せず、外付けアダプター経由で `VerificationOutcome` を連携する。
