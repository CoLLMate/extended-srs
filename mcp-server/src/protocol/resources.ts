// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import type { Resource } from '@modelcontextprotocol/sdk/types.js';

export interface GuideResource extends Resource {
  content: string;
}

const QUINT_MODELING_GUIDE = `# SRS から Quint モデルと formalizes / omits を書く手順・チェックリスト

## 1. 目的
Extended SRS の自然言語・YAML 仕様（不変条件、システム安全性、結果整合性、仮定、制約）を Quint 形式モデル（\`.qnt\`）へ落とし込み、\`domain-model.formal_models[]\` の \`formalizes\` / \`omits\` で追跡可能にする。

## 2. 作業手順
1. **検証対象 ID の棚卸し**
   - \`get_verification_coverage\` または \`get_verification_gaps\` を実行し、導出された検証対象プロパティ（\`INV-*\`, \`SAF-*\`, \`EC-*\`, \`ASM-*\`, \`CON-*\`, \`AC-*\`）を確認する。
2. **状態変数と初期状態（\`init\`）の定義**
   - 集約（Aggregate）の状態遷移・値・関連を \`var\` として定義し、\`action init\` で正当な初期状態を構成する。
3. **遷移アクション（\`step\`）の定義**
   - ユースケース・コマンドに対応する \`action\` を定義し、事前条件（ガード）を明示する。
   - \`action step = any { ... }\` で全遷移を束ねる。
4. **性質（\`val\` / \`temporal\`）の記述と \`@srs-ref\` コメント規約**
   - 不変条件（\`INV-*\`）・安全性（\`SAF-*\`）は \`val <name> = ...\` として記述する。
   - 結果整合性（\`EC-*\`）や到達性は \`temporal <name> = ...\` で記述する。
   - 外部前提（\`ASM-*\`）はガード条件または仮定定義として明示する。
   - **重要（\`@srs-ref\` 規約）**: \`formalizes\` で参照される各 \`val\` / \`action\` / \`temporal\` / \`def\` 定義の直前コメントに、必ず \`// @srs-ref <SRS-ID>: <要件要約>\` を記載する（例: \`// @srs-ref INV-LC-001: 終端状態に到達した要素は別状態へ遷移しない\`）。複数の SRS ID に対応する定義は複数行の \`// @srs-ref\` を連続して記述する。
5. **SRS への登録（\`domain-model.formal_models[]\`）**
   - \`id\`, \`language: quint\`, \`files: [{ path: "models/..." }]\` を記載する。
   - モデル化した項目は \`formalizes\` に \`{ ref, as, definition, file }\` を登録する（一部のみ反映した場合は \`partial: true\` と \`note\` を付ける）。
   - 同じ ID を複数の定義に付けるときは、定義ごとに登録する。\`file\` を省略すると、\`files\` の順に探して最初に見つかった定義に対応付ける。
   - モデル化しない項目は黙って省かず、\`omits\` に \`{ ref, reason }\` を明記する。
6. **静的検査と 1 対 1 の条件突合レビュー**
   - \`validate_extended_srs\` を実行し、ファイル参照切れ・未定義 \`definition\`・\`formalizes\` と \`omits\` の矛盾・\`@srs-ref\` の欠落／不一致／未宣言がないことを確認する。
   - \`inspect_formal_traceability\` の \`matched\` は宣言と注釈の対応を示す。不変条件では \`srs.description\` と \`srs.rule\` の両方を \`formal.snippet\` の式と照合する。要件の条件に抜け漏れがある場合は Quint 式を補強するか、\`partial: true\` と \`note\` を明示する。

## 3. チェックリスト
- [ ] モデルファイルパスは SRS ルートからの安全な相対パス（\`.. \` や絶対パスを含まない）になっているか
- [ ] \`formalizes[].ref\` と \`omits[].ref\` が SRS に実在する ID を指しているか
- [ ] 同一 ID を \`formalizes\`（非 partial）と \`omits\` の両方に重複登録していないか
- [ ] \`formalizes[].definition\` が対象 \`.qnt\` ファイル内の \`val\` / \`def\` / \`pure def\` / \`temporal\` / \`action\` と一致しているか
- [ ] \`formalizes\` で参照されるすべての \`.qnt\` 定義の直前に \`// @srs-ref <SRS-ID>: <要約>\` コメントが付いているか
- [ ] \`inspect_formal_traceability\` で全件の自然言語条件と Quint 式を 1 対 1 で突合し、条件の抜け漏れがないか（または \`partial: true\` + \`note\` で明示されているか）
- [ ] すべての重要不変条件・安全性に \`formalizes\` または理由付き \`omits\` が付いているか
`;

const QUINT_NEGATIVE_CONTROLS_AND_TYPES_GUIDE = `# 否定対照（壊したモデル）の設計と Quint の型規約

## 1. 否定対照（Negative Control）の設計
形式モデルが「常に真になる自明な性質」や「到達不能な状態」を検査して偽陽性（見逃し）になっていないかを確認するため、故意に欠陥を注入した否定対照を実行する。

### 設計手順
1. 検証対象の不変条件・安全性（例: \`INV-ORD-001\`）を 1 つ選ぶ。
2. 元の正常モデルから派生させ、ガード条件の削除・状態更新の誤り・上限チェックの欠落など、**仕様違反を起こす最小の変更**を加えたモデル（または専用アクション）を用意する。
3. モデル検査を実行し、期待通り**反例（\`failed\`）が検出される**ことを確認する。
4. 結果を \`VerificationOutcome\` に記録する際は \`control: true\` を設定する。
   - 否定対照では \`result: "failed"\`（欠陥を正しく検出）かつ鮮度が \`fresh\` であることが合格（\`passed\`）条件になる。
   - 壊したモデルなのに \`passed\` / \`proved\` になった場合は、性質の書き方または遷移の到達性に欠陥がある。

## 2. Quint で工夫が要る型の規約
Quint には浮動小数点や組み込みの日時型・通貨型がないため、仕様の意図を損なわない有限・離散表現へ正規化する。

| ドメイン型 | Quint での推奨表現 | 注意点 |
| --- | --- | --- |
| 金額・通貨 | 最小通貨単位の \`int\`（例: JPY は 1 円単位、USD はセント単位） | 通貨を混在させる場合は \`{ currency: str, minor_units: int }\` のレコードにし、通貨一致をガード条件で強制する。 |
| 日付・時刻 | 離散論理時刻 \`int\`（エポック秒・日番号・単調増加カウンタ） | モデル検査では上限バウンド（例: \`0..5\`）を設け、順序関係（\`<=\`, \`<\`）と期限切れ条件を保つ。 |
| 割合・税率 | 整数分子・固定分母（例: ベーシスポイント \`0..10000\`） | 端数処理（切り捨て・切り上げ・四捨五入）を明示的な \`pure def\` として定義する。 |
| 識別子（UUID 等） | 有限集合の \`str\` または \`int\`（例: \`Set("o1", "o2")\`） | 対称性削減のため、必要最小限の要素数（2〜3 個）でプロファイルを組む。 |
| 任意長テキスト | 状態遷移に影響する区分（空 / 非空、有効 / 無効）を \`bool\` または列挙 \`type\` に抽象化 | 文字列内容そのものはモデル化せず、\`omits\` または \`note\` に抽象化範囲を記録する。 |
`;

const VERIFICATION_LEVELS_AND_WORKFLOW_GUIDE = `# Lv.0〜Lv.4 の段階導入選定基準と Quint モデル検査への接続手順

## 1. 段階導入レベル（Lv.0〜Lv.4）の選定基準
すべての機能に同じ検証コストを掛けず、リスクと変更頻度に応じて対象ごとにレベルを選ぶ。

| レベル | 対象の特徴 | 主な検証手段 |
| --- | --- | --- |
| **Lv.0** | 単純な CRUD、表示のみ、失敗影響が小さい機能 | スキーマ検証・通常の単体 / 結合テスト |
| **Lv.1** | 状態遷移や業務ルールが複数条件にまたがる機能 | SRS への性質明記（\`INV-*\` / \`SAF-*\`）＋決定表・境界値テスト |
| **Lv.2** | 金銭・在庫・権限・承認など不変条件違反が許されない中核ドメイン | **Quint による有界モデル検査（\`quint run\` / \`quint verify\`）**＋否定対照 |
| **Lv.3** | 並行実行・非同期連携・再試行・分散整合性が絡む機能 | Quint での並行インターリーブ検査＋モデルベーステスト（MBT）/ PBT |
| **Lv.4** | 法令・安全・暗号・コアカーネルなど無界の保証が必要な領域 | 有限モデル検査に加え、定理証明器による無界証明 |

## 2. Quint モデル検査への接続手順
MCP サーバー本体は Quint 実行バイナリへ直接依存しない。外部の Quint CLI または CI ランナーで検査を実行し、機械生成証拠（\`VerificationOutcome\` JSON）を配置して MCP から参照する。

1. **検証方針の定義**
   - SRS に \`verification-policy\`（\`required_lanes\`, \`model_check.profiles\`）と \`manifest.verification_evidence_dir\`（例: \`.verification/evidence\`）を定義する。
2. **Quint CLI による検査実行（外部ツール）**
   - 型検査: \`quint typecheck models/<name>.qnt\`
   - シミュレーション / モデル検査: \`quint run --invariant=<inv> models/<name>.qnt\` または \`quint verify --invariant=<inv> models/<name>.qnt\`
   - 否定対照モデルでも同様に実行し、反例が出ることを確認する。
3. **検証証拠（\`VerificationOutcome\`）の出力**
   - 実行結果を対象の \`manifest.verification_evidence_dir\` 配下へ \`.json\` または \`.jsonl\` として書き出す。
   - \`artifact_hashes\` に対象 SRS ファイルおよび \`.qnt\` ファイルの \`sha256:<hex>\` を記録する（鮮度 \`stale\` 判定に使用される）。
4. **MCP ツールによる網羅・ギャップ・トレーサビリティ確認**
   - \`validate_extended_srs\`: SRS スキーマと形式モデルの静的整合性（\`@srs-ref\` 双方向照合を含む）を確認する。
   - \`inspect_formal_traceability\`: SRS の自然言語要件と \`.qnt\` 定義コードを 1 対 1 で並べ、条件の抜け漏れ・\`partial\` 指定・否定対照の有無をレビューする。
   - \`get_verification_coverage\`: 性質 × 検証の段（lane）の網羅率・鮮度・否定対照状況を確認する。
   - \`get_verification_gaps\`: 未検証・鮮度切れ・否定対照不足・形式モデル未対応の項目を抽出し、次の修正対象を特定する。
`;

const MBT_CONNECTION_GUIDE = `# MBT（Model-Based Testing）トレース再生とドライバー接続ガイド

Quint で検証した仕様から ITF（Informal Trace Format）トレースを生成し、実装（副作用外殻を含む）へ再生して仕様と実装の一致を継続確認する手順。

## 1. トレース生成設定の自動導出

- \`srs.md\` の \`domain-model.formal_models[]\`、\`verification-policy.model_check.profiles\`、\`verification-policy.targets\` を正本として、トレース件数（\`samples\`）・最大ステップ数（\`maxSteps\`）・決定論的シード（\`seed\`）・対象モジュール（\`main\` / \`init\` / \`step\`）を導出する。
- 生成した ITF トレースは \`quint run --main <main> --init <init> --step <step> --seed <seed> --max-samples <N> --n-traces <N> --max-steps <M> --out-itf <dir>/trace.itf.json <spec>\` で出力し、シード固定により再現性を保つ。

## 2. ドライバーひな形からの結線手順（TypeScript / Go / Rust 共通契約）

すべての対象言語で共通の 3 メソッド契約を実装する。

1. **\`init(initialState)\` / \`Init\` / \`init\`**: トレースの先頭状態（step 0）に合わせて実装（SUT）を初期化する。
2. **\`step(prevState, nextState, stepIndex)\` / \`Step\` / \`step\`**: \`prevState -> nextState\` の差分またはアクション情報から実装の操作を 1 ステップ実行する。
3. **\`projectState()\` / \`ProjectState\` / \`project_state\`**: 実装の具象状態を、Quint の状態変数（\`vars\`）と同じ抽象状態の辞書へ射影して返す。

## 3. 抽象状態への射影の書き方

- タイムスタンプ・自動採番 UUID・ログなど仕様に現れない副作用の詳細は射影から落とし、仕様の \`var\` に対応する値だけを返す。
- 金額は整数（最小通貨単位）、集合は順序に依存しない正規化済み配列、マップはキー文字列の辞書へ変換してから比較する。
- 不一致時は \`traceFile\`・\`stepIndex\`・不一致キー（\`diffKeys\`）・期待値／実測値を診断情報として記録する。

## 4. 否定対照・証拠出力・MCP 網羅確認

1. **否定対照（\`control: true\`）**: 故意に壊した実装またはドライバー（例: 状態遷移を 1 つ抜く、ガード条件を外す）に対して同じ ITF トレースを再生し、**必ず失敗（\`result: "failed"\`）すること**を確認して \`control: true\` で記録する。
2. **\`VerificationOutcome\` 証拠出力**: \`lane: "mbt"\`、\`execution_mode: "rerun"\`、\`artifact_hashes\`（対象 SRS ファイル・\`.qnt\` モデル・ドライバー／実装ファイルの \`sha256:<hex>\`）を含む JSON を \`manifest.verification_evidence_dir\` 配下へ出力する。
3. **MCP ツールでの確認**: \`get_verification_coverage\` と \`get_verification_gaps\` を呼び出し、\`mbt\` レーンの網羅反映・否定対照の通過・モデルや実装変更時の \`stale\` 検知を確認する。
`;

export const LEAN_PROOF_WORKFLOW_GUIDE = `# Lean 4 による仕様証明（Veil）と実装証明（leanfran / Aeneas）の手順

## 1. 役割分担と前提
モデル検査の有限範囲を超えた無界の保証が必要な領域（Lv.4）では、Lean 4 を用いて仕様証明（\`lean-spec\`）と実装証明（\`lean-impl\`）を行う。製品パッケージ（\`extended-srs-core\`・\`mcp-server\`）の依存には Lean / Veil / leanfran / Aeneas を入れず、外部アダプターまたは CI から実行して機械生成証拠（\`VerificationOutcome\` JSON）を出力する。

## 2. 仕様証明（\`lean-spec\` / Veil）の手順
1. **対象性質の導出とひな形生成**
   - \`srs.md\` の \`formal_models[]\` から対象不変条件を抽出し、\`quint verify <model>.qnt --main <module> --backend veil --proofs <Proof>.lean --invariants <inv1,inv2>\` の構成と \`lakefile.toml\`・\`lean-toolchain\` を用意する。
2. **帰納的不変条件の強化と反例記録**
   - 単独では帰納的でない不変条件（例: 終端状態や履歴変数の関係）は、補助不変条件を加えて強化し、強化前の反例や理由を証明ファイルのコメントに記録する。
3. **終了コードに頼らない厳密判定**
   - 終了コード 0 だけで合格とせず、出力にすべての対象性質の \`✓ <名前> is proved\` が揃い、\`sorry\`・\`admit\`・独自 \`axiom\` が一切含まれないことを確認する。

## 3. 実装証明（\`lean-impl\` / leanfran・Aeneas）の手順
### TypeScript（leanfran）
1. **import なしの純粋カーネル切り出し**
   - 集約の中核判定ロジックを外部 import のない純粋関数モジュール（カーネル）として切り出し、製品コードから呼び出す。
2. **写し一致検査と証明**
   - 証明側のミラーファイルが製品側カーネルとバイト単位で一致することをテストで固定した上で、\`leanfran check\` により各関数の \`[refines]\` 詳細化義務とドメイン不変条件定理を証明する。
   - \`leanfran check\` は証明失敗時でも終了コード 0 を返すことがあるため、義務ごとの \`proved\` 行と \`sorry\` / \`axiom\` の不在を直接検査する。

### Rust（Aeneas）
1. **集約ドメインモデルの Lean 変換**
   - 安全な Rust サブセットで記述した集約モデルを Aeneas で Lean 4 へ変換し、\`lake build\` で集約不変条件の定理を検証する。
2. **チート検出**
   - ビルド成功だけでなく、証明ソースと出力に \`sorry\`・\`admit\`・独自 \`axiom\` がないことを検査する。

## 4. 否定対照・証拠出力・MCP 網羅確認
1. **否定対照の実行（\`control: true\`）**
   - \`sorry\` を注入した証明ファイルや、ガード条件を壊したモデル／カーネルを検査に掛け、確実に失敗（\`result: "failed"\`）として検出されることを証明する。
2. **\`VerificationOutcome\` JSON の出力**
   - \`lane: "lean-spec"\` または \`lane: "lean-impl"\`、\`result: "proved"\`（否定対照は \`"failed"\`）、\`strength: "proof"\` を設定し、\`artifact_hashes\` に SRS・モデル・証明ファイル・カーネルの実ファイルの SHA-256 を記録する。
3. **MCP での網羅・鮮度確認**
   - \`get_verification_coverage\` と \`get_verification_gaps\` を実行し、必須レーンの網羅と否定対照の合格、および関連ファイル改変時の \`stale\` 検知が機能することを確認する。
`;

const E2E_AND_BROWNFIELD_WORKFLOW_GUIDE = `# E2E アダプター契約とブラウンフィールド 2 段階適用フロー

## 1. E2E アダプター契約（ツール非依存）
\`extended-srs-core\` と \`mcp-server\` 本体は Playwright・Cucumber 等のテストランナーへ依存しない。外部の BDD / E2E アダプターが \`srs.md\` を正本として実行し、\`VerificationOutcome\` JSON を \`manifest.verification_evidence_dir\` 配下へ出力する。

### 途中の観測を含むシナリオ
1. \`verification-policy.e2e.suites[]\` に一意な \`id\` と仕様ルート相対の \`index\`、\`operations\` を書く。索引の \`ref\` または \`ref_prefix\` とシナリオ ID の連結で受入条件に結び付ける。
2. \`validate_extended_srs\` の後で \`inspect_e2e_traceability\` を \`{}\` で呼ぶ。個別調査には \`suite_id\` と \`ref\` を使う。Given・When・Then を前提、操作順、入力、観測範囲、期待値、比較規則に照らし、抜けや余分な条件を報告する。\`matched\` は ID の対応だけを示す。
3. 外部の \`adapters/structured-e2e\` で \`check\` を実行し、対象と経路ごとにドライバーを用意して \`runStructuredSuite\` を呼ぶ。MCP はアプリを起動しない。
4. 観測には取得条件だけを渡し、期待値はアダプターで比較する。否定対照は意図した観測の不一致を確認し、前提・通信・後始末の失敗や経路不明を検出成功に数えない。受入条件ごとの結果を \`record_verification\` に渡す。
5. 対象 UC 全体を確認し、照合時の \`e2e_review_hashes\` の該当値を \`submit_for_review\` の \`consistency_check_result.e2e_review_hash\` に渡す。承認・状態遷移時にも提出時の値と照合する。変更があれば再照合して再提出する。

### 必須契約
1. **安定 ID による紐付け**: \`use-cases.list[].acceptance_criteria[].id\`（例: \`AC-UC001-01\`）を Gherkin（\`.feature\`）の \`@AC-...\` タグおよび \`VerificationOutcome.outcomes[].ref\` へ対応付ける。シナリオの並び替えで紐付けが壊れないようにする。
2. **シナリオごとの完全分離**: データ名前空間・認証主体・業務日・外部連携スタブをシナリオ単位で分離し、前後の実行結果に依存しないようにする。
3. **操作に期待値を渡さない**: アクション実行関数へ期待結果（expected）を渡さず、実際の UI 表示・API レスポンス・実保存先（DB / ファイル等）から観測した状態だけで合否を判定する。
4. **実行経路の厳密な区別**: \`verification-policy.targets[].e2e_channels\` で \`ui\` / \`api\` / \`in-process\` を明示し、\`VerificationOutcome.channel\` に実際に通った経路を記録する。API 検証の結果を UI 確認済みへ読み替えない。
5. **否定対照（\`control: true\`）**: 永続化欠落や経路不一致など故意に壊した対象で \`result: "failed"\` となることを確認し、テストの見逃し（偽陽性）を防ぐ。

## 2. ブラウンフィールド 2 段階適用フロー
既存システムの刷新・局所置換では、いきなり全面書き換えをせず 2 段階で \`extended-srs\` を適用する。

### Stage A: As-Is 仕様抽出と To-Be \`srs.md\` 確定
1. 既存コード・画面・API・データストアから現行挙動（As-Is）を抽出し、ユースケースと受け入れ条件（安定 ID \`AC-*\` 付き）を仮記述する。
2. 複雑な状態遷移や不変条件がある領域は、調査用の仮 \`.qnt\` モデルを書いて現行の暗黙仕様・エッジケースを洗い出す。
3. **人のレビューによる To-Be 確定**: 既存仕様のうち維持する挙動と改める挙動を人が判断し、正本となる To-Be \`srs.md\` を確定する。

### Stage B: 局所グリーンフィールド置換と旧新同一 E2E 比較
1. 置換対象の境界を決め、\`verification-policy.targets[]\` に旧実装（例: \`legacy-app\`）と新実装（例: \`new-app\`）および \`e2e_channels: ["ui", "api"]\` を宣言する。
2. 確定した \`srs.md\` の受け入れ条件から \`.feature\` と E2E スイートを駆動し、旧実装・新実装の双方に対して同一シナリオ・同一経路で実行する。
3. 双方の実出力・実保存結果を突き合わせて等価性を確認し、それぞれの \`VerificationOutcome\`（\`lane: "e2e"\`, \`target\`, \`channel\`, \`artifact_hashes\`）を出力する。
4. MCP の \`get_verification_coverage\` と \`get_verification_gaps\` で全ターゲット × 全経路の網羅・鮮度（\`stale\`）・否定対照を確認する。
`;
export const resources: GuideResource[] = [
  {
    uri: 'extended-srs://guides/quint-modeling',
    name: 'Quint Modeling Guide',
    title: 'SRS から Quint モデルと formalizes / omits を書く手順・チェックリスト',
    description:
      'SRS の文章・YAML から Quint モデルを作成し、formalizes / omits を記述して静的検査を通すまでの手順とチェックリスト。',
    mimeType: 'text/markdown',
    content: QUINT_MODELING_GUIDE,
  },
  {
    uri: 'extended-srs://guides/quint-negative-controls-and-types',
    name: 'Quint Negative Controls and Type Conventions',
    title: '否定対照（壊したモデル）の設計と Quint の型規約',
    description:
      '偽陽性を防ぐ否定対照（壊したモデル）の設計方法と、金額・日付・割合・識別子など Quint で工夫が要る型の規約。',
    mimeType: 'text/markdown',
    content: QUINT_NEGATIVE_CONTROLS_AND_TYPES_GUIDE,
  },
  {
    uri: 'extended-srs://guides/verification-levels-and-quint-workflow',
    name: 'Verification Levels and Quint Workflow',
    title: 'Lv.0〜Lv.4 の段階導入選定基準と Quint モデル検査への接続手順',
    description:
      'Lv.0〜Lv.4 の段階導入選定基準と、外部 Quint 実行から VerificationOutcome 証拠出力・MCP ツール確認までの接続手順。',
    mimeType: 'text/markdown',
    content: VERIFICATION_LEVELS_AND_WORKFLOW_GUIDE,
  },
  {
    uri: 'extended-srs://guides/mbt-trace-replay-and-driver-contract',
    name: 'MBT Trace Replay and Driver Contract Guide',
    title: 'MBT トレース生成・ドライバー結線・抽象状態射影・否定対照と証拠出力ガイド',
    description:
      'srs.md からのトレース生成設定導出、TS/Go/Rust 共通ドライバー契約、抽象状態への射影、否定対照と VerificationOutcome（lane: mbt）出力・MCP 網羅確認までの手順。',
    mimeType: 'text/markdown',
    content: MBT_CONNECTION_GUIDE,
  },
  {
    uri: 'extended-srs://guides/lean-proof-workflow',
    name: 'Lean Proof Workflow Guide',
    title: 'Lean 4 による仕様証明（Veil）と実装証明（leanfran / Aeneas）の手順',
    description:
      'Veil による仕様証明（帰納的不変条件の強化・反例記録）、leanfran による純粋カーネル切り出しと写し一致検査、Aeneas による Rust 集約証明、否定対照と VerificationOutcome 証拠出力・MCP 網羅確認までの手順。',
    mimeType: 'text/markdown',
    content: LEAN_PROOF_WORKFLOW_GUIDE,
  },
  {
    uri: 'extended-srs://guides/e2e-and-brownfield-workflow',
    name: 'E2E Adapter Contract and Brownfield Workflow',
    title: 'E2E アダプター契約とブラウンフィールド 2 段階適用フロー',
    description:
      '受け入れ条件の安定 ID からの .feature 生成・UI/API 経路区別付き E2E アダプター契約と、ブラウンフィールド 2 段階適用フロー（Stage A / Stage B）のガイド。',
    mimeType: 'text/markdown',
    content: E2E_AND_BROWNFIELD_WORKFLOW_GUIDE,
  },
];

export function listGuideResources(): Resource[] {
  return resources.map(({ content: _content, ...meta }) => meta);
}

export function readGuideResource(uri: string) {
  const found = resources.find((resource) => resource.uri === uri);
  if (!found) {
    throw new Error(`Unknown resource: ${uri}`);
  }
  return {
    contents: [
      {
        uri: found.uri,
        mimeType: found.mimeType ?? 'text/markdown',
        text: found.content,
      },
    ],
  };
}
