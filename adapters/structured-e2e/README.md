# 構造化 E2E アダプター

在庫を追加して数を読み、引き当てた後でもう一度読む。このように、途中の値も合否に関わる受入条件を実行します。手順は記載順に実行し、証拠は受入条件ごとに1件だけ作ります。[実行例](example-in-process/run.mjs) は同一プロセス内の在庫管理を対象に、更新前後の比較と照会だけのシナリオを実行します。

[Playwright と在庫 Web アプリで実行する例](example-playwright/README.md) では、実際の画面から残数を取得し、表示に欠陥を入れた否定対照も検査できます。[同一プロセス版](example-in-process/srs.md) と [画面版](example-playwright/srs.md) はそれぞれ独立した SRS ルートを持ちます。どちらも自分のディレクトリにある受入条件と実行定義を使います。

## 試す

Node.js 24 で、取得した Extended SRS のルートから実行します。受入条件の抽出と証拠ファイルの出力に、同じリリースの BDD / E2E のモジュールを使います。

```sh
npm --prefix extended-srs-core ci --include=dev
npm --prefix extended-srs-core run build
npm --prefix adapters/bdd-e2e ci --omit=dev
npm --prefix adapters/structured-e2e ci --omit=dev
npm --prefix adapters/structured-e2e run cli -- check --srs "$PWD/adapters/structured-e2e/example-in-process/srs.md" --suite reservations
node adapters/structured-e2e/example-in-process/run.mjs
```

`check` は分割仕様、前提、手順の対応を検査し、定義上の件数を出力します。実装を起動せず、合格の証拠も生成しません。`observationsRequiringSeparation` が正の場合、取得条件に判定用のキーが残っています。実行前に下記の方法で分離します。例の2件を実行するのは最後のコマンドです。

## 受入条件と実行定義をつなぐ

[仕様ルートの srs.md](example-in-process/srs.md) で、`verification-policy` にスイートを宣言します。対象は `targets`、経路は `e2e_channels`、検証を必須にするかどうかは `required_lanes` で指定します。

```yaml
e2e:
  suites:
    - id: reservations
      index: index.json
      operations: operations.json
      ref_prefix: AC-
```

- `index` と `operations` は仕様ルートからの相対パスです。索引内のパスは索引のあるディレクトリから解決します。絶対パス、親ディレクトリ参照、シンボリックリンクは使えません。
- [索引](example-in-process/index.json) の `scenarios[]` にシナリオの `id`、`file` と、対応する受入条件 ID `ref` を置きます。`ref` を省略すると `ref_prefix` と `id` を連結します。接頭辞を省くと ID がそのまま対応します。`manifest.files` 内の[受入条件](example-in-process/acceptance.md)も集約します。1スイート内に同じ受入条件の結果を複数作る対応は拒否します。未登録の受入条件は実行されず、網羅状況は MCP で確認します。
- [辞書](example-in-process/operations.json) の `operations` と `observations` に使用可能な ID を列挙します。各 JSON の形式は [構造化 E2E のスキーマ](../../schema/schemas/structured-e2e-suite-schema.json) の `definitions` にある `index`、`dictionary`、`scenarios`、`fixture` で定義しています。
- [シナリオ](example-in-process/cases.json) の `setup` に[前提](example-in-process/empty.json)の ID を並べます。索引の `fixture_files` に対応するファイルを宣言します。前提は指定順に適用します。途中の前提は `{"id":"reset","fixture":"empty"}` と書きます。業務上の操作名で前提を指定する場合は、`fixtureOperation`（CLI では `--fixture-operation`）で名前を指定し、入力の `fixture_id` を参照させます。
- 操作は `operation` と `input`、観測は `observe`、`scope`、`expected`、`comparison` を持ちます。`{"$result":"create.key"}` は同じ手順列で先に行った操作 `create` の返却値の `key` を参照します。前提の結果は別に管理します。`operation.result` は `scope.step` が指す操作の保存済み返却値を比較します。前方参照、未定義の操作、循環する前提を実行前に拒否します。

## 実行前に受入条件と手順を読み比べる

MCP の `EXTENDED_SRS_ROOT` に [在庫の例](example-in-process/srs.md) のあるディレクトリを指定し、`validate_extended_srs` に続いて `inspect_e2e_traceability` を `{}` で呼びます。個別に調べる場合は `{"suite_id":"reservations","ref":"AC-UC001-01"}` を渡します。

`items[].srs` の Given・When・Then を、`fixtures` の前提と `scenario.steps` の順序、入力、観測範囲、期待値、比較規則に照らします。`mapping` から索引の行・手順ファイル・辞書をたどれます。`matched` は ID が対応したことだけを示します。`unmapped` の条件、抜けた境界値、根拠のない期待値があれば、実行前に確認してください。外部から `fixtureOperation` を指定する場合は、入力の `fixture_id` に対応する前提も表示されます。どの操作を前提として扱うかは実行設定で確認します。

## 自分の実装を検証する

[StepDriver](src/types.ts) を実装し、[在庫ドライバー](example-in-process/driver.mjs) のように操作と照会を分けます。`setup` と `teardown` は受入条件単位です。毎回異なる `ctx.namespace` でデータを隔離します。シナリオの `actor`、`business_date` は `ctx.actor`、`ctx.businessDate` で参照できます。ドライバーと判定規則、対象実装のハッシュを仕様ルートからの相対パスで渡します。

```js
import {
  computeArtifactHashes, loadStructuredSuite, runStructuredSuite, writeVerificationOutcome
} from './adapters/structured-e2e/src/index.ts';

const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
const artifactHashes = computeArtifactHashes(root, [driverPath, comparisonPath, implementationPath]);
const options = { suite, driver, channel: 'api', artifactHashes };
const { outcome, traces } = await runStructuredSuite(options);
writeVerificationOutcome(outputPath, outcome);
```

- 観測ごとに取得に必要なキーだけを `selectors` に宣言します。ドライバーには実行コンテキストと解決済みの入力または取得条件だけを渡します。`scope.expected` のような判定用のキーは入れ子でも拒否します。条件と期待値が混在している場合は定義を分離するか、利用先の `prepareObservation` で `{scope, expected, comparison}` と必要な比較規則を組み立てます。取得側に期待値を渡したり、期待値で結果を絞ったりしません。
- ドライバーは実測した `{value, channelVerified}` を返します。要求経路をそのまま返さず、各本体操作と観測専用シナリオで実際に通った経路を報告します。操作後の補助的な保存先照会では経路を省略できます。前提と `precondition` の手順は本体経路の証明に使いません。経路不明や混在は `inconclusive` です。異なる実装間の等価性は別途照合してください。
- `exact` は期待した項目を型も含めて照合し、配列の長さ・順序・重複を保持します。精度を保つ必要がある十進数は文字列で記述します。JSON の数値を丸めて読み込むと有効桁が変わる場合は拒否します。`ordering`、`field_rules`、業務固有の比較には、`comparisons[比較名](実測値, 期待値, 規則)` として同期の判定関数を登録します。対応する判定関数がなければ準備前に停止します。
- 途中の比較が不一致なら、最後の比較が一致しても `failed` です。前提不成立は `not_run`、準備・通信・判定・後始末の例外は `error` です。準備途中でも後始末を試み、後始末が失敗したら残りを実行しません。`traces` は手順 ID、実測経路、差分の場所だけを含む別の記録です。識別子や項目名に個人情報や秘密を含めないでください。
- 否定対照では意図した欠陥を入れたドライバーや対象実装とそのハッシュに替え、`control: {ref: 'AC-UC001-01', step: 'before'}` を指定します。その受入条件だけを実行し、指定観測だけが不一致なら `control: true` と `result: "failed"` を返します。合格したままなら欠陥を検出できていません。
- 通常実行と否定対照の `outcome` を別々に MCP の `record_verification` に渡し、`get_verification_coverage` と `get_verification_gaps` を確認します。読み込んだ仕様とスイートのファイル一式がハッシュ対象なので、共有する定義を変更したらスイートを再実行します。
