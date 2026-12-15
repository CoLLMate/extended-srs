<!-- SPDX-License-Identifier: Apache-2.0 -->

# @collmate/extended-srs-mcp-server

Copyright (c) 2026 CoLLMate, Inc.

CoLLMate, Inc. が開発・提供する Extended SRS の公式 MCP サーバー。
AI エージェントに接続し、仕様書の検証・状態取得・レビュー・ライフサイクル操作に利用する。解析・集約・状態遷移・着手可否・承認条件の判定は core に委ね、このサーバーは MCP 通信、文書とレビューの保存、Git、通知を担当する。

Apache License 2.0。本文を `LICENSE` に同梱する。
npm パッケージ `@collmate/extended-srs-mcp-server` として提供する。

## クイックスタート

Node.js 24 LTS 以降が必要。履歴参照や自動 commit には Git も使用する。インストールやビルドの作業は不要で、MCP クライアントに `npx` での起動を登録する。

`EXTENDED_SRS_ROOT` には、入口の `srs.md` を置いたディレクトリの絶対パスを指定する。

Claude Code に登録する場合:

```sh
claude mcp add extended-srs \
  -e EXTENDED_SRS_ROOT=/absolute/path/to/project/spec \
  -e EXTSRS_AUTO_COMMIT=false \
  -- npx -y @collmate/extended-srs-mcp-server
```

`mcpServers` 形式を使うクライアントの場合:

```json
{
  "mcpServers": {
    "extended-srs": {
      "command": "npx",
      "args": ["-y", "@collmate/extended-srs-mcp-server"],
      "env": {
        "EXTENDED_SRS_ROOT": "/absolute/path/to/project/spec",
        "EXTSRS_AUTO_COMMIT": "false"
      }
    }
  }
}
```

環境変数の詳細と動作の前提は「起動と設定」を参照する。

## ビルドとテスト

開発・テストには Node.js 24 LTS と npm を使用する。履歴参照や自動 commit には Git が必要。core を先にビルドしてから、このディレクトリで実行する。

```sh
npm --prefix ../extended-srs-core ci
npm --prefix ../extended-srs-core run build
npm ci
npm run build
npm test
npm run test:coverage
npm run test:package
```

core は `.npmrc` の `install-links=true` により、リンクではなくビルド済みの内容のコピーとして `node_modules` に入る。core を変更した場合は、core をビルドし直してから、このディレクトリで `npm ci` を再実行する。

`npm pack` で作るパッケージには、core とその実行時の依存を同梱する（`package.json` の `bundleDependencies`）。パッケージは隣に `extended-srs-core/` がない環境でも、単体でインストールして起動できる。

test の前処理でサーバーを再ビルドする。テストは、状態遷移・レビュー・履歴に加えて、stdio で起動したサーバーのツール定義と SRS ルートの検証、パッケージに core と依存が欠けずに入ることを確認する。テストの Git 操作は一時リポジトリだけで行う。各テストワーカーの起動時に Git のリポジトリ・index・設定の上書きを外し、`user.useConfigOnly=true` を設定する。コミットの名前とメールは fixture が一時リポジトリに用意する。

`test:coverage` のレポートは `coverage/` に出力する。

`test:package` は配布パッケージを利用者と同じ経路で確認する。現在のソースとインストール済み依存をリポジトリ外の一時ディレクトリにコピーし、そこで `dist` がない状態から `npm pack`（`prepack` のビルドを含む）でアーカイブを作る。ビルド用コピーと別の空のプロジェクトにインストールして、インストールされた `extended-srs-mcp-server` コマンドを stdio で起動する。ツール定義がスナップショットと一致すること、同梱の core と Schema による検証、状態変更・履歴・レビューの各ワーカーが動くことを確認する。同梱の core のファイル一覧が `../extended-srs-core` の `npm pack` の一覧と一致しない場合や、内容（版と実行時の依存を含む `package.json` を含む）が異なる場合も失敗する。

`test:package` のビルド先は実行ごとに独立しており、同じ checkout の `test:coverage` と並列に実行できる。配布 E2E は npm のローカルモードと一時プロジェクトの prefix を明示する。依存取得には利用者の npm 設定（レジストリ・オフライン・キャッシュなど）を使う。このパッケージの `.npmrc` と `npm run` が設定する変数、`NODE_PATH`・`NODE_OPTIONS`、このリポジトリの `node_modules/.bin`、別のリポジトリや index を指す Git の変数は渡さない。実行時の依存を取得するため、npm レジストリへの接続か npm のキャッシュが必要。

静的検査と整形はリポジトリ共通の ESLint / Prettier を使用する。リポジトリのルートで `npm ci` を実行し、`npm run check:style` でソース・テスト・補助スクリプトを確認する。修正時は `npm run lint:fix`、`npm run format` を使用する。

## ツール

現行の 18 ツールを用途別に示す。

| 操作 | ツール |
| --- | --- |
| 文書の検証・集約 | `validate_extended_srs` |
| SRS の説明・ルール原文と形式モデルの定義・注釈の照合 | `inspect_formal_traceability` |
| 受入条件と構造化 E2E の前提・手順・期待値の照合 | `inspect_e2e_traceability` |
| 外部ツールが生成した検証証拠の登録 | `record_verification` |
| 要件ごとの網羅状況・鮮度と、未検証項目・不足した否定対照の取得 | `get_verification_coverage`、`get_verification_gaps` |
| 要素の状態と着手可能な要素の取得 | `get_project_state`、`get_unblocked_elements` |
| 本文とメタデータの整合性を評価するための情報取得 | `check_consistency` |
| 状態・変更履歴の取得 | `get_status_history`、`get_change_log` |
| レビューの提出・履歴・承認・差戻し | `submit_for_review`、`get_review_history`、`approve_review`、`reject_review` |
| 要素の状態変更・承認・差戻し | `set_element_status`、`approve_element`、`reject_element` |

`check_consistency` は評価対象の本文とメタデータの組を返す。意味的な整合性の判定は、呼び出し側の AI エージェントや利用者が行う。入力パラメーターは [test/mcp-tools.json](test/mcp-tools.json) を参照する。

### 受入条件と構造化 E2E を照合する

`EXTENDED_SRS_ROOT` を [Playwright の例](../adapters/structured-e2e/example-playwright/README.md) のディレクトリに設定し、`validate_extended_srs` の後に `inspect_e2e_traceability` を呼ぶ。`{}` で全件、`{"suite_id":"reservations","ref":"AC-UC001-01"}` で個別に確認できる。両方の引数は任意。

- `items[].srs` に受入条件の原文と出典、`mapping` に索引と手順ファイル、`fixtures` と `scenario.steps` に前提と順序付き手順が入る。`matched` は ID の対応、`unmapped` は選択範囲内に対応がないことを示す。意味の一致はレビューで判断する。アプリの実行や証拠の登録は行わない。
- `ref` を指定しなければ、ID がない受入条件も `ref: null`、`status: "unmapped"`、`reason: "missing_id"` で返る。`srs.criterion_index` は UC 内の 0 始まりの位置。対応を作るには受入条件に安定した ID を付ける。
- レビュー時は対象 UC の全件を確認し、`result.e2e_review_hashes["UC-001"]` の値を `submit_for_review` の `consistency_check_result.e2e_review_hash` に渡す。絞り込んだ場合もハッシュは UC 全体を対象とする。値を渡すと照合後の変更を提出時に検出できる。
- サーバーは提出時のハッシュを自ら計算して保存する。承認時と承認を要する状態遷移時にも照合する。受入条件・対応・辞書・手順・参照する前提を変更した場合は、再照合して再提出する。ドライバーや対象アプリの実行結果は別に検証する。

### 外部ツールの結果を登録する

検証を実行する環境では、Extended SRS に同梱したアダプターから必要なレーンを選べます。[検証アダプターの導入](../adapters/README.md)

1. `EXTENDED_SRS_ROOT` を対象の `srs.md` のあるディレクトリに設定し、manifest の `verification_evidence_dir` に保存先を指定する。`validate_extended_srs` で SRS とモデル参照を確認する。
2. `inspect_formal_traceability` に要件 ID（例 `{"ref":"SAF-001"}`）を渡す。`matched` の行では SRS の記述とモデルの式を読み比べる。不変条件に `rule` があれば、説明とルールの両方を原文で確認できる。
3. 選んだ外部ツールで検証を実行する。SRS ルートの `verification-run/quint.json` に結果を出力した場合は、`record_verification` を `{"file_path":"verification-run/quint.json"}` で呼び出す。JSON を直接渡す場合は `outcome` を使う。登録に成功すると `written_path` が SRS ルートからの相対パスで返る。
4. `get_verification_coverage` と `get_verification_gaps` を `{}` で呼び出す。必要なレーンの未検証項目、`stale_outcomes`、不足・失敗した否定対照を確認する。壊したモデルで期待した違反を検出した証拠は `control: true`、`result: "failed"` となる。

入力から証拠ファイルを生成する手順は[注文サーガの実行例](../examples/order-saga/quint/README.md#quint-の結果を-mcp-に登録する)を参照する。

## ソースの責務

SRS の解釈は `extended-srs-core/api` の `CoreApiV1` を通して実行する。`tools/` は core の処理と I/O を組み合わせるハンドラーで、Schema のルールを再実装しない。

| ソース | 責務 |
| --- | --- |
| `tools/validate.ts` | 文書を取得し、core の検証結果を応答に整形する |
| `tools/verification.ts` | 形式モデルとの照合、証拠の登録、検証網羅・ギャップの取得 |
| `tools/project.ts` | core に状態一覧・着手可否を問い合わせ、必要なレビュー記録を渡す |
| `tools/consistency.ts` | 安全に文書を読み、core の YAML と本文の対応付けを返す |
| `tools/lifecycle.ts` | core が作成した変更案を競合確認付きで保存し、自動 commit を行う |
| `tools/review.ts` | core のレビュー判定と、採番・排他保存・状態更新・任意の通知を組み合わせる |
| `tools/history.ts` | Git の各時点の文書を core で集約し、有効な状態の変化と変更履歴を返す |
| `io/` | ファイル取得・保存、ディレクトリを固定した保存ワーカー、Git 操作、履歴の取得 |
| `protocol/` | MCP ツール定義、振り分け、応答とエラー形式の統一 |
| `integrations/reviewNotifications.ts` | 任意の外部通知サービスとの連携 |
| `index.ts` | stdio サーバーの起動と MCP ハンドラー登録 |

ツール操作が失敗した場合、JSON の `success: false` に加えて MCP の `isError: true` を返す。文書検証を実行できた場合は `success: true` とし、文書自体の問題を `result.errors` / `result.warnings` で返す。

## 起動と設定

`EXTENDED_SRS_ROOT` で指定したディレクトリを SRS ルートとして扱う。ここに入口の `srs.md` と関連文書を配置し、`node dist/index.js` で stdio サーバーを起動する。
文書とレビューのファイル操作は Linux / macOS を対象とする。文書の走査はルート以下のシンボリックリンクを除外し、直接指定されたファイルもルート外へのパスやリンクを経由したアクセスを拒否する。SRS ルート自体を選択するリンクは使用できる。
更新操作は読み取り開始時のルートディレクトリを開いたまま保持し、保存・自動 commit も同じディレクトリに限定する。操作途中でルートが差し替えられた場合は差し替え先へ追従しない。保存が完了しても自動 commit を安全に実行できない場合は `commit_sha: null` を返す。
Git 履歴の取得も、処理開始時のルートディレクトリを保持して各 Git 呼出し時に照合する。途中で差し替えられたディレクトリの履歴は読み取らず、エラーにする。

状態変更・レビュー提出・承認・差戻しは、SRS ルート内の `.srs-mutation.lock` による共通のプロセス間ロックを使う。読み取りと core の判定から、レビュー保存・状態更新・自動 commit までを排他する。別の更新中は競合エラーを返すため、現在の状態を確認して再実行する。新規レビュー提出は最大30秒待ってから最新状態を読み取り、採番する。同じルートの別名リンクも同じロックを共有し、別の SRS ルートの更新は妨げない。

ロックを保持する専用プロセスが独立して更新時刻を維持する。更新処理の I/O には操作全体で30秒の期限を設け、ロック保持プロセスの喪失・期限超過後は次の書込みを行わない。Git ワーカーがタイムアウト・異常終了した場合は、子プロセス群も停止してからロックを解放する。操作の正常終了・通常のエラーでは、処理完了後に明示的にロックを解放する。ロック保持プロセスへの終了シグナルや未処理例外では即座に解放せず、実行中の I/O を保護する。残った操作ロックは最終更新から120秒後に回収可能になる。外部通知はロックの解放後に行う。操作中のロックを手動で削除しない。

文書の保存では、同じファイルに対する MCP プロセス間ロックを取得してから、読み取り時点の内容との照合と原子的な置換を行う。同時更新の競合はエラーとして返し、変更を黙って上書きしない。競合した操作は現在の文書を確認して再実行する。異常終了で残ったロックは60秒で回収可能になる。ロックを使わない外部エディターの更新も置換直前の再読込で検出するが、その再読込後の書込みまで排他するものではない。

リポジトリからビルドしたサーバーを直接起動する場合の、`mcpServers` 形式での設定例。パスは利用環境の絶対パスに置き換える。

```json
{
  "mcpServers": {
    "extended-srs": {
      "command": "node",
      "args": ["/absolute/path/to/extended-srs/mcp-server/dist/index.js"],
      "env": {
        "EXTENDED_SRS_ROOT": "/absolute/path/to/project/spec",
        "EXTSRS_AUTO_COMMIT": "false"
      }
    }
  }
}
```

`EXTSRS_AUTO_COMMIT=false` はファイル変更後の自動 commit を無効にする。更新系ツールによるファイルの変更は行われる。省略した場合は自動 commit が有効になるため、対象を Git 管理下に置き、commit に使う名前とメールアドレスを設定する。

レビュー記録の実行者は、次の任意の環境変数で指定できる。

| 環境変数 | 用途 | 要否 |
| --- | --- | --- |
| `USER_ID` | レビュー提出時の `submitted_by`、承認・差戻し時の `resolved_by` に記録する実行者 ID | 任意。未設定または空文字列の場合は `USER` を使用 |

`USER_ID` と `USER` の両方が未設定または空文字列の場合、提出時は `agent`、承認・差戻し時は引数の `reviewer_role`（省略時は `human`）を使用する。この設定は外部通知を利用しない場合も有効。

レビューの外部通知は、独自の通知サービスに接続するための任意の連携フック。利用する場合は、次の環境変数を設定する。

| 環境変数 | 用途 | 通知連携時の要否 |
| --- | --- | --- |
| `AGENT_COMMUNICATION_URL` | 通知サービスのベース URL | 必須 |
| `TEAM_ID` | 通知先のチーム ID | 必須 |
| `PROJECT_ID` | 通知先のプロジェクト ID | 必須 |
| `GIT_AUTH_TOKEN` | `X-Project-Token` ヘッダに渡す認証トークン | 必須 |
| `AGENT_WORKSPACE_ID` | 通知本文の `agentWorkspaceId` に渡すワークスペース ID | 任意。省略時は空文字列 |

通知先は `POST {AGENT_COMMUNICATION_URL}/api/{TEAM_ID}/{PROJECT_ID}/notifications`。必須の4変数が揃った場合のみ通知し、通知先の失敗はレビュー保存を失敗させない。認証トークンを別の宛先へ転送しないよう、HTTP リダイレクトには追従しない。通知連携を使わない場合、これらの環境変数は不要。

## ライフサイクルとレビュー

以下はこの公式 MCP の振る舞いの説明で、Extended SRS の文書形式に対応する他のツールに同じ操作を要求するものではない。
文書形式の共通ルールは [仕様書](../schema-docs/extended-srs-spec.md)を参照する。

ライフサイクル操作が受け入れる遷移は以下。同じ状態の再指定は変更なしとする。

| 元の状態 | 遷移先 |
| --- | --- |
| draft | tentative, approved, dropped |
| tentative | approved, rejected, dropped |
| approved | in_progress, deferred, dropped |
| in_progress | in_review, blocked |
| blocked | in_progress |
| in_review | implemented, rejected |
| rejected | draft |
| implemented | verified |
| verified | なし |
| deferred | draft, approved, dropped |
| dropped | なし |

`draft → approved` にも省略した `tentative` の承認条件を適用する。`rejected` への変更には理由が必要で、不正な現在状態からの強制遷移は受け付けない。

レビューの承認・差戻しと要素のライフサイクル操作は別のツール。`workflow.config.approval_gates` に `on_approval_status_transition` がある場合、レビュー承認後に指定の状態変更も行う。`required_for` で操作を限定したゲートは、現在の状態から始まる対象操作がなく、指定の状態へ遷移できないとき、承認だけを記録して状態を変えない。この承認は、ゲートのない人間承認の操作（例: `status_in_progress_to_in_review`）の根拠に使える。承認ゲートの役割と必須チェック、自律度ポリシーの人間承認を core が確認し、`set_element_status` / `approve_element` からの変更にも同じ条件を適用する。

同じ `gate_type` のゲートが複数ある場合、提出時に `gate_id` を指定する。承認時の `approver_role` は `product_owner` 等のプロジェクト上の役割で、`reviewer_role`（human / agent）とは別。必須の自動チェック結果は `checks` に渡す。MCP はチェックを実行せず、呼び出し側が実施・確認した結果を受け取る。条件式を評価する仕組みは MCP に組み込んでいないため、未評価の自動承認条件は人間レビューを必要とする。

実行者の認証と役割の確認は呼び出し側で行う。MCP は渡された `reviewer_role` / `approver_role` を承認条件と照合するが、その実行者の本人確認は行わない。

対象要素や workflow 設定が変わったレビューは再提出を要求する。複数ゲートの途中の承認は記録し、状態変更が待機している理由を `transition_pending` で返す。レビュー保存後に文書の競合・書込み失敗が起きた場合は `success: false, review_saved: true` を返し、状態変更の成功とは扱わない。現在の文書を確認して `set_element_status` を再実行できる。
状態変更は集約時の順序（入口文書、`manifest.files` の順）に従い、最終的に有効な定義を更新する。各文書内では全体記法を記載順に適用した後、部分抽出記法を記載順に適用する。更新内容を再集約して要求した状態になることを確認してから保存し、安全に更新対象を特定できない場合はエラーにする。
`get_unblocked_elements` の `work_type: "verify"` は、依存条件を満たす `implemented` の要素を返す。
仕様作成と検証作業は、その成果の承認より先に行うため、承認待ちでも対象一覧から除外しない。実装開始・再開では `in_progress` への遷移条件も確認する。
`hard` 依存は依存先の `implemented` / `verified` を必要とし、`approved` や `in_progress` では成立しない。`interface` 依存は契約の存在を確認する。外部依存の完了や契約を呼び出し側で確認した場合、`get_unblocked_elements` / `set_element_status` / `approve_element` の `dependency_evidence.completed` / `.interfaces` に ID を渡せる。未解決の参照を暗黙に完了扱いにしない。
レビュー記録は SRS ルート内の `reviews/<element_id>/NNNN.json` に保存する。
新規提出では使用済みの ID を上書きせず、別プロセスからの同時提出もそれぞれ異なる ID で保存する。
承認・差戻しは、同じレビューに対するプロセス間ロックと読み取り時点の記録の照合で競合を検出する。同時決定で両方を成功扱いにせず、競合側には再読込を要求する。異常終了で残ったロックは60秒で回収可能になる。保存後の自動 commit は、その操作で更新したファイルだけを対象とする。
`reviews/`、要素ごとのディレクトリ、レビュー JSON ファイルの検査でシンボリックリンクを検出した場合はエラーにする。
操作中にディレクトリが差し替えられても差し替え先には追従しない。保存は同じディレクトリ内で原子的に置き換えるため、書込み失敗で既存の記録を切り詰めない。
MCP は SRS ルートの外側の文書を状態取得や更新の対象にしない。
整合性チェックは評価対象の組を返す操作で、意味的な合否の自動判定は含まない。
Plan の保存・タスク実行・ディスパッチはこの MCP の範囲に含まれない。

履歴は現在ブランチの first-parent に沿って各コミットを読み、当時の `srs.md` と `manifest.files` の順序で集約する。現在は削除された文書も対象にする。状態履歴では削除自体を記録せず、再作成を新しい開始点として扱う。未コミットの変更は Git 履歴に含まれない。

## インターフェースの変更検知

[test/mcp-tools.json](test/mcp-tools.json) は、公開ツールの名前・説明・入力 Schema を保存した検証用スナップショット。
サーバーや接続するエージェントが実行時に読み込む設定ファイルではない。
ツール定義は [src/protocol/tools.ts](src/protocol/tools.ts) にあり、MCP のツール一覧として接続先へ返す。

[test/tools.test.js](test/tools.test.js) はサーバーを stdio で起動し、返されたツール一覧をこのスナップショットと照合する。
`npm test` と CI で実行し、意図しない名前・説明・引数の変更を検出する。
状態遷移、Git 操作、レビューの振る舞いの回帰検証も同じ [test/](test/) で行う。

インターフェースを意図的に変更した場合は、このディレクトリで次を実行してスナップショットを更新する（前処理でサーバーを再ビルドする）。
更新後は JSON の差分をレビューし、意図した変更だけが含まれることを確認する。

```sh
UPDATE_SNAPSHOT=1 npm test
npm test
```
