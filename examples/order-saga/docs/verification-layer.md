<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# ツールに依存しない検証記録層（Verification Layer）

> [!NOTE]
> **本体標準方式へ移行済み（Issue #26 / Issue #59）**: 本資料の PoC 時点で用いた手書きの `verification.yaml` および `verification/` 集計スクリプトは廃止され、extended-srs 本体標準の **`srs.md` 単一正本（性質自動導出＋`verification-policy`）＋機械生成証拠（`.verification/evidence/*.json`）＋5 つの外付けアダプター＋MCP 運用（`validate_extended_srs` / `record_verification` / `get_verification_coverage` / `get_verification_gaps` / `submit_for_review`）** へ移行済みです。以下は PoC 時点の設計・実証記録です。

注文サーガ（`examples/order-saga`）を題材に、**特定の検証ツールに依存しない検証記録の仕組み**を実証した PoC（PR #8）の概要資料です。

## 1. 全体アーキテクチャ

`srs.md` の要求 ID と、`verification.yaml` の性質・証拠を結びつけ、9 つのツール別アダプターが共通の結果形式（`Outcome`）を返します。1 つのコマンド（`npm run update`）で `verification.yaml` と網羅表 `coverage.md` を自動更新します。

![検証記録層の全体アーキテクチャ。9 つのアダプターが update.ts を通して verification.yaml に結果を書き込み、coverage.md と validate.ts につながる](figures/fig-vlayer.svg)

### 設計の要点

- **ツール名は `evidence` に閉じ込める**: `properties`・`lanes`・`plan` にはツール名を書かず、「何を確かめる段階か（モデル検査・仕様の証明・実装の証明など）」で整理します。
- **共通の語彙で結果を統一**: `result`（`proved` / `passed` / `failed` / `incomplete` / `error` / `not-run` / `out-of-scope`）と、合格の強さ `strength`（`proof` / `exhaustive` / `bounded` / `sampled` / `check`）を分離し、異なるツールの結果を同じ表で比較できます。
- **ツールなしでの再現性**: 各実行の出力からアダプターが読む行だけを `recorded/*.log` に保存し、ツールを実行せずにログから `verification.yaml` の一致をテストできます。

---

## 2. `verification.yaml` の 4 層構造

```mermaid
flowchart TB
    P["properties（性質: 31 件）<br/>srs.md の INV 15 / SAF 4 / EVC 4 + 検証チェーン・BDD の接続 8"]
    L["lanes（検証段階: 11 列）<br/>モデル検査 / 仕様の証明 / 実装の証明 / 翻訳 / MBT / BDD など"]
    PL["plan（必要条件）<br/>性質の種類ごとに必要な段を定義"]
    E["evidence（証拠: 46 件）<br/>ツール 1 回の実行 + covers で性質ごとの結果を紐づけ"]

    P --> PL
    L --> PL
    E -->|covers で参照| P
    E -->|lane で所属| L
```

---

## 3. 9 つのアダプターと見落とし防止

各アダプターは `keep`（読む行の抽出）・`parse`（`Outcome` への変換）・`version`（ツール版取得）の 3 関数で構成されます。

| アダプター | 対象ツール | 対象の検証段階 | 見落とし・誤判定を防ぐ仕組み |
|---|---|---|---|
| `quint` | `quint verify`（TLC / Apalache）、`quint run` | モデル検査 | 結論行がなければ `error`。サーバー接続切れ・ポート競合は 1 回再試行し、失敗ではなく `error` に分離 |
| `tlc` | `java tlc2.TLC`（`scripts/tlc-direct.sh`） | モデル検査 | Quint を経由せず TLA+ を直接検査。**ツール差し替えの実証** |
| `lean` | `quint verify --backend veil`、`lake build` | 仕様の証明・詳細化 | 行が欠けた性質は `error`。`sorry` 警告（シングルクォート・バッククォートとも）があればビルド成功でも `failed` |
| `leanfran` | `leanfran check --require proved` + `lake build` | 実装の証明（TS/Go/Rust） | `check` は失敗時も終了コード 0 を返すため、証明義務数を `expected_obligations` と照合し、`lake build` 成功と `sorry` 不在を要求 |
| `aeneas` | Charon + Aeneas（`scripts/aeneas-standalone.sh`） | Rust の翻訳 | 対象 20 関数がすべて透明な定義になり、公理が許可リスト（`String` の 3 関数）のみであることを確認 |
| `mbt` | `npm run test:ts` / `test:go` / `test:rust` | MBT（TS/Go/Rust） | 再生したトレース本数・状態数を `trace-manifest.json`（350 本・20,350 状態）と照合 |
| `bdd` | `cucumber-js` / `godog` / `cucumber-rs` | 受け入れ BDD（TS/Go/Rust） | `srs.md` からの `.feature` 鮮度確認（`--check`）とシナリオ総数・合格数（`12/12`）の一致を必須化 |
| `pbt` | `fast-check` / `pgregory.net/rapid` / `proptest` | Property-Based Testing（TS/Go/Rust） | 6 種の DP 境界・`FakeGateway` ガード・外殻不正入力・金額計算・ランダム操作列の安全性（`SAF-001〜004`）を `strength: sampled` で検証し、期待プロパティ数の一致を必須化 |
| `mutation` | `stryker` / `gremlins` / `cargo-mutants` | 副作用の外殻ミューテーションテスト（TS/Go/Rust） | 実行可能ミュータント数・killed 数・survived 数・スコアを抽出し、基準スコア未達や集計欠落を失敗扱いとする（PBT 導入後: TS 78.88% → 89.44% / Go 56.00% → 88.00% / Rust 93.02% → 97.67%） |

---

## 4. 検証の網羅状況と現在のギャップ

31 個の性質に対して 46 件の証拠を記録しています（うち 42 件は実実行ログから取得、4 件は既存記録の転記、未実行は 0 件）。

### サマリー

| 検証段階 | 結果の要約 | 主な数値 |
|---|---|---|
| モデル検査（TLC） | 3 インスタンスで状態性質 21 件に合格。時相論理は 2 インスタンスで合格 | 最大 1,456,910 状態・深さ 40 |
| モデル検査（Apalache / Sim） | Apalache 深さ 6 合格、シミュレータ 10,000 回合格 | 深さ 6 / 10,000 サンプル |
| モデル検査（TLC 単独） | `order_saga_verify` の SAF-001〜004 に合格 | 3,535 状態・深さ 27（Quint 経由と一致） |
| 仕様の証明（Veil / Lean） | SAF-001〜004 を全定数について証明。集約 INV 15 件・`execStep` 詳細化を証明 | SAF 4 件・INV 15 件・コマンド 18 種 |
| 遷移関数と集約の接続（Lean） | `execStep` と集約仕様 `OrderSaga.*` の模倣関係（`REF-AGG-EXEC`）を証明 | `lake build` 1,311 ジョブ |
| 実装の証明（leanfran） | TS・Go・Rust の 3 言語すべてで全集約（注文・在庫・決済、値オブジェクト 6 型の DP 含む）の証明義務を証明 | TS 137/137・Go 138/138・Rust 127/127 |
| Rust の翻訳（Aeneas 単独） | 対象 25 関数がすべて透明な Lean 定義に翻訳 | 25/25 透明・公理 3 件のみ |
| MBT（3 言語） | TS・Go・Rust すべてで外殻とモデルの抽象状態が一致 | 350 トレース・20,350 状態 |

### 網羅表から読み取れる残存ギャップ・対象外

`chain/lean`（`REF-AGG-EXEC`）および Go の在庫中核（`INV-INV-001〜003`・`REF-CORE-INV`）の証明が揃ったことで、未実行および実装欠落によるギャップは解消されました。現在残っているのは、モデルの抽象化・ツール制約・実行上限に由来する以下の項目です。

| 区分 | 対象 | 状況・理由 |
|---|---|---|
| **一部のみ** | `INV-ORD-001`（モデル検査） | モデルが金額を持たないため数量のみ検査 |
| **未完了（上限超過）** | 最大インスタンスの時相論理・Apalache 深さ 16 | 1 コマンドの実行上限を超えるため `incomplete`（`documented`） |
| **対象外** | `EVC-001〜004`（仕様の証明） | Veil が定数集合上の時相量化子を未サポート |
| **対象外** | `INV-PAY-001`, `INV-INV-002`（モデル検査） | 金額なし／構造（注文 ID キーの写像）により自明 |

---

## 5. ツールの差し替え実証（TLC 単独アダプター）

Quint の `verify` を使わず、`java tlc2.TLC` で TLA+ を直接検査する `tlc` アダプターを追加しました。

- **変更した箇所**: `src/adapters/tlc.ts` の追加と `verification.yaml` への証拠 2 件（正常系 + B3 対照）の追記のみ。
- **変更しなかった箇所**: `properties`・`lanes`・`plan`・網羅表生成コード（`src/coverage.ts`）は一切変更なし。
- **結果**: 網羅表の「複数ツールで検証した性質」に `tlc` が `quint tlc` / `apalache` / `simulator` / `lean veil` と並んで表示され、状態数（3,535・深さ 27）も `quint verify --backend tlc` と完全一致しました。

---

## 6. 不具合を注入した負の対照（13/13 検出成功）

「壊した仕様・証明・実装を本当に `failed` として検出できるか」を検証するため、バグや `sorry` を入れた 13 件の対照（`expect: failed`）を実行し、**13 件すべてで期待どおり `failed`（`control: ok`）** となることを確認しました。

| ツール | 証拠 ID | 注入した不具合 | 検出した性質 | 結果 |
|---|---|---|---|---|
| Quint (TLC) | `quint-tlc-broken-b1` | B1: 結果不明を与信失敗扱いし引き当て戻し | `SAF-003` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b2` | B2: 結果不明を与信成功扱いし確定 | `SAF-002` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b3` | B3: 重複した売上確定で二重課金 | `SAF-001` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b4` | B4: 戻し時に記録を消し重複依頼で再引当 | `SAF-004` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b5` | B5: 結果不明後に確定結果を無視 | `EVC-004` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b6` | B6: キャンセルを記録するだけで補償しない | `EVC-002` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-broken-b7` | B7: 確定しても売上確定コマンドを送らない | `EVC-003` | `failed` (`ok`) |
| Quint (TLC) | `quint-tlc-without-fairness` | 公平性仮定（ASM）を外す | `EVC-001` | `failed` (`ok`) |
| TLC 単独 | `tlc-direct-broken-b3` | B3: 重複した売上確定で二重課金 | `SAF-001` | `failed` (`ok`) |
| Lean (Veil) | `lean-spec-control-sorry` | `SAF_003` の証明を `sorry` に置換 | `SAF-003` | `failed` (`ok`) |
| Lean (Veil) | `lean-spec-control-broken-model` | 決済が 2 回目の売上確定を受理するモデル | `SAF-001` | `failed` (`ok`) |
| BDD (Cucumber.js) | `bdd-ts-negative` | 外殻の `Confirm` 配送を意図的に落とす | `CONF-BDD` | `failed` (`ok`) |
| PBT (fast-check) | `pbt-control` | 金額計算を `quantity + UNIT_PRICE` に壊す | `INV-ORD-001` | `failed` (`ok`) |

---

## 7. extended-srs 本体への取り込み案

本 PoC では `schema/`・`extended-srs-core/`・`mcp-server/` を変更していません。本体へ取り込む場合は以下の責務分離を提案しています。

| コンポーネント | 取り込む内容 |
|---|---|
| **Schema** | `verification.schema.json` を追加し、`srs.md` の `manifest` から別ファイルとして参照。共通の結果語彙（`result`・`strength`・`execution.mode`）を固定 |
| **core** | `validateVerificationFile`（Schema + 参照検査）と `verificationCoverage`（網羅・ギャップ算出の純粋関数）を提供。ツール別アダプターは core に入れず、`Outcome` 型のみを定義 |
| **MCP** | `verification_status`・`verification_gaps`・`verification_record` を追加。ツールの実行自体は MCP の外（手元・CI）で行い、MCP は記録と照会に徹する |
