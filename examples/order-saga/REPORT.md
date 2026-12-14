<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 注文サーガ形式検証 PoC 最終報告書

対象: CoLLMate 林様  
題材: `examples/order-saga`（商品注文サーガ）  
位置づけ: extended-srs 本体（Schema・core・MCP）へ形式検証・検証記録の仕組みを取り込むかの判断材料

> [!NOTE]
> **本体取り込み・移行済み（Issue #26 / Issue #59）**: 本 PoC で実証した仕組みは extended-srs 本体（Schema・`extended-srs-core`・`mcp-server` 第 1 段/第 2 段）および 5 つの外付けアダプター（`adapters/{quint,mbt,lean,bdd-e2e,pbt-mutation}`）として実装され、`examples/order-saga/` も手書きの巨大 `verification.yaml` / `verification/` を廃止し、`srs.md` 正本（`manifest.verification_evidence_dir`・`system_properties`・`formal_models`・`AC-*`・`verification-policy`）＋機械生成証拠（`.verification/evidence/*.json`）＋MCP 運用へ移行済みである。以下は PoC 時点の実測記録を含む報告書である。

---

## 1. 結論・判断サマリ（エグゼクティブサマリ）

### なぜ形式検証を入れるのか、そして何を確認できたか

自然言語の仕様書と通常のテストだけでは、分散トランザクションのバグ（二重課金・在庫不整合・放置された与信など）を本番前に取り切れない。並行注文・タイムアウトによる結果不明・重複配送・確定前キャンセルが重なると、仕様書自身の不変条件の抜け漏れも起きやすい。

本 PoC では商品注文サーガを題材に、次の 2 点を検証した。第一に、形式検証で問題を未然に検出し、修正後に再検証で解消を確かめられるか。第二に、extended-srs の要求から仕様・実装の核・副作用の外殻まで、検証チェーンの全段階がつながるかである。

- **未然検出と解消の実証**:
  - 典型的な設計・実装欠陥を注入した否定対照 **11/11 件** をモデル検査と定理証明で未然に検出し、正常版で全件の解消を確認した。
  - PoC の作業中にも、形式検証を通じて実際の問題 **4/4 件**（仕様の不変条件の抜け漏れ、集約横断の暗黙条件の不足、MBT の検証の穴、ツール側の偽陽性）を早期に発見し、すべて検証で解消を確認した。
- **4 段階の検証チェーンの接続**: **4 段階すべてが実モデルと 3 言語（TypeScript・Go・Rust）の実装でつながった。**

| 検証の段 | 結果 | 主な根拠 |
|---|---|---|
| ① 要求 → モデル検査（`srs.md` → Quint / TLC） | **到達** | 状態性質 21 件を 3 構成（最大 1,456,910 状態・深さ 40）で全状態検査し違反なし。時相論理は 2 構成で違反なし |
| ② 仕様の証明（Quint → Veil → 実行可能 Lean） | **到達** | `order_saga.qnt` を変更せずに Veil に埋め込み、SAF-001〜004 を全定数について証明。実行可能遷移関数 `execStep`（18 コマンド）との両方向詳細化を証明 |
| ③ 遷移関数 ⇄ 集約仕様 ⇄ 3 言語の核（Lean / leanfran / Aeneas） | **到達** | `execStep` と集約 Lean 仕様 `OrderSaga.*` の模倣関係 `REF-AGG-EXEC` を証明。値オブジェクト 6 型（`OrderId`・`CustomerId`・`Sku`・`PaymentId`・`Quantity`・`Money`）を Domain Primitive 化した 3 集約 × 3 言語の実装の核を全証明義務で証明（TS 137/137・Go 138/138・Rust 127/127） |
| ④ 副作用の外殻（Quint トレース → 3 言語 MBT） | **到達** | 350 トレース・20,350 状態（20,000 ステップ）を TS・Go・Rust の外殻で再生し、全ステップで抽象状態が一致 |
| ツールとの疎結合（`verification.yaml` + 9 アダプター） | **実証** | extended-srs 本体を無変更のまま 31 性質・46 証拠を集約。TLC 直叩きアダプターの差し替え、`srs.md` GWT 12 シナリオの BDD 接続（TS/Go/Rust）、3 言語 PBT（`fast-check` / `rapid` / `proptest`）による副作用の外殻ミューテーションスコア改善（TS 78.88% → 89.44% / Go 56.00% → 88.00% / Rust 93.02% → 97.67%）、否定対照 13/13 の失敗検出を確認 |

### 一方で残る境界（隠さず示すべき制約）

検証チェーンはつながったが、実運用へそのまま持ち込めない境界も明確になった。

1. **時相性質（結果整合 `EVC-001〜004`）は Lean/Veil で証明できていない**: Veil が定数集合上の時相量化子を未サポートのため対象外。現在はモデル検査（TLC）で担保している。
2. **モデルの抽象化と実行上限による境界**: Quint モデルは金額を持たないため、`INV-ORD-001` のモデル検査は数量のみ（一部）、`INV-PAY-001` はモデル検査対象外。また最大構成（注文 3・在庫 2）の時相モデル検査と Apalache 深さ 16 は実行上限を超過し未完了（不変条件形 `_quiescent` では全状態検査済み）。
3. **ツールチェーンの制約と学習コスト**: leanfran は Lean v4.35.0 固定であり、TS・Go・Rust それぞれに言語サブセット制約と回避策が必要。Rust は `String` の 2 関数（`clone` / `==`）を手書き公理として信頼する前提が残る。

### 推奨する判断

extended-srs 本体には特定の形式手法ツールを入れず、ツールに依存しない検証記録層（契約・鮮度管理・MCP 照会）だけを取り込む方針を提案する。個別ツールとの連携は外付けの公式アダプター集と AI 用 Skill に分離し、利用者がプロジェクトや集約のリスクに応じて **Lv.0〜Lv.4 の段階導入**（既存検証 → BDD・PBT → ミューテーションテスト → モデル検査・MBT → Lean 証明）を選べる形にする。形式検証ツール自体は変化が速く制約も大きいため、本体は要求 ID と検証証拠を結ぶ記録基盤に徹しつつ、自動生成・鮮度検知・承認ゲート統合で使いやすさを高めるのが安全である。

---

## 2. なぜ extended-srs に形式検証を入れるのか：未然に検出できた問題と解消のシナリオ

### 課題: 自然言語 SRS と通常テストだけでは足りない理由

extended-srs は要求仕様を構造化するが、仕様どうしの矛盾や並行実行時の状態遷移の破綻までは自動検出しない。特に注文サーガのような分散トランザクションでは、複数注文の在庫競合、決済代行サービスのタイムアウト（結果不明）、ネットワークの再試行・重複配送、確定前キャンセルが同時に起きる。

こうした組み合わせは通常のレビューや単体テストでは網羅しにくく、本番環境で二重課金・在庫の不整合・補償漏れとして顕在化する。形式検証を導入する目的は、**コードを書く前・出荷する前の段階でこれらの欠陥と仕様の抜け漏れを機械的に検出し、修正後に再検証で解消を確認すること**にある。

```mermaid
flowchart LR
    A["要求仕様 srs.md<br/>INV / SAF / EVC / ASM"] --> B["形式検証の実行<br/>モデル検査 / Lean 証明 / MBT"]
    B -->|"欠陥・抜け漏れを検出<br/>否定対照 11/11 + 実発見 4/4"| C["仕様・実装・検証を修正<br/>補助条件追加 / ステップ補強 / 検査強化"]
    C -->|"再検証"| B
    B -->|"違反 0 件・全証明義務合格"| D["解消を確認<br/>verification.yaml に証拠を記録"]
```

本 PoC で確認できた「未然検出 → 解消」の実績は、**① 意図的に注入した欠陥の検出テスト（否定対照）** と **② 作業中に実際に発覚した問題** の 2 層に分けて整理する。

### ① 典型的な設計・実装欠陥の検出テスト（否定対照）: 11/11 件を未然に検出し、正常版で全件解消を確認

実運用で起きうる設計・実装ミスや証明の抜けを 11 件の否定対照（`expect: failed`）として注入した。すべてのケースで対応する性質の違反として機械的に検出でき、正常版では全状態検査（3,535 状態・1,456,910 状態）と Lean 証明で違反 0 件を確認している。

| 証拠 ID | ツール | 想定される実運用トラブル（注入した欠陥） | 未然に検出した性質 | 正常版での解消確認 |
|---|---|---|---|---|
| `quint-tlc-broken-b1` | Quint (TLC) | B1: 結果不明を与信失敗扱いし、与信が残るまま在庫を戻す | `SAF-003` 違反を検出 | 全状態検査・Veil 証明で解消 |
| `quint-tlc-broken-b2` | Quint (TLC) | B2: 結果不明を与信成功扱いし、未承認の注文を確定する | `SAF-002` 違反を検出 | 全状態検査・Veil 証明で解消 |
| `quint-tlc-broken-b3` | Quint (TLC) | B3: 重複した売上確定コマンドで二重課金する | `SAF-001` 違反を検出 | 全状態検査・Veil 証明で解消 |
| `quint-tlc-broken-b4` | Quint (TLC) | B4: 引当戻し時に記録を消し、重複依頼で在庫を再引当する | `SAF-004` 違反を検出 | 全状態検査・Veil 証明で解消 |
| `quint-tlc-broken-b5` | Quint (TLC) | B5: 結果不明の記録後、確定した問い合わせ結果を無視する | `EVC-004` 違反を検出 | 時相モデル検査で解消 |
| `quint-tlc-broken-b6` | Quint (TLC) | B6: `AUTHORIZED` でのキャンセルを記録するだけで補償しない | `EVC-002` 違反を検出 | 時相モデル検査で解消 |
| `quint-tlc-broken-b7` | Quint (TLC) | B7: 注文確定後に売上確定コマンドを送らず売上が宙に浮く | `EVC-003` 違反を検出 | 時相モデル検査で解消 |
| `quint-tlc-without-fairness` | Quint (TLC) | 公平性仮定（ASM）が成り立たないとき注文が終了しない | `EVC-001` 違反を検出 | 公平性仮定のもとで解消 |
| `tlc-direct-broken-b3` | TLC 単独 | B3: 重複した売上確定コマンドで二重課金する（ツール差し替え） | `SAF-001` 違反を検出 | TLC 単独検査で解消 |
| `lean-spec-control-sorry` | Lean (Veil) | `SAF_003` の証明に未証明の `sorry` が混入する | `SAF-003` 失敗を検出 | `sorry` 不在の全証明で解消 |
| `lean-spec-control-broken-model` | Lean (Veil) | 決済が 2 回目の売上確定を受け付けるモデル | `SAF-001` 失敗を検出 | Veil 全定数証明で解消 |

### ② PoC の作業中に形式検証で実際に発覚し、検証を通じて解消できた問題: 4/4 件

意図的なテストだけでなく、PoC の実装・証明作業そのものの中で、通常のテストやレビューでは気づかなかった 4 件の問題が形式検証によって実際に発覚した。いずれも修正後に再検証で解消を確認している。

| # | 発覚した問題 | どの検証で発覚したか | 解消策と再検証の結果 |
|---|---|---|---|
| 1 | **要求仕様（`srs.md`）の不変条件の抜け漏れ**: `INV-ORD-001〜009` をすべて満たす状態から `recordReleased` を呼ぶと `INV-ORD-008` を破る反例が存在した（モデル検査では到達不能なため表に出なかった） | Lean による集約仕様の帰納証明（反例を定理 `invariants_alone_not_inductive` として記録） | 補強条件 `aux_ord_compensating_declined` を追加して帰納法を閉じ、3 言語の証明義務に反映。`srs.md` への仕様フィードバック案として記録した |
| 2 | **集約横断の暗黙の整合条件の不足**: `SAF-001〜004` の記述だけでは帰納証明が成り立たず、注文状態とネットワーク上のメッセージ間の暗黙の前提が仕様上不足していた | Veil による全定数の安全性帰納証明 | 注文ごとの補助事実 25 件とメッセージごとの事実 11 種を明文化して補強し、事前に TLC で確認したうえで `SAF-001〜004` の全定数証明を完了した |
| 3 | **外殻 MBT で実運用バグを見逃す検証の穴**: 決済代行サービス未決定時の問い合わせを「拒否」と誤判定する壊れた外殻（`SAF-004` 違反＝不成立注文に有効与信が残る）を、当初のモデルトレースが見逃した | 壊した外殻に対する MBT 再生テスト | 状態を変えないステップ 6 種を `order_saga_mbt.qnt` に追加。壊した外殻が `queryBeforeDecision` で確実に失敗することを確認し、正常な 3 言語外殻で 350 トレース（重複配送 2,910 回・拒否キャンセル 2,915 回込み）の全一致を確認した |
| 4 | **ツール側の偽陽性の罠**: `leanfran check` が証明ファイルのビルドに失敗しても終了コード 0 を返すため、そのままでは証明失敗を見逃す危険があった | アダプター検証と `sorry` 混入テスト | `leanfran` アダプターで `lake build Proofs.*` の成功、証明義務数と `expected_obligations` の一致、`sorry` 警告（単一・逆引用符とも）の不在を必須化し、偽陽性を防いだ |

---

## 3. 題材と用語の整理

### 題材: 商品注文サーガ

注文を受け付けると **在庫引当 → 与信 → 注文確定（ピボット）** の順に進み、確定後に売上確定が追いつく。与信失敗または確定前キャンセル時は補償（与信取消・在庫戻し）を行う。

```mermaid
sequenceDiagram
    participant C as 顧客
    participant O as 注文 Order
    participant I as 在庫 Inventory
    participant P as 決済 Payment
    participant G as 決済代行サービス
    C->>O: 注文する（RESERVING）
    O->>I: 引当依頼
    I-->>O: 引当成功（不足なら不成立）
    O->>P: 与信依頼（AUTHORIZING）
    P->>G: 与信
    alt 承認
        G-->>P: 承認
        P-->>O: 与信成功（AUTHORIZED）
        O->>O: 確定（CONFIRMED・ピボット）
        O->>P: 売上確定（成功まで再試行）
    else 拒否
        G-->>P: 拒否
        P-->>O: 与信失敗（COMPENSATING）
        O->>I: 引当戻し
        I-->>O: 戻し済み（FAILED）
    else 結果不明（タイムアウト）
        P->>G: 状態問い合わせで成功/失敗を確定
    end
```

- **範囲に含めたもの**: 有限在庫の取り合い、与信の 3 結果（承認・拒否・結果不明）、メッセージの重複と再試行、確定前キャンセル。
- **範囲外としたもの**: 返金、確定後キャンセル、分納、配送。
- **集約の構成**: 1 回の操作で更新できるのは 1 集約のみ（`C-001`）。注文 `Order`（`INV-ORD-001〜009`）、在庫 `Inventory`（`INV-INV-001〜003`）、決済 `Payment`（`INV-PAY-001〜003`）の 3 集約。

### 用語の区別

extended-srs の要求記述と形式検証を対応づけるため、性質を次の 3 種類に厳密に区別した。集約をまたぐ性質を「不変条件」とは呼ばない。

| 用語 | ID 接頭辞 | 定義 | 本 PoC の件数 |
|---|---|---|---|
| **不変条件** | `INV-*` | 1 つの集約の内部で、どの時点でも常に成り立つ条件 | 15 件（注文 9・在庫 3・決済 3） |
| **安全性** | `SAF-*` | 集約をまたぐ性質のうち、途中のどの状態でも破られてはいけないもの（例: 二重課金禁止） | 4 件（`SAF-001〜004`） |
| **結果整合** | `EVC-*` | 集約をまたぐ性質のうち、途中では食い違ってよいが、前提（`ASM-001〜005`）のもとでいずれ必ずそろうもの | 4 件（`EVC-001〜004`） |

これに加え、検証チェーンのつなぎ目と外殻・BDD 一致を表す 8 性質（`REF-EXEC`, `REF-AGG-EXEC`, `REF-CORE-ORD`, `REF-CORE-INV`, `REF-CORE-PAY`, `TRANS-CORE-RS`, `CONF-SHELL`, `CONF-BDD`）を定義し、合計 **31 性質** を管理対象とした。

---

## 4. 4 段階の検証チェーンと検証結果

### 検証チェーンの全体像

3 言語とも、実装を純粋関数の核（状態とコマンドから次の状態とイベントを返す）と、副作用の外殻（並行処理・再試行・外部 I/O）に分けた。核は Lean で証明し、外殻は Quint のトレース再生（MBT）、`srs.md` の GWT から自動生成した `.feature` による 3 言語 BDD、3 言語 PBT、およびミューテーションテストで検証した。

```mermaid
flowchart TD
    S["① srs.md の要求 ID・GWT（12 件）<br/>INV 15 / SAF 4 / EVC 4 / ASM 5 / acceptance_criteria 12<br/>（extended-srs validate 済）"]
    F[".feature 自動生成（GWT 12 件）<br/>UC-001(5) / UC-002(7) 鮮度検査 --check"]
    Q["② Quint モデル order_saga.qnt<br/>TLC / Apalache / Simulator / quint test (12/12)"]
    V["③ Veil 埋め込み<br/>SAF-001〜004 全定数証明"]
    E["④ 実行可能 Lean 遷移関数<br/>execStep（18 コマンド）"]
    A["⑤ 集約 Lean 仕様 OrderSaga.*<br/>INV 15 件の保存証明"]
    H["⑥ 3 言語の集約の核（全 6 DP）<br/>TS 137 / Go 138 / Rust 127 証明義務"]
    M["副作用の外殻<br/>MBT 350 本 / BDD 12/12 / PBT / ミューテーション改善"]
    Y["verification.yaml + 9 アダプター<br/>31 性質・46 証拠・否定対照 13/13"]

    S -->|"性質 ID 対応<br/>(quint tlc / Apalache / tlc2)"| Q
    S -->|"GWT 12 件から自動生成"| F
    F -->|"GWT 到達性<br/>(quint test 12/12)"| Q
    F -->|"3 言語 BDD 12/12<br/>(Cucumber / Godog / cucumber-rs)"| M
    Q -->|"変更せずに埋め込み<br/>(Veil / quint_module)"| V
    V -->|"両方向詳細化 REF-EXEC<br/>(Lean 4.35)"| E
    E -->|"模倣証明 REF-AGG-EXEC<br/>(Lean 4.35)"| A
    A -->|"leanfran / Charon+Aeneas"| H
    S -->|"INV を直接記述"| A
    Q -->|"ITF トレース 350 本 + PBT・変異テスト<br/>(quint-connect / ITF / fast-check / Stryker 等)"| M
    M -->|"実行時に集約コアを呼ぶ"| H
    S -.->|"疎結合で集約"| Y
```

### 実測サマリ（`verification.yaml` / `coverage.md` 準拠）

管理対象 **31 性質** に対し **46 件の証拠** を記録している（実実行ログから取得 42 件、既存記録の転記 `documented` 4 件、未実行 `not-run` 0 件）。

| 検証の段 | ツール | 対象・規模 | 結果 | 補足 |
|---|---|---|---|---|
| **モデル検査（全状態）** | `quint tlc` 0.35.0 | `order_saga_single`（注文 1・在庫 1） | 合格（80 状態・深さ 14） | 不変条件・時相論理とも違反なし |
| **モデル検査（全状態）** | `quint tlc` 0.35.0 | `order_saga_verify`（注文 2・在庫 1） | 合格（3,535 状態・深さ 27） | 不変条件・時相論理とも違反なし |
| **モデル検査（全状態）** | `quint tlc` 0.35.0 | `order_saga_run`（注文 3・在庫 2） | 不変条件 合格（1,456,910 状態・深さ 40） | 時相論理は上限超過で未完了（約 66%・深さ 28 まで違反なし） |
| **モデル検査（有界/標本）** | Apalache / Simulator | `verify` 深さ 6 / `run` 10,000 回 | 合格 | Apalache `single` 深さ 16 は上限超過で未完了（状態 0〜14 合格） |
| **モデル検査（差し替え）** | `tlc` 単独（`tlc2`） | `order_saga_verify` SAF-001〜004 | 合格（3,535 状態・深さ 27） | Quint を介さず直接検査し状態数が完全一致 |
| **仕様の証明（安全性）** | `lean veil` (Lean 4.35.0) | `order_saga`（全定数値） | 証明（4/4: `SAF-001〜004`） | `EVC-001〜004` は Veil 制約により対象外 |
| **仕様の証明（集約）** | `lean` 4.35.0 | `OrderSaga.*`（3 集約・16 振る舞い） | 証明（`lake build` 15 ジョブ） | 注文 8・決済 6・在庫 2 の全振る舞いで INV 15 件を保存 |
| **遷移関数の詳細化** | `lean` 4.35.0 | `execStep`（コマンド 18 種） | 証明（`REF-EXEC`, 1,295 ジョブ） | `step_refines` / `step_complete` 等。標準公理 3 つのみ |
| **遷移関数と集約のつなぎ** | `lean` 4.35.0 | `OrderSagaChain.Saga.reachable_sim` | 証明（`REF-AGG-EXEC`, 1,314 ジョブ） | 集約に触れる 16 種すべてが対応する集約振る舞いと一致 |
| **実装の証明（TS）** | `leanfran` 0.16.0 | `impl/ts`（3 集約） | 証明（137/137 証明義務） | 注文 90・決済 30・在庫 17（6 DP 含む） |
| **実装の証明（Go）** | `leanfran` 0.16.0 | `impl/go`（3 集約） | 証明（138/138 証明義務） | 注文 90・決済 30・在庫 18（6 DP 含む） |
| **実装の証明（Rust）** | `leanfran` + Charon/Aeneas | `impl/rust`（3 集約） | 証明（127/127 証明義務） | 注文 90・決済 26・在庫 11（共有 6 DP 含む） |
| **Rust 翻訳の単独確認** | Charon 0.1.313 + Aeneas | `impl/rust` 対象 25 関数 | 合格（25/25 透明定義） | 公理は許可リストの 3 件（`String::clone`, `==`, `new`）のみ |
| **外殻の MBT（3 言語）** | `quint mbt` / `quint-connect` | TS・Go・Rust 外殻 | 合格（350 本・20,350 状態） | 重複配送 2,910 回・拒否キャンセル 2,915 回を含め全一致 |
| **GWT 受け入れ基準（Quint + 3 言語 BDD）** | `quint test` / Cucumber.js / Godog / cucumber-rs | `srs.md` の UC-001（5 件）・UC-002（7 件） | 合格（12/12 × Quint・TS・Go・Rust） | `srs.md` から `.feature` を自動生成し、鮮度検査（`--check`）と負の対照（Confirm 欠落で 4 件失敗）を含め検証 |
| **3 言語 PBT + 副作用の外殻ミューテーション** | `fast-check` / `rapid` / `proptest` + StrykerJS / gremlins / cargo-mutants | TS・Go・Rust 外殻および 6 DP 境界 | 合格（スコア改善を確認） | TS 78.88% → 89.44%（288/322）、Go 56.00% → 88.00%（22/25）、Rust 93.02% → 97.67%（42/43） |
| **否定対照** | Quint / TLC / Lean / BDD / PBT | 意図的に壊した 13 ケース | **13/13 検出（`control: ok`）** | 形式検証 11 件（B1〜B7・公平性除去・TLC B3・`sorry`・二重確定）＋BDD 1 件＋PBT 1 件 |

---

## 5. 各段の手間・限界・残る切れ目（率直な評価）

PoC を通じて判明した、作業時に障害となった点・回避できた点・今も残る境界を整理する。

### 5.1 仕様と証明の境界

- **Veil での時相性質（`EVC-001〜004`）未対応**: Veil が定数集合上の時相量化子を埋め込めないため、結果整合の Lean 証明は対象外とした。インスタンス固定や量化を外した書き換えを行わない限り、この段はモデル検査（TLC）に依存する。
- **モデル範囲と実行上限**: Quint モデルは金額を持たないため、`INV-ORD-001` のモデル検査は数量のみの部分検証、`INV-PAY-001` は対象外、`INV-INV-002` は注文 ID キーの写像構造で自明のため対象外とした。また最大構成（`order_saga_run`）の時相モデル検査および Apalache 深さ 16 は 1 コマンドの実行上限を超過して打ち切った。

### 5.2 実装の証明（leanfran・Aeneas）における言語別制約

- **ツール基盤の制約**:
  - leanfran 0.16.0 は Lean v4.35.0 固定であり、アップデート追従に制約がある。
  - 検証チェーンの結合強度には差がある。③〜⑤（Veil → `execStep` → `OrderSaga.*`）は単一 Lean ビルド内の定理 `reachable_sim` で結ばれる一方、⑤⇄⑥（`OrderSaga.*` ⇄ 各言語の核）は共通パッケージの同じ定数を介した別ビルドでの検査であり、固定幅整数の範囲やスライス長上限などホスト表現の前提はモデル外に残る。
- **言語ごとの制約と回避コスト**:
  - **TypeScript**: 文字列リテラルから列挙値を作れない、型引数を持つ型を leanfran が抽出できない、オブジェクトスプレッド不可などの制約があり、単相の型と文字列名テーブルで回避した。
  - **Go**: 構造体スライスへの `append` 不可・`Option` やポインタ不可・ランダムテストの入力戦略差し替え不可。在庫集約は記録を 3 つのスカラー配列（注文 ID・数量・状態番号）に分割し、前提を `ensures` の前件へ移すことで 18/18 証明義務（`NewOrderId`・`NewSku`・`NewQuantity` 含む）を証明した。
  - **Rust（Charon / Aeneas）**: `String::clone` と `String == String` が翻訳されず手書き公理（`External.lean`）として信頼する前提が残る。また `Vec` を返す関数は `refines` で直接結べず、`ensures(spec = ...)` で抽象化関数を介した等式とした。在庫の証明量は TypeScript の約 1.7 倍（約 400 行）を要した。

### 5.3 外殻の MBT とドライバーのコスト

- **ドライバーの分断**: `quint-connect` 0.1.2 は Rust 専用であり、保存済みトレースの読み込み API が非公開のため、同じシードと引数で再生成して `trace-manifest.json` と照合する運用とした。TypeScript と Go は ITF トレース再生ドライバーを自作した。

---

## 6. ツールとの疎結合アーキテクチャ

本 PoC では `schema/`・`extended-srs-core/`・`mcp-server/` を一切変更せず、`examples/order-saga/verification.yaml` と 9 つのアダプターで **ツールに依存しない検証記録層** を構築した。さらにミューテーションテストで副作用の外殻のテストの穴（`FakeGateway.decide` の順序外・重複ガード、外殻境界の不正 DP 入力、Quint モデルが抽象化していた `quantity * UNIT_PRICE` の金額計算）を実測で特定し、3 言語の PBT（`fast-check` / `pgregory.net/rapid` / `proptest`、`strength: sampled`）で塞ぐことで、TS 78.88% → 89.44%・Go 56.00% → 88.00%・Rust 93.02% → 97.67% へ改善することを実証した。

```mermaid
flowchart LR
    SRS["srs.md<br/>要求・性質 ID"]
    VY["verification.yaml<br/>properties / lanes / plan / evidence"]
    COV["coverage.md<br/>網羅表（自動生成）"]
    subgraph Adapters["9 アダプター (keep / parse / version)"]
        A1["quint"]
        A2["tlc（単独）"]
        A3["lean"]
        A4["leanfran"]
        A5["aeneas"]
        A6["mbt"]
        A7["bdd"]
        A8["pbt"]
        A9["mutation"]
    end
    SRS -->|性質 ID で参照| VY
    Adapters -->|共通 Outcome| VY
    VY -->|生成| COV
```

### 疎結合を成り立たせた設計原則

1. **ツール名は `evidence` に閉じ込める**: `properties`（性質）・`lanes`（検証の段）・`plan`（必要条件）にはツール名を書かない。
2. **結果と強さを分離する**: `result`（`proved` / `passed` / `failed` / `incomplete` / `error` / `not-run` / `out-of-scope`）と `strength`（`proof` / `exhaustive` / `bounded` / `sampled` / `check`）を分け、異なるツールの証拠を同じ網羅表で比較可能にした。
3. **ツール差し替えの実証（TLC 単独アダプター）**: Quint を介さず `java tlc2.TLC` で TLA+ を直接検査する `tlc` アダプターを追加した際、`properties`・`lanes`・`plan`・網羅表生成コードは一切無変更で、`order_saga_verify` の状態数（3,535・深さ 27）が `quint tlc` と完全一致した。

---

## 7. extended-srs 本体への拡張提案 — 利用者目線の段階導入モデルと道具立て

本 PoC では検証チェーンの全段階をつなぐ実証として 9 つのツールを連携させたが、実運用のすべてのプロジェクトや集約に「全部入り」を強制すると導入障壁が高すぎる。extended-srs の利用者が対象ドメインの重要度とリスクに応じて検証の深さを選べる **Lv.0〜Lv.4 の段階導入モデル** と、疎結合を保ったまま使いやすくするための **5 つの道具立て** を提案する。

### 7.1 5 段階の段階導入モデル（Lv.0〜Lv.4）

チームは既存の `srs.md` 運用（Lv.0）から始め、形式手法の学習コストをかけずに効果が出る Lv.1・Lv.2 を先に導入し、分散・並行の難所やクリティカルコアだけに Lv.3・Lv.4 を適用できる。

| 段階 | 位置づけ | 実施内容と代表的なツール | 形式手法の要否 |
|---|---|---|---|
| **Lv.0** | 既存 Extended SRS | `srs.md` の構造・参照整合性検証（`validate_extended_srs` / `check_consistency`） | 不要 |
| **Lv.1** | すぐ使える検証 | `srs.md` の GWT（`acceptance_criteria`）から `.feature` を自動生成して BDD 実行（Cucumber / Godog / cucumber-rs）。値オブジェクト・不変条件に PBT（`fast-check` / `rapid` / `proptest`）を適用 | 不要 |
| **Lv.2** | テスト品質の裏付け | ミューテーションテスト（StrykerJS / gremlins / cargo-mutants）でテストの穴を可視化し、PBT や単体テストを補強 | 不要 |
| **Lv.3** | 分散・並行の難所 | Quint によるモデル検査と、モデルトレースの実装外殻への再生（MBT） | モデル記述のみ |
| **Lv.4** | クリティカルコア | Lean / leanfran / Aeneas による仕様・実装の数学的証明 | 定理証明が必要 |

### 7.2 ブラウンフィールド（既存システム）での適用アプローチ

ここまでの段階導入モデルは新規開発（グリーンフィールド）でそのまま適用しやすい。一方、既存システム（ブラウンフィールド）へ本アプローチを持ち込む場合は、適用の線引きと手順の工夫が必要になる。以下に、既存システムで使う場合の現実的な適用アイデアを整理する。

#### 前提の線引き：既存コードへ直接は載せない

設計思想の異なる既存コードに、Quint・MBT や Lean 実装証明をそのまま当てはめるのは現実的でない。既存システムでは集約境界が明確に分かれておらず、DB・ORM・外部 I/O と状態遷移の判断が絡み合っていることが多い。また、MBT に必要な観測点やコマンド境界が揃っておらず、leanfran や Aeneas が求める言語サブセット制約にも合わないためである。

#### 現実解：Reverse Spec Flow 的な 2 段階アプローチ

そこで、コードスキャンによる仕様抽出（AWS の Reverse Spec Flow に近いリバースエンジニアリング）と、ストラングラー置換による局所的なグリーンフィールドへの持ち込みを組み合わせる 2 段階アプローチをとる。`extended-srs`（`srs.md`）と GWT 由来の BDD が、既存コードと新実装をつなぐ橋になる。

1. **フェーズ 1（ブラウンフィールド側：仕様抽出と外側の互換性ロック）**
   - システム全体を一気に扱わず、改修対象や過去の障害箇所など **重要な 1 境界（ホットスポット）** を選ぶ。
   - コードスキャンで既存コードから暗黙の業務ルール・ユースケース・例外・ドメイン境界を **`extended-srs`（`srs.md`）へ抽出**し、現行仕様（As-Is）を可視化する。
   - 既存コードへ直接当てる検証は、抽出した GWT（`acceptance_criteria`）から生成する **外側からの BDD（現行挙動の固定と互換性テスト）まで** と割り切る。既知の既存バグは `verification.yaml` に既知ギャップとして記録し、新規の退行だけを止めるラチェット運用で扱う。
2. **フェーズ 2（局所グリーンフィールド側：仕様整理とストラングラー置換実装）**
   - 抽出した `srs.md` をもとに仕様の抜け漏れや既存バグを整理（As-Is → To-Be）し、必要に応じて Quint モデルで仕様検証を行う。
   - 既存コード自体を無理に証明しようとせず、対象境界を **ストラングラー置換先（局所的なグリーンフィールド）** として新しく実装する。Functional Core / Imperative Shell と Domain Primitive で構造を揃えたうえで、重要度に応じて Lv.1〜Lv.4（PBT・ミューテーション・MBT・Lean 証明）を適用する。
   - 切り替え時は、フェーズ 1 で作った **同じ GWT → BDD を旧コードと新コードの両方に通して互換性を確認**し、安全に差し替える。

```mermaid
flowchart TB
    subgraph BF["フェーズ 1：ブラウンフィールド側（既存システム）"]
        LEG["既存コード<br/>（重要な 1 境界・ホットスポット）"]
        SCAN["コードスキャン<br/>（Reverse Spec Flow 的抽出）"]
        OLDBDD["外側からの BDD<br/>（現行挙動の固定・ラチェット運用）"]
        LEG --> SCAN
        OLDBDD -.->|"現行挙動を検証"| LEG
    end

    subgraph BR["橋渡し層（extended-srs）"]
        SRS_ASIS["srs.md（As-Is → To-Be）<br/>暗黙ルール・例外・GWT"]
        GWT["共通 GWT → .feature"]
        SRS_ASIS --> GWT
    end

    subgraph GF["フェーズ 2：局所グリーンフィールド側"]
        QUINT["Quint モデル検査<br/>（仕様の抜け漏れ整理）"]
        NEW["新実装（Functional Core /<br/>Imperative Shell + DP）"]
        LV["Lv.1〜Lv.4 検証<br/>（PBT / Mutation / MBT / Lean）"]
        QUINT --> NEW
        NEW -.->|"厳密に検証"| LV
    end

    SCAN -->|"仕様抽出"| SRS_ASIS
    GWT -->|"旧コードへ適用"| OLDBDD
    SRS_ASIS -->|"To-Be 整理"| QUINT
    GWT -->|"同じ BDD で互換性確認"| NEW
```

#### グリーンフィールドとブラウンフィールドの進め方の違い

| 観点 | グリーンフィールド（新規開発） | ブラウンフィールド（既存システム） |
|---|---|---|
| **起点** | 要件定義から `srs.md` を新規作成 | 重要な 1 境界を選び、コードスキャンで `srs.md`（As-Is）を抽出 |
| **既存コードへの適用範囲** | 該当なし | GWT 由来の外側 BDD（現行挙動の固定）とラチェット運用まで |
| **Lv.1〜Lv.4 の適用先** | 新規実装へ直接適用 | ストラングラー置換先（局所グリーンフィールド）へ適用 |
| **安全な切り替え手段** | 段階導入プリセットで検証を深める | 旧コードと新コードの両方に同じ GWT → BDD を通して互換性を確認 |

### 7.3 疎結合を保ったまま使いやすくする 5 つの道具立て

サンプルのようにツールを個別に繋ぐだけでは利用者の負担が残る。本体を特定ツールから独立させたまま実用性を高めるため、次の 5 点を備える。

1. **段階導入プリセット**: プロジェクト全体ではなく、重要な集約やユースケース単位で必要な段階（`plan`）を選べるようにする。決済や在庫の中核だけ Lv.3〜Lv.4 にし、周辺の CRUD 機能は Lv.0〜Lv.1 にとどめられる。
2. **`srs.md` からの自動生成・同期コマンド**: `srs.md` から `verification.yaml` の `properties` 雛形と Gherkin の `.feature` ファイルを自動生成・同期する。要求仕様から手作業で転記する手間と食い違いをなくす。
3. **鮮度管理（`stale` 検知）**: 各証拠に成果物ハッシュ（`artifact_hashes`）を記録し、`srs.md` や実装コードが変わった後に古い合格記録が残っている状態を `stale` として自動検知する。
4. **既存 Extended SRS 機能（承認ゲート・MCP）との統合**: 既存の `submit_for_review` に網羅状況・未検証ギャップ・`stale` 件数・ミューテーションスコアを自動添付する。また `get_unblocked_elements` と並ぶ MCP ツールとして `get_verification_gaps` と `record_verification` を設け、AI エージェントが不足検証を自律的に確認して埋められる導線を作る。
5. **本体（契約）と外付け公式アダプター集＋AI Skill の分離**: extended-srs 本体は `verification.yaml` のスキーマ、`Outcome` の共通契約、鮮度管理、MCP 照会に徹する。個別ツールとの連携は外付けの公式アダプター集、AI 用 Skill、CI テンプレートとして配布し、将来のツール交代にも本体無変更で追随できるようにする。

```mermaid
flowchart TB
    subgraph Ladder["利用者目線の段階導入モデル（集約・ユースケース単位で選択）"]
        L0["Lv.0 既存 Extended SRS<br/>validate / check_consistency"]
        L1["Lv.1 すぐ使える・形式手法不要<br/>GWT→.feature + BDD / PBT"]
        L2["Lv.2 テスト品質の裏付け<br/>ミューテーションテスト"]
        L3["Lv.3 分散・並行の難所<br/>Quint モデル検査 + MBT"]
        L4["Lv.4 クリティカルコア<br/>Lean / leanfran / Aeneas 証明"]
        L0 --> L1 --> L2 --> L3 --> L4
    end

    subgraph Core["extended-srs 本体（ツール非依存の契約）"]
        C1["verification-schema.json<br/>plan / properties / Outcome"]
        C2["鮮度管理（artifact_hashes / stale 検知）<br/>網羅・ギャップ算出（純粋関数）"]
        C3["承認ゲート統合（submit_for_review）<br/>MCP（get_verification_gaps / record_verification）"]
    end

    subgraph External["外付け公式アダプター集 + AI Skill + CI テンプレート"]
        E1["自動生成・同期 CLI<br/>srs.md → verification.yaml / .feature"]
        E2["Lv.1〜Lv.2 アダプター<br/>BDD / PBT / Mutation"]
        E3["Lv.3〜Lv.4 アダプター<br/>Quint / TLC / MBT / Lean / leanfran / Aeneas"]
    end

    Ladder -.->|"必要段階を plan で指定"| Core
    External -->|"共通 Outcome を記録"| Core
    Core -->|"未検証ギャップ・stale を通知"| External
```

### 7.4 コンポーネント別の具体案

現在の `extended-srs-dev` の構成（`schema/schemas/`、`extended-srs-core/src/`、`mcp-server/src/tools/`）に当てはめた拡張内容は次のとおりである。

| コンポーネント | 現在の構成（`extended-srs-dev`） | 提案する拡張内容 |
|---|---|---|
| **Schema** (`schema/`) | `schemas/manifest-schema.json`、`domain-model-schema.json`、`constraints-schema.json` 等 11 ファイル | 1. サイドカー用の `schemas/verification-schema.json` を新設し、共通語彙（`result` / `strength` / `execution.mode`）と `properties`・`lanes`・`plan`・`evidence`・`artifact_hashes` を定義<br>2. `manifest-schema.json` に検証記録ファイル（例: `verification.yaml`）への参照フィールドを追加<br>3. 集約横断の安全性（`SAF`）・結果整合（`EVC`）・前提（`ASM`）の公式な記述場所を `domain-model-schema.json` または `constraints-schema.json` に明確化 |
| **core** (`extended-srs-core/src/`) | `validation/validator.ts`、`aggregation/aggregator.ts`、`rules/`（Node.js I/O なしの純粋関数群） | 1. `validation/` に `validateVerificationFile`（JSON Schema 検証 + `srs.md` の性質 ID との参照整合性検査）を追加<br>2. `rules/` に純粋関数 `verificationCoverage`（性質 × 段の網羅表・ギャップ・`stale`・否定対照の算出）を追加<br>3. 外部アダプターが準拠する共通型 `VerificationOutcome` のみを公開し、ツール固有コードは入れない |
| **MCP** (`mcp-server/src/tools/`) | `validate.ts`, `consistency.ts`, `review.ts`, `lifecycle.ts`, `project.ts`, `history.ts` | 1. `tools/verification.ts` を追加し、`get_verification_gaps`（不足・対象外・`stale` 一覧）・`record_verification`（外部実行結果の `Outcome` 追記）を提供<br>2. 既存の `submit_for_review`（`review.ts`）に網羅状況・ギャップ・`stale`・ミューテーションスコアを自動添付し、`validate.ts` / `consistency.ts` から参照整合性を連動チェック<br>3. 重い検証コマンドの実行自体は MCP の外（手元・CI・外付けアダプター）に置き、MCP は照会と記録に徹する |

### 7.5 取り込みのステップ

1. **ステップ 1（最小契約と Lv.1〜Lv.2 導線）**: `verification-schema.json`、`manifest-schema.json` の参照、`extended-srs-core` の検証・網羅・`stale` 算出関数を追加し、外付け CLI として `srs.md` → `verification.yaml` / `.feature` 自動生成と Lv.1〜Lv.2 アダプター（BDD・PBT・ミューテーション）を整備する。
2. **ステップ 2（承認ゲート・MCP 統合）**: `mcp-server` に `get_verification_gaps` / `record_verification` を追加し、`submit_for_review` と連動させて AI エージェントが不足検証を自律的に埋められるようにする。
3. **ステップ 3（Lv.3〜Lv.4 向けの要求記述拡張と公式アダプター展開）**: 集約横断性質（`SAF` / `EVC` / `ASM`）の Schema 公式化と、Quint・MBT・Lean 系の外付け公式アダプター・AI Skill を展開する。

---

## 8. 林さんへの確認・次の判断事項

本 PoC の結果を踏まえ、以下の 3 点についてご判断をいただきたい。

1. **本体取り込みの採否と段階導入方針**:
   - 未然検出（否定対照 13/13 件＋実発見 4/4 件）と解消の実証、4 段階の検証チェーン、ツール非依存の検証記録層の成立を確認した。この結果をもって、Lv.0〜Lv.4 の段階導入モデルを前提に extended-srs 本体への取り込みを進めるか。
2. **取り込む場合の初期スコープ**:
   - **案 A（推奨・最小契約＋Lv.1〜Lv.2 導線）**: ステップ 1（Schema・core の契約と鮮度管理＋`srs.md` 自動生成と BDD・PBT・ミューテーションの外付けアダプター）から着手し、個別ツール本体は外に置く。
   - **案 B（承認ゲート・MCP 統合まで一括）**: ステップ 1 に加え、ステップ 2（`get_verification_gaps` / `record_verification` と `submit_for_review` 統合）までを一括で取り込む。
   - **案 C（見送り / PoC 止まり）**: 本体には取り込まず、`examples/order-saga` をリファレンス実装として保持する。
3. **PoC で見つかった仕様・運用上の改善点の扱い**:
   - `INV-ORD-001〜009` の帰納化で見つかった補強条件（`aux_ord_compensating_declined`）を `examples/order-saga/srs.md` に反映するか。
   - 記録の陳腐化を防ぐ成果物ハッシュ検証（`stale` 検知）を、ステップ 1 の必須要件に含めるか。

---

## 参考資料（本リポジトリ内）

- 要求仕様（最新の本体標準 Schema 準拠・唯一の正本）: [`srs.md`](srs.md)
- [5 種の検証アダプターの導入・実行手順](../../adapters/README.md)
- 検証チェーンの接続記録（④⇄⑤・Go 在庫）: [`chain/NOTES.md`](chain/NOTES.md)
- 集約の核と 3 言語証明: [`impl/NOTES.md`](impl/NOTES.md) / [`impl/README.md`](impl/README.md)
- 外殻と MBT: [`mbt/NOTES.md`](mbt/NOTES.md) / [`mbt/README.md`](mbt/README.md)
- 概要スライド・検証層資料: [`docs/overview.md`](docs/overview.md) / [`docs/verification-layer.md`](docs/verification-layer.md)
