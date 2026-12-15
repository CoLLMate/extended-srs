<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 注文サーガの Quint モデル

[`../srs.md`](../srs.md) の要求を、Quint の形式仕様にしたもの。この PoC では、この仕様を形式仕様の正本とする。

| ファイル | 内容 |
|---|---|
| `order_saga.qnt` | モデル本体。3 つの集約、サーガ、決済代行サービス、性質。検査用のインスタンスモジュール 3 つ |
| `order_saga_test.qnt` | 決まった手順のシナリオ。主な流れと、キャンセルの扱いの表の各行 |
| `order_saga_broken.qnt` | わざと壊した版。性質が空でない（違反を見つけられる）ことの確認用 |

## モデルの範囲

- **集約**: 注文（`Order`）、在庫（`Inventory`、SKU ごと）、決済（`Payment`、注文ごと）。各アクションは 1 つの集約だけを更新する（C-001、ASM-005）。注文の各操作は、結果の記録・キャンセル要求の確認・状態の変更を 1 回で行う（BR-006）
- **サーガ**: 状態を持たない。注文の状態から次のコマンドを決め、注文の更新と同じ手順で送る（トランザクショナルアウトボックス）。`commandsFor`
- **メッセージ**: 少なくとも 1 回届くメッセージの集合（`network`）。送ったメッセージは集合に残り続けるので、遅延・順序の入れ替わり・重複・再送を 1 つの仕組みで表す（C-002、ASM-001）
- **決済代行サービス**: 注文ごとに 1 回だけ承認か拒否を決め、その後は同じ結果を返す（ASM-003）。与信の応答は、間に合う・タイムアウトする（結果不明）のどちらもある。結果不明なら状態を問い合わせる（ASM-002）
- **顧客**: 注文する、キャンセルする。確定後・不成立のキャンセルはガードが偽になり、状態を変えない（拒否）
- **公平性**: システム側の手順（`systemStep`）の弱公平性 `systemStep.weakFair(Set(world))`。ASM-001・002・004 をまとめて表す。顧客の操作には公平性を置かない

### SRS の ID と Quint の名前

| SRS | Quint | 種類 |
|---|---|---|
| SAF-001 | `SAF_001` | 不変条件（`val`） |
| SAF-002 | `SAF_002` | 不変条件 |
| SAF-003 | `SAF_003` | 不変条件 |
| SAF-004 | `SAF_004` | 不変条件 |
| EVC-001 | `EVC_001`（時相論理）／`EVC_001_quiescent`（不変条件） | 結果整合 |
| EVC-002 | `EVC_002`／`EVC_002_quiescent` | 結果整合 |
| EVC-003 | `EVC_003`／`EVC_003_quiescent` | 結果整合 |
| EVC-004 | `EVC_004`／`EVC_004_quiescent` | 結果整合 |
| ASM-001・002・004 | `systemFairness` | 公平性の仮定 |
| ASM-003 | `GatewayDecision`（1 回だけ決まる） | 環境のモデル |
| ASM-005、C-001 | 各アクションが 1 つの集約だけを更新する | 構造 |
| C-002 | `network` が集合で、送信済みのメッセージが残る | 構造 |
| INV-ORD-001〜009 | `INV_ORD_001`〜`INV_ORD_009` | 不変条件 |
| INV-INV-001、003 | `INV_INV_001`、`INV_INV_003` | 不変条件 |
| INV-PAY-002、003 | `INV_PAY_002`、`INV_PAY_003` | 不変条件 |

`ALL_STATE_PROPERTIES` は、SAF・EVC の不変条件の形・INV をすべて AND したもの。

### 結果整合の 2 つの形

結果整合は、時相論理の性質（`EVC_00x`）と、不変条件の形（`EVC_00x_quiescent`）の両方で書いた。

- `EVC_00x`: 「公平性のもとで、条件が成り立ったら、いずれ目標に至る」をそのまま書いたもの
- `EVC_00x_quiescent`: 「システム側にできる手順が残っていない状態（`quiescent`）では、目標が成り立っている」

次の 2 つが成り立つので、2 つの形は同じ意味になる。

1. システム側の手順はすべて状態を先に進め、戻らない。状態は有限なので、システム側は必ず止まる（TLC で状態グラフが有限で、すべて探索し終わることを確認した）
2. どの目標も、いったん成り立つと崩れない（終状態、`PayCaptured` など）

検査では両方を使った。時相論理の形は TLC で検査した。不変条件の形は、シミュレーション（`quint run`）と Apalache でも検査できる。

## 検査の結果

環境: Quint 0.35.0（`npm i @informalsystems/quint@0.35.0`）、Node.js 24、Java（Temurin 26.0.2）、macOS（aarch64、14 コア）。TLC と Apalache（0.62.4）は Quint が取得したものを使う。コマンドはこのディレクトリで実行する。

`--backend tlc` も TLA+ への変換に Apalache のサーバー（ポート 8822）を使う。このポートは、同じマシンの他の Quint の実行とも共有される。2 つの `quint verify` をほぼ同時に起動すると、一方がサーバーを起動できずに失敗することがある（`Address already in use`）。その場合は 1 つずつ実行し直す。

### 型検査とシナリオ

```sh
quint typecheck order_saga.qnt
quint typecheck order_saga_test.qnt
quint typecheck order_saga_broken.qnt
quint test order_saga_test.qnt --main order_saga_test
```

型検査はすべて成功。[シナリオテスト](order_saga_test.qnt) は 15 件すべて成功した。[注文サーガの仕様](../srs.md) の受入条件 12 件のうち、`AC-UC001-05` は注文と与信結果の重複を分けて検査するため、受入条件に対応するテストは 13 件ある。残る 2 件は引当と与信依頼までの流れ、引当を戻した後の重複依頼を確認する。

### TLC による全状態の検査（主な結果）

モデルは有限で、システム側は必ず止まる。そのため TLC は、到達できるすべての状態を探索し終えられる。終わった検査は、そのインスタンスについて上限のない検査である。ただし `order_saga_run` の時相論理の検査は、50 分の制限時間内に終わらなかった（下の表）。

```sh
quint verify order_saga.qnt --backend tlc --main <インスタンス> --invariant ALL_STATE_PROPERTIES
quint verify order_saga.qnt --backend tlc --main <インスタンス> --temporal EVC_001,EVC_002,EVC_003,EVC_004
```

| インスタンス | 構成 | 異なる状態の数 | 状態グラフの深さ | 不変条件 | 時相論理 |
|---|---|---|---|---|---|
| `order_saga_single` | 注文 1、SKU 1、在庫 1、数量 1 | 80 | 14 | 違反なし（1 秒） | 違反なし（1 秒） |
| `order_saga_verify` | 注文 2、SKU 1、在庫 1、数量 1 | 3,535 | 27 | 違反なし（3 秒） | 違反なし（5 秒） |
| `order_saga_run` | 注文 3、SKU 1、在庫 2、数量 1〜2 | 1,456,910 | 40 | 違反なし（3 分 23 秒） | **未完了**（下記） |

`order_saga_run` の時相論理の検査は、`timeout 3000`（50 分）で打ち切られた。打ち切りの時点で、生成した状態 44,768,676、異なる状態 963,591（全体 1,456,910 の約 66%）、幅優先探索の深さ 28（全体 40）、キューに残った状態 90,534。それまでの定期的な時相論理の検査では違反は見つかっていない。結果整合のこのインスタンスでの確認は、不変条件の形（`EVC_00x_quiescent`。上の行の不変条件に含まれる）で全状態を検査したことによる。

性質ごとの結果:

| ID | 検査した形 | `order_saga_single` | `order_saga_verify` | `order_saga_run` |
|---|---|---|---|---|
| SAF-001〜004 | 不変条件 | 違反なし（全状態） | 違反なし（全状態） | 違反なし（全状態） |
| EVC-001〜004 | 時相論理（公平性つき） | 違反なし（全状態） | 違反なし（全状態） | 未完了（異なる状態 963,591、深さ 28 まで違反なし） |
| EVC-001〜004 | 不変条件の形（`_quiescent`） | 違反なし（全状態） | 違反なし（全状態） | 違反なし（全状態） |
| INV-ORD-001〜009、INV-INV-001・003、INV-PAY-002・003 | 不変条件 | 違反なし（全状態） | 違反なし（全状態） | 違反なし（全状態） |

### 到達できることの確認（witness）

性質が「何も起きないから成り立つ」のでないことを確かめるため、主な状態に到達できることを確かめた。TLC で `not(<witness>)` を不変条件として検査し、違反（＝到達する実行）が見つかることを確認した。`order_saga_verify` で 12 個すべてに到達した。

```sh
quint verify order_saga.qnt --backend tlc --main order_saga_verify --invariant "not(wUnknownThenConfirmed)"
```

表の数は、TLC が示した反例の状態数（初期状態を含む）。TLC は 14 のワーカーで並列に探索するため、反例は最短とは限らず、実行ごとに 1 程度ずれることがある。

| witness | 意味 | 反例の状態数 |
|---|---|---|
| `wConfirmedAndCaptured` | 確定し、売上も確定した | 11 |
| `wFailedOutOfStock` | 在庫不足で不成立 | 8 |
| `wFailedDeclined` | 与信失敗で不成立 | 10 |
| `wCancelledBeforeAuthorization` | 与信の前のキャンセル | 8 |
| `wCancelledAfterVoid` | 与信の取消を経た取消 | 13 |
| `wCancelledAfterDecline` | 与信の結果待ちのキャンセルで、与信失敗 | 11 |
| `wCancelledOutOfStock` | キャンセル要求のある注文が在庫不足 | 7 |
| `wUnknownThenConfirmed` | 結果不明から、問い合わせで確定 | 10 |
| `wUnknownThenCancelled` | 結果不明の間のキャンセル | 12 |
| `wCancelWhileAuthorized` | 与信の後、確定の前のキャンセル | 13 |
| `wContention` | 1 個の在庫を 2 つの注文が取り合い、一方が拒否 | 6 |
| `wQuiescentAllPlaced` | すべての注文が終わり、システムが止まった | 10 |

### シミュレーション（quint run）

```sh
quint run order_saga.qnt --main order_saga_run --invariant ALL_STATE_PROPERTIES \
  --max-steps 60 --max-samples 10000 --seed 20261207 --verbosity 1
```

10,000 回の実行（seed 20261207）で違反なし。4 分 30 秒。Quint は再現用に `--seed=0x118ecd1c --backend=rust` を表示する。同じ seed で `--max-samples 300`、`--verbosity` を既定にして実行すると、300 回すべてが最大の長さ（61 状態）に達した（`Trace length statistics: max=61, min=61`）。`idle` は `quiescent` のときだけ動けるので、`systemEnabledFor` の一覧と `step` の一覧が食い違って行き詰まる状態はなかった。

`--seed` を指定すると、`--max-samples` の既定値は 1 になる。`--max-samples` は必ず指定する。

### Apalache による上限つき検査

```sh
quint verify order_saga.qnt --main order_saga_verify --invariant ALL_STATE_PROPERTIES --max-steps 6
```

`order_saga_verify` で、深さ 6（初期状態と 6 ステップ）までのすべての実行について、`ALL_STATE_PROPERTIES`（SAF-001〜004、EVC-001〜004 の不変条件の形、INV の 21 個の性質）を Apalache が分割した 23 個の検証条件がすべて成り立った（Apalache の結果 `NoError`、3 分 25 秒）。

```sh
quint verify order_saga.qnt --main order_saga_single --invariant ALL_STATE_PROPERTIES --max-steps 16
```

**未完了**。`order_saga_single` で深さ 16 を指定した検査は、約 71 分の時点で止まり、結果を出していない。止まった時点で、状態 0〜14 では 23 個の検証条件がすべて成り立ち、状態 15 では 9 個目まで成り立っていた。ステップが進むほど 1 ステップの時間が延びた（ステップ 13 から 14 で約 28 分）。このインスタンスは TLC で全状態（深さ 14）を検査済みなので、結果は上の TLC の表で代える。

## 壊した版での確認（性質が空でないこと）

`order_saga_broken.qnt` は、性質ごとに 1 つずつバグを入れた版。インスタンスは `order_saga_verify` と同じ（注文 2、在庫 1）。本体は変えず、バグのあるアクションを足した `stepB1` などで検査する。どのバグも、対応する性質の違反として見つかった。

```sh
quint verify order_saga_broken.qnt --backend tlc --main order_saga_broken --step stepB1 --invariant SAF_003
quint verify order_saga_broken.qnt --backend tlc --main order_saga_broken --step stepB5 --temporal EVC_004_B5
quint run order_saga_broken.qnt --main order_saga_broken --step stepB1 --invariant SAF_003 \
  --max-steps 40 --max-samples 10000 --seed 7 --verbosity 1
quint verify order_saga_broken.qnt --main order_saga_broken --step stepB1 --invariant SAF_003 --max-steps 8
quint verify order_saga_broken.qnt --backend tlc --main order_saga_broken --temporal EVC_001_withoutFairness
```

TLC の列の数は反例の状態数（時相論理では、ループに戻る状態を含む）。

| 版 | バグ | 対象 | TLC | quint run（seed 7） |
|---|---|---|---|---|
| B1 | 結果不明を与信失敗として扱い、引き当てを戻す | SAF_003 | 違反（9 状態） | 違反 |
| B2 | 結果不明を与信成功として扱い、確定する | SAF_002 | 違反（8 状態） | 違反 |
| B3 | 重複した売上確定のコマンドで、もう一度売上を確定する | SAF_001 | 違反（11 状態） | 違反 |
| B4 | 引き当ての戻しで記録を消し、重複した引き当て依頼で再び引き当てる | SAF_004 | 違反（8 状態） | 違反 |
| B5 | 結果不明を記録した後、確定した結果を無視する | EVC_004_B5（時相論理）、EVC_004_quiescentB5 | 違反（17 状態）、違反（9 状態） | 違反（`EVC_004_quiescentB5`） |
| B6 | AUTHORIZED でのキャンセルを記録するだけで、補償に移らない | EVC_002（時相論理）、EVC_002_quiescent | 違反（18 状態）、違反（12 状態） | 違反（`EVC_002_quiescent`） |
| B7 | 確定しても売上確定のコマンドを送らない | EVC_003（時相論理）、EVC_003_quiescent | 違反（21 状態）、違反（9 状態） | 違反（`EVC_003_quiescent`） |
| — | 公平性の仮定を外した EVC-001（`EVC_001_withoutFairness`、`--step` なし） | EVC_001 | 違反（11 状態） | — |

最後の行は、結果整合が公平性の仮定に依存していることの確認である。仮定がなければ、注文を受け付けた直後に止まる実行が反例になる。

Apalache でも B1 を検査し、深さ 8 を上限として、7 ステップの反例で SAF_003 の違反を見つけた（約 70 秒）。

対照として、同じ `order_saga_broken` をバグのない `step`（既定）で検査すると、`ALL_STATE_PROPERTIES` に違反はない（TLC、全状態）。上の違反は、足したバグによるものである。

## Quint の結果を MCP に登録する

注文サーガの安全性 `SAF-001` を例に、二重売上のバグを検出する。Node.js 24 と npm を使い、Extended SRS のルートで実行する。

```sh
npm --prefix extended-srs-core ci --include=dev
npm --prefix extended-srs-core run build
npm --prefix adapters/quint ci --omit=dev
```

モデルには複数の実行モジュールがあるため、正常版には `order_saga_run`、否定対照には壊した操作 `stepB3` を指定する。アダプターが作る証拠は MCP からそのまま参照できる。この例では別の CI から取り込む手順を試すため、生成直後に入力用の `verification-run/quint.json` へ移す。

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { mkdir, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runQuintAdapter } from './adapters/quint/src/index.ts';

const project = resolve('examples/order-saga');
const run = await runQuintAdapter(project, {
  mainModules: { 'quint/order_saga.qnt': 'order_saga_run' },
  maxSamples: 100, maxSteps: 20, seed: '0x1',
  evidenceFileName: 'quint-import-example.json',
  negativeControls: [{
    ref: 'SAF-001', file: 'quint/order_saga_broken.qnt', main: 'order_saga_broken',
    step: 'stepB3', invariant: 'SAF_001', maxSamples: 500, maxSteps: 25, seed: '0x1',
  }],
});
assert.equal(run.syntaxCheck.valid && run.typecheckPassed && run.testsPassed, true);
assert.equal(run.executionErrors.length + run.counterexamples.length, 0);
const entries = run.outcome.outcomes.filter(entry => entry.ref === 'SAF-001');
assert.equal(entries.find(entry => !entry.control)?.result, 'passed');
assert.equal(entries.find(entry => entry.control)?.result, 'failed');
await mkdir(resolve(project, 'verification-run'), { recursive: true });
await rename(run.evidencePath, resolve(project, 'verification-run/quint.json'));
console.table(entries.map(({ ref, control, result }) => ({ ref, control, result })));
JS
```

正常版では `control: false`・`result: "passed"`、壊した `stepB3` の行では `control: true`・`result: "failed"` を確認できる。MCP の `EXTENDED_SRS_ROOT` を `examples/order-saga` の絶対パスに設定して接続し、次を順に呼び出す。

| MCP ツール | 引数 | 確認する値 |
| --- | --- | --- |
| `inspect_formal_traceability` | `{"ref":"SAF-001"}` | 安全性の記述と `SAF_001` の式 |
| `record_verification` | `{"file_path":"verification-run/quint.json"}` | `success: true` と `.verification/evidence/` 配下の `written_path` |
| `get_verification_coverage` | `{}` | `SAF-001` のモデル検査結果と否定対照 |
| `get_verification_gaps` | `{}` | 注文サーガが要求する他の要件・レーンのうち、まだ証拠がない項目 |

## モデルにしていないこと

- **金額**: 金額を持たない。INV-ORD-001 の金額の部分と INV-PAY-001 は検査していない
- **INV-INV-002**: 引当記録を注文 ID をキーとする写像で持つため、構造で成り立つ。性質としては書いていない
- **売上の確定・与信の取消の失敗と再試行**: 決済代行サービスとの間で 1 回で成功する手順にした。失敗・タイムアウトは「まだ起きていない」ことで表し、公平性で最後には起きるとした（ASM-004）
- **前提の細かい区別**: SRS では EVC ごとに前提（ASM）を挙げているが、モデルでは 1 つの公平性 `systemStep.weakFair` にまとめた。どの前提が欠けるとどの EVC が崩れるか、までは検査していない
- **顧客への通知**: `notify-result` などの通知はモデルにない。状態を変えないため
- **検証の規模**: 上の 3 インスタンスより大きい構成（注文 4 以上、SKU 2 以上）は検査していない。時相論理の形の全状態の検査は、注文 2 までで終わっている。SKU は互いに独立なので、1 つの SKU に注文が集まる場合を選んだ

## 更新のしかた

この仕様は正本である。`srs.md` の要求を変えるときは、先にこの仕様を直して検査し直してから、実装を変える。実装に合わせて仕様を直さない。
