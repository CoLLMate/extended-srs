<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 注文サーガの Lean 証明（検証チェーンの 2 段目と 3 段目）

Issue #1 の「仕様のつながり」のうち、2 段目（Quint のモデルを Lean に埋め込み、不変条件を証明する）と 3 段目（実行可能な Lean 関数が、埋め込んだ遷移関係を詳細化する）を、本番のモデル [`../quint/order_saga.qnt`](../quint/order_saga.qnt) で行った。ツールとバージョンはスパイク [`../spike/lean-chain/`](../spike/lean-chain/NOTES.md) と同じ（Lean v4.35.0、Quint 0.35.0 と Veil）。

## 結論

モデルは変更せずにそのまま埋め込めた。SAF-001〜004 は 4 つとも、定数のすべての値について証明できた。実行可能なステップ関数は、埋め込んだ遷移関係を両方向に詳細化する。

| 項目 | 結果 | 確かめたコマンド |
|---|---|---|
| 埋め込み | `order_saga.qnt` をそのまま。別版なし | `lake build` |
| SAF-001〜004 | 4 つとも証明 | `quint verify ../quint/order_saga.qnt --main order_saga --backend veil --proofs SafetyProof.lean --invariants SAF_001 SAF_002 SAF_003 SAF_004` → `✓ SAF_00x is proved` が 4 行 |
| 対照 1（`sorry`） | SAF_003 の証明を `sorry` にすると `✗ SAF_003 is not proved` | `./check.sh` の 2 |
| 対照 2（壊したモデル） | 決済が 2 回目の売上確定を受け付けるモデルでは、同じ証明が `inv_step` の `payCapture` で止まる。TLC はそのモデルで SAF-001 の違反を見つける | `./check.sh` の 3 |
| 詳細化 | `step_refines`・`step_complete`・`init_refines`・`init_complete`・`step_veil`。公理は標準の 3 つだけ | `lake build`（`#guard_msgs` で公理を確かめる） |
| 実行 | 正常系の 10 手で注文が確定・売上確定になり、確定前の売上確定は拒否される | `lake build`（`OrderSagaRun.lean` の `#guard`） |

`./check.sh` は上の全部を順に実行し、期待どおりでなければ止まる。手元では 60〜70 秒だった。

## ファイル

| ファイル | 内容 |
|---|---|
| `SafetyProof.lean` | 埋め込み（`quint_module`・`#gen_steps`）と SAF-001〜004 の証明。`quint verify --proofs` が検査する |
| `order_saga_inductive.qnt` | 証明で使う帰納的不変条件を Quint で書いたもの。TLC で先に確かめるため |
| `OrderSagaExec.lean` | 集約（Order・Inventory・Payment）の振る舞いと、サーガのコマンド選択。Lean のコアだけを読み込む |
| `OrderSagaRefine.lean` | `OrderSagaExec` と埋め込みの対応、実行できるステップ関数 `execStep`、詳細化の証明 |
| `OrderSagaRun.lean` | `execStep` をシナリオで実行し `#guard` で確かめる |
| `check.sh` | ビルド、証明の検査、2 つの対照 |

## 埋め込みの範囲

`quint_module "../quint/order_saga.qnt" (main := order_saga)` で、モデルの全体が変更なしに Veil のモジュールになった（ビルド 15〜20 秒）。使っている構文は、レコード、列挙型、`str` をキーとするマップ（`Std.ExtTreeMap`）、レコードの集合（`network`）、`fold`（`heldQuantity`）、`mapBy`・`setBy`、入れ子のアクションの中の `nondet`、17 のアクションと `idle` の `any`。5 つの定数（`ORDERS`・`SKUS`・`SKU_OF`・`ON_HAND`・`MAX_QTY`）は Veil の theory の引数になる。そのため証明は、インスタンスモジュール（`order_saga_verify` など）の値に限らず、定数のすべての値について成り立つ。注文が `SKUS` にない SKU を指す場合、複数の注文が同じ SKU を取り合う場合、`MAX_QTY < 1` の場合も含む。

時相論理の性質（`EVC_00x`）の証明は今回の対象外。埋め込みだけ試した（`(temporalProps := [EVC_001])`）。

- `main := order_saga`（定数のまま）では拒否された: `quint_module: a temporal quantifier over a set that depends on the state or a constant is not supported`。`EVC_00x` は定数 `ORDERS` の上で量化している。
- `main := order_saga_single`（定数を決めたインスタンス）では埋め込めた。ただし Veil が `unable to prove Next.tr_abstract` という警告を出す。

つまり結果整合を Lean で証明するなら、インスタンスごとになるか、量化を外した形に書き直すことになる。

埋め込みで分かったこと（証明を書くときに効いたもの）:

1. **`nondet` が持ち上がる。** `systemStepFor` の 15 の枝は、その `nondet`（`q`・`resOut`・`authOut`・`d`）をすべて選ぶ。そのため `Step` の 15 の構成子 `systemStepFor_*` は、使わない値も含めてこの 4 つを引数に取る。`placeOrder`・`cancelOrder` は `q` だけを選ぶ（`cancelOrder` は使わない）。17 のアクションがどれも `q ∈ 1.to(MAX_QTY)` を選ぶので、これが空になる `MAX_QTY < 1` では、`idle` 以外のステップが 1 つもない（Quint の意味でも同じ）。実行できるステップ関数も、`idle` 以外のコマンドに `1 ≤ MAX_QTY` を条件として持つ。
2. **部分的な演算が全域になる。** ないキーの `get` は既定値を返す。既定値は初期値と同じ（`Unplaced`・`NoRecord`・`NoPayment`）なので、`ORDERS` の外の注文や `SKUS` の外の SKU もそのまま不変条件を満たす。
3. **theory を読む定義は名前で書けない。** `withInventory`・`invOf`・`canInvReserve`・`doInvReserve`・`doInvRelease`・`systemEnabledFor` は定数を読むので、ゴールには `veil_term% f … { }` の形で現れ、定理の文の中には書けない。`dsimp only [f, readFrom]` で展開し、相手の形は単一化で受け取った（`congrArg … |>.mpr`）。
4. `network` は Veil のキーワードで、レコードの構文では `«network»` と書く。生成されたレコードのフィールドは名前の順に並ぶ（`Order.mk` は `authorizationStep` から始まる）。
5. 証明ファイルは 1 つにまとめた。`quint_module` を持つファイルを別の `quint_module` のファイルが読み込むと、型や定義が二重に宣言される。`quint verify --proofs` は `module` 形式のファイルを受け付けた。

## SAF-001〜004

4 つとも単独では帰納的でない。注文ごとの事実 `Loc`（25 個）と、送られたメッセージごとの事実 `MsgOK`（11 種）を足した `Inv` で強めた。ネットワークは送ったメッセージを忘れないので、「このメッセージがあるなら、その注文はこうなっている」という形の事実が要る。同じ事実を `order_saga_inductive.qnt` に Quint で書き、Lean で証明する前に TLC で確かめた。

| インスタンス | 状態の数 | 結果 | 時間 |
|---|---|---|---|
| `order_saga_inductive_single` | 80 | 違反なし | 1 秒未満 |
| `order_saga_inductive_verify` | 3,535 | 違反なし | 2 秒 |
| `order_saga_inductive_run` | 1,456,910 | 違反なし | 4 分 34 秒 |

| ID | 結果 | `Inv` から読む部分 |
|---|---|---|
| SAF-001 | 証明 | `saf1_of_inv`（10 行） |
| SAF-002 | 証明 | `saf2_of_inv`（8 行） |
| SAF-003 | 証明 | `saf3_of_inv`（6 行） |
| SAF-004 | 証明 | `saf4_of_inv`（8 行） |

証明は次の順に組んだ。`inv_step` は 18 の構成子すべてを扱う。

1. 不変条件、初期状態、`inv_change`（1 つの注文の見え方だけが変わるステップの枠組み）
2. アクションごとに、その注文自身の見え方についての補題。`grind` が閉じる
3. 世界を書く 4 つの書き手（`withOrder`、決済、在庫、決済代行）ごとの補題と `inv_step`
4. `Inv` から SAF-001〜004 を読む

### かかった時間

1 つの不変条件で 4 つを同時に証明したので、性質ごとの時間は分けられない。下の時間は、コミットの時刻と TLC のログから見積もった概算である。エージェント（Claude）が作業した時間で、人が書く場合の工数ではない。

| 作業 | 時間 |
|---|---|
| 帰納的不変条件を考え、Quint に書く | 約 4 分 |
| TLC で 3 つのインスタンスを確かめる | 約 5 分（大半は `run` の 4 分 34 秒） |
| Lean の証明（不変条件、初期状態、18 の構成子、SAF の読み出し） | 約 14 分 |
| 対照 2 つと `check.sh` | 約 5 分 |

`grind` は、列挙型の値の場合分けを自分ではしない。これに気付いてから（`status_cases` などの補題を渡すようになってから）は、アクションごとの補題がほぼ一度で通った。

## 詳細化（3 段）

`OrderSagaExec.lean` は Lean のコアだけを読み込み、集約の振る舞いとサーガのコマンド選択を、それぞれ自分の型で書く（`Order`・`Inventory`・`Payment`・`Saga.commandFor`）。`OrderSagaRefine.lean` はこれを埋め込みにつなぐ。

- **Bridge.** `abs*`・`conc*` は `OrderSagaExec` の値と埋め込みの値を互いに読み替える（逆写像であることも証明）。`*_spec` は、`OrderSagaExec` の各振る舞いが、同じ名前の Quint の定義と同じ値を返すことを示す（34 個）。
- **`execStep`.** コマンド（18 種）と世界を受け取り、次の世界か `none`（拒否）を返す。世界は埋め込みのコンテナ（`Std.ExtTreeMap`・`Std.ExtTreeSet`）のまま持ち、集約の判断とサーガのコマンド選択はすべて `OrderSagaExec` を通す。
- **定理.** `step_refines`: `execStep` の 1 歩は `Step` である。`step_complete`: `Step` の 1 歩は `execStep` で出せる（何でも拒む関数で満たす抜け道をふさぐ）。`init_refines`・`init_complete`: 初期状態について同じ。`step_is_veil_tr`: `Step` は Veil 自身の遷移関係 `relationalTransitionSystem.tr` の遷移である（`#gen_steps` は逆向きしか示さない）。`step_veil`: 上をつないで、`execStep` の 1 歩が Veil の遷移であること。

かかった時間（上と同じ見積もり方の概算）は約 10 分（`OrderSagaExec`、Bridge、`execStep`、両方向と `step_veil`）、実行のシナリオに約 5 分。

### 設計で決めたこと

- 世界のコンテナは埋め込みのものをそのまま使った。自分の型のマップにすると、抽象化でマップと集合を写す補題が要る。Lean v4.35.0 の Std には `ExtTreeMap.getD_map` はあるが `map_insert` がなく、`ExtTreeSet` には `map` がない。今回の目的（集約の振る舞いを埋め込みにつなぐ）には、コンテナの写しは要らないと判断した。
- 世界の側の 2 つの計算は、埋め込みの定義をそのまま使う。SKU の引当可能数 `available`（予約の `fold`）と、`idle` の条件 `systemEnabledFor` である。
- 決済の状態照会（`payQuery`）は、モデルでは「保留に戻す」と「応答する」を続けて行う。`execStep` は 1 回で応答し、結果が同じであることを証明した（`payQuery_spec`）。

### 集約の Lean 仕様とのつなぎ目

`OrderSagaExec` の名前空間 `Order`・`Inventory`・`Payment` が、`poc/formal-impl-aggregates` の集約の仕様（`OrderSaga.Order` など）とつなぐ場所である。今回はそのブランチに依存していない。向こうの型は `Id` を引数に取り、金額や顧客、ドメインイベントを持ち、`Unplaced` の状態がない。つなぐには次が要る。

1. 向こうの集約から `OrderSagaExec` の型への抽象化。注文なら `Option (OrderSaga.Order.Order Id) → OrderSagaExec.Order`（`none` を `unplaced` に）。
2. 振る舞いごとに「向こうの振る舞いを抽象化したもの＝`OrderSagaExec` の振る舞い」という補題（ガードも同じ）。これと Bridge の `*_spec` をつなぐと、向こうの仕様が埋め込みの遷移関係に届く。
3. Inventory は、引当可能数を世界の側（`available`）で計算している。向こうが集約の中で計算するなら、その一致の補題も要る。

`Saga.commandFor`（サーガのコマンド選択）に当たるものは向こうにないので、こちらに残る。`OrderSagaExec.lean` は Lean のモジュール形式で、leanfran がこの形式のファイルを扱えるかは確かめていない。

## 費用がかかった所

1. **帰納的不変条件を見つけること。** 36 の事実が要った。Quint で書いて TLC で確かめると、Lean で証明できない候補を早く捨てられた。証明のほうは、注文ごとに分けて考える構成（`inv_change` と書き手ごとの補題）にしたことで、18 の構成子に対して `grind` がほぼそのまま通った。
2. **`grind` の癖。** 列挙型の場合分けをしないので、網羅の補題を渡す必要があった。
3. **埋め込みの癖。** 上の「埋め込みで分かったこと」の 1・3・4・5。どれもビルド 1〜2 回分の手戻りだった。
4. **Lean の環境。** Mathlib を使わないので `convert` がない。モジュール形式のファイルでは `#guard` で定義を評価できないので、実行のシナリオは別のファイルにした。
5. **ビルドの時間。** `SafetyProof` は約 20 秒、`OrderSagaRefine` は約 13 秒、`quint verify --proofs` は 22〜32 秒。Veil などのパッケージはスパイクのビルド結果を流用しており、何もない状態からの時間は測っていない。

## 注意

- 検証チェーンのうち 2 段目と 3 段目だけで、ホスト言語（4 段目、leanfran）は扱っていない。
- 証明が対象とするのは、Quint のパーサーと型検査が出した IR を Quint の Lean ライブラリが翻訳したもの（`Quint/Builtins.lean` の意味）である。そこまでは信頼している。
- 結果整合（EVC-001〜004）は対象外（上の「埋め込みの範囲」のとおり、定数のままのモジュールでは時相論理の性質が埋め込めない）。
- 実行できるステップ関数の世界は、埋め込みのコンテナと型のままである。自分の型を持つのは集約の振る舞いとサーガのコマンド選択だけ。

## 再現の手順

```sh
cd examples/order-saga/lean-spec
export SPIKE_TOOLS=...   # ../spike/lean-chain/NOTES.md と同じツールディレクトリ
source ../spike/lean-chain/env.sh
lake build
./check.sh
quint verify order_saga_inductive.qnt --backend tlc --main order_saga_inductive_verify \
  --init indInit --step indStep --invariant IND
```

`quint verify --backend veil` は `$QUINT_HOME/veil` に Lean のワークスペースを作ってビルドする。同じ `QUINT_HOME` を他の作業と同時に使うと、ビルドが重なることがある。
