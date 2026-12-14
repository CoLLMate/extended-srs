<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Generated from schema/ by schemadocs-generator/generate.py. Do not edit; change the schema and regenerate. -->

# 拡張SRS 検証ポリシー活用ガイド

本ガイドの AI 活用・自動化は、利用側のエージェントや実行環境で行う設計・運用例を含む。公式実装の提供範囲は [core](../../extended-srs-core/README.md) と [MCP サーバー](../../mcp-server/README.md) を参照する。

## 1. 検証ポリシーとは
### 1.1 定義と目的
検証ポリシー（`verification-policy`）は、SRS本体から自動導出される性質（集約不変条件・集約横断性質・前提・受け入れ条件）に対して、どの検証の段を必須とするか、モデル検査の境界をどう切るか、どの実装ターゲットを対象とするかを数十行程度で宣言するセクションである。
性質一覧や実行結果（証拠）をここへ二重記述せず、実行結果は外部アダプターが機械生成する証拠JSON（`VerificationOutcome`）へ分離する。

## YAML構造

以下は型と構造を示す擬似表記。`✅` は必須項目、`/`・`|` は選択肢を示す。文書に貼り付ける際は具体的な値と `<!--@srs … @srs-->` の記法を使用する。省略した制約や拡張条件は JSON Schema を参照する。

```text
@srs:
  verification-policy:  # 検証ポリシー：必須とする検証の段、モデル検査の検査範囲、対象実装ターゲットを宣言する最小設定
    required_lanes:  # 必須検証レーン：性質の区分ごとに必須とする検証の段（例: model-check, lean-spec, lean-impl, mbt, e2e, pbt, mutation）の対応表
      invariant:  # 集約不変条件の必須レーン：集約の不変条件（INV）に対して必須とする検証レーン一覧
        - "string"  #
      safety:  # 安全性の必須レーン：集約横断の安全性（SAF）に対して必須とする検証レーン一覧
        - "string"  #
      eventual_consistency:  # 結果整合性の必須レーン：集約横断の結果整合性（EVC）に対して必須とする検証レーン一覧
        - "string"  #
      assumption:  # 前提条件の必須レーン：前提条件（ASM）に対して必須とする検証レーン一覧
        - "string"  #
      acceptance_criteria:  # 受け入れ条件の必須レーン：ユースケースの受け入れ条件（AC）に対して必須とする検証レーン一覧
        - "string"  #
    model_check:  # モデル検査設定：モデル検査で使用する検査範囲（プロファイルと構造化bounds）の定義
      profiles:  # 検査プロファイル：モデル検査の規模・境界設定プロファイル一覧
        - #
    targets:  # 対象実装ターゲット：MBT・実装証明・E2E等の対象となる実装ターゲットの定義一覧
      - #
        id: "string"  # ✅ ターゲットID：実装ターゲットの一意識別子（例: "app-ts", "app-go"）
        language: "string"  # ✅ 実装言語：対象実装のプログラミング言語（例: "typescript", "go", "rust"）
        description: "string"  # 説明：対象実装の役割や補足（任意）
        e2e_channels:  # E2E実行経路：E2E検証で区別して実行する経路一覧（例: ["ui", "api"]）
          - "string"  #
```

## 2. ベストプラクティス
- **性質一覧を二重管理しない**: 検証対象の性質は `domain-model` や `constraints` などSRS本体から導出し、ポリシーには必須レーン・検査範囲・対象実装のみを書く。
- **検査範囲は構造化する**: `model_check.profiles[].bounds` には自由文章ではなく具体的な件数・値域をキーと値で記述する。
- **E2Eの実行経路を明示する**: `targets[].e2e_channels` で `ui` と `api` などの経路を分けて指定し、API検証の結果をUI確認済みと混同しない。

## 3. 実例
```markdown
<!--@srs: verification-policy
required_lanes:
  invariant: ["model-check", "lean-impl"]
  safety: ["model-check", "lean-spec"]
  eventual_consistency: ["model-check"]
  acceptance_criteria: ["e2e"]
model_check:
  profiles:
    - name: "small"
      bounds: { orders: 1, skus: 1, stock: 1, max_qty: 1 }
    - name: "concurrent"
      bounds: { orders: 2, skus: 1, stock: 1, max_qty: 1 }
targets:
  - id: "app-ts"
    language: "typescript"
    e2e_channels: ["ui", "api"]
@srs-->
```
