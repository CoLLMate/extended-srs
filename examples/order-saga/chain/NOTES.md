<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 実行可能な遷移関数と集約の仕様を接続した記録

Issue #1 の検証チェーンのうち、④ 実行可能な遷移関数（[`../lean-spec/OrderSagaExec.lean`](../lean-spec/OrderSagaExec.lean) と `execStep`、PR #3）と、⑤ 集約の Lean 仕様（[`../impl/lean/OrderSaga/`](../impl/lean/OrderSaga/)、PR #4）のあいだを証明で接続した。あわせて、PR #4 で保留した Go の在庫を実装し、leanfran で証明した。

## 結果

`execStep` が受け付ける 18 種のコマンドのうち、集約に触れる 16 種は、どれも対応する集約の振る舞いの 1 回の呼び出しと同じ次の状態を作る。残りの 2 種（`gatewayDecide`・`idle`）は集約に触れない。Lean の定理 `OrderSagaChain.Saga.reachable_sim` は、Veil に埋め込んだ `../quint/order_saga.qnt` の到達できるどの状態にも、集約の初期状態から集約の振る舞いだけでたどり着ける集約の状態があり、両者が抽象化を通して一致し、その集約は `srs.md` の不変条件（INV-ORD-001〜009 と補強、INV-PAY-001〜003、INV-INV-001〜003）を満たすことを述べる。公理は `propext`・`Classical.choice`・`Quot.sound` だけ。

Go の在庫は、記録の一覧を 3 つのスカラーのスライスに分ける形で書き、`leanfran --lang go check --require proved` で 12/12 が `proved` になった。これで 3 つの集約が TypeScript・Go・Rust のすべてで結ばれた。

| 集約 | 振る舞い | ④ ⇄ ⑤（この記録） | TypeScript | Go | Rust |
|---|---|---|---|---|---|
| 注文 `Order` | 8 | 8 コマンドすべて | 80/80 | 80/80 | 80/80 |
| 決済 `Payment` | 6 | 6 コマンドすべて | 24/24 | 24/24 | 24/24 |
| 在庫 `Inventory` | 2 | 2 コマンドすべて | 11/11 | **12/12（この PR）** | 11/11 |

数字は `leanfran check --require proved` が `proved` と報告した証明義務の数。Go は今回すべてを再実行し、80 + 24 + 12 = 116/116 で、ワークスペースの `lake build Proofs.*` も通った。TypeScript と Rust の数字は PR #4 の記録で、今回は再実行していない（どちらのソースも、共通のパッケージ `../impl/lean` も変えていない）。

## 構成

`chain/lean` は、`../lean-spec` と `../impl/lean` の 2 つの Lake パッケージを `require` する 3 つ目のパッケージで、Lean v4.35.0 のまま 1 回のビルドで両方を読む。どちらのパッケージも変更していない。

| ファイル | 内容 |
|---|---|
| `OrderSagaChain/Order.lean` | 注文の抽象化と、8 つの振る舞いの対応（`*_link`） |
| `OrderSagaChain/Payment.lean` | 決済の抽象化と、6 つの振る舞いの対応 |
| `OrderSagaChain/Inventory.lean` | 在庫の記録の抽象化と、`reserve`・`release` の対応 |
| `OrderSagaChain/Available.lean` | モデルの `available` と集約の `available` が等しいこと |
| `OrderSagaChain/Saga.lean` | 世界全体の対応 `Sim`、コマンドごとの集約の振る舞い `aggStep`、`sim_init`・`sim_step`・`reachable_sim` |

## 抽象化

集約の状態をモデルの状態として読む関数を、集約ごとに定めた。識別子と金額は読まず、列挙は一対一に写す。

- **注文**: `abs : Option (Order Id) → OrderSagaExec.Order`。まだない注文（`none`）は、モデルの UNPLACED の注文（キャンセル要求なし、RsNone、AzNotRequested、NoFailure、数量 0）として読む。
- **決済**: `abs : Option (Payment Id) → OrderSagaExec.Payment`。まだない決済は NO_PAYMENT（捕捉回数 0）。捕捉回数は `Nat` から `Int` に写す。
- **在庫**: SKU ごとの集約の記録の一覧から、注文 `k` の記録を `absAt inv k` で読む。一覧の中の最初の `k` の記録で、なければ NO_RECORD（数量 0）。

世界全体の対応 `Sim w A` は、モデルの世界 `w` のすべての注文・決済・引当記録が、集約の状態 `A` を上の抽象化で読んだものと等しく、`A` のどの集約も PR #4 の不変条件を満たす、という関係である。モデルの初期状態でも、上の「まだない」状態の読み方がモデルの初期値（`INIT_ORDER` など）と一致する。

## 証明したこと

### 振る舞いごとの対応

各集約の振る舞いについて、抽象化を通した結果が「モデルのガードが成り立てばモデルの振る舞いの結果、成り立たなければ元のまま」と等しいことを示した（`*_link`。在庫では、他の注文の記録が変わらないことも `*_frame` で示した）。集約はモデルと同じ遷移をするか、何もしないかのどちらかになる。

この対応には、次の 3 つの条件が付く。

- 注文の `recordAuthorizationResult` は、集約の不変条件（INV-ORD-003）を前提にする。下の「Quint のモデルとの違い」の 2 つ目を参照。
- 決済の `recordAuthorizationResult` と `recordQueryResult` は、モデルの `respond` に、ガード `canRespond || canQuery` の下で対応する。モデルでは保留中の応答と、結果不明になった後の問い合わせが別のコマンドだが、集約は両方を同じ振る舞いで受ける。
- 注文の `place` は数量と金額が 1 以上なら受け付ける。モデルは数量を `MAX_QTY` 以下に限るので、`MAX_QTY` を超える数量の `place` にはモデルの遷移がない。

### 世界全体の対応

`aggStep` は、`execStep` のコマンドを次のように集約の振る舞いに写す。

| `execStep` のコマンド | 集約の振る舞い |
|---|---|
| `placeOrder id q` | `Order.place`（注文者・SKU・金額は `Env` と `SKU_OF` から） |
| `cancelOrder id` | `Order.requestCancel` |
| `orderOnReservation id out` | `Order.recordReservationResult`（`out` が HELD なら `held`、ほかは `rejected`） |
| `orderOnAuthorization id out` | `Order.recordAuthorizationResult`（`out` を `authorized`・`declined`・`unknown` に写す） |
| `orderConfirm id` | `Order.confirm` |
| `orderOnCaptured id` | `Order.recordCaptured` |
| `orderOnVoided id` | `Order.recordVoided` |
| `orderOnReleased id` | `Order.recordReleased` |
| `payAuthorize id` | `Payment.requestAuthorization`（決済 ID と金額は `Env` から） |
| `payRespond id` | `Payment.recordAuthorizationResult`（決済代行サービスの判断から） |
| `payTimeout id` | `Payment.recordTimeout` |
| `payQuery id` | `Payment.recordQueryResult`（決済代行サービスの判断から） |
| `payCapture id` | `Payment.capture` |
| `payVoid id` | `Payment.void` |
| `invReserve id q` | `SKU_OF id` の在庫の `Inventory.reserve` |
| `invRelease id` | `SKU_OF id` の在庫の `Inventory.release` |
| `gatewayDecide id approve` | なし（決済代行サービスの判断だけが変わる） |
| `idle` | なし |


- `sim_step`: `Sim w A` のもとで `execStep th w c = some w'` なら、`Sim w' (aggStep env SKU_OF w A c)`。`aggStep` はコマンドを集約の振る舞いの 1 回の呼び出しに写す。引数はコマンドと世界から決まる（結果のメッセージの outcome、決済代行サービスの判断、数量）。18 種すべてについて証明した。
- `sim_init`: モデルの初期の世界と、注文も決済もなく、各 SKU が在庫数だけを持つ集約の状態が `Sim` で対応する。各 SKU の在庫数が 0 以上であることを前提にする（INV-INV-003。モデルはこれを仮定していない）。
- `model_step_sim`・`model_init_sim`・`reachable_sim`: PR #3 の `step_complete`（埋め込みの遷移はどれも `execStep` の 1 回の遷移）と `init_complete` を組み合わせ、Veil の遷移系で到達できるすべての状態に上の主張を広げた。

`aggStep` が使う注文者・金額・決済 ID は、モデルにない値なので `Env` から与える（金額は 1 以上）。

## Quint のモデルとの違いの扱い

`../impl/NOTES.md` の「Quint のモデルとの違い」に挙げた 4 点と、証明の途中で出た 2 点の扱いは次のとおり。

| 違い | 扱い |
|---|---|
| モデルはガードと更新に分け、集約の関数は全域で、合わない段階では状態を変えない | 「ガードが成り立てばモデルと同じ、成り立たなければ元のまま」という形で対応を述べた |
| 注文の UNKNOWN の結果を、モデルは authorizationStep が REQUESTED のときだけ受け付け、集約は AUTHORIZING なら受け付ける | INV-ORD-003 から、AUTHORIZING の注文の authorizationStep は REQUESTED か UNKNOWN。UNKNOWN のときに集約が書く値は元と同じなので、状態は変わらない |
| 在庫の記録を、モデルは注文 ID からのマップ、集約は一覧で持つ | 一覧から最初の記録を読む抽象化 `absAt` を置いた。モデルの `available` はマップのキーの順に、集約の `available` は一覧の順に HELD の数量を足す。INV-INV-002（注文ごとに記録は 1 件）と、キーのない注文はモデルでは NO_RECORD と読めることから、両者が等しいことを証明した（`Available.available_eq`） |
| 集約は、記録済みの注文への `reserve` と、RELEASED の記録への `release` を冪等に扱う | どちらもモデルのガードが成り立たない場合で、集約は状態を変えないので、対応の形に収まる |
| モデルは金額を持たない | 抽象化では金額を読まない。`place` と `requestAuthorization` に渡す金額は `Env` が与える 1 以上の値で、注文と決済に同じ値を渡す。通貨は PR #4 の時点で仕様から外している |
| 決済の応答は、結果不明の後でも集約が受け付ける | 上の「振る舞いごとの対応」のとおり、モデルの問い合わせ（`payQuery`）の遷移として対応させた。問い合わせの結果が UNKNOWN のとき、集約は状態を変えず、モデルにも対応する遷移はない |

## 全段階がつながった範囲

Quint のモデル（②）から各言語のコア（⑥）まで、次の段階がつながった。

1. ② → ③: Quint の Lean ライブラリが `order_saga.qnt` を Veil に埋め込む。ここは信頼の前提（PR #3）。
2. ③ ⇄ ④: `execStep` が埋め込みの遷移関係と両方向で一致する（PR #3 の `step_refines`・`step_complete`）。
3. ④ → ⑤: `execStep` のどの遷移も、`aggStep` が選ぶ集約の振る舞いの遷移で、集約は不変条件を満たし続ける（この記録の `sim_step`・`reachable_sim`）。
4. ⑤ ⇄ ⑥: 各言語の関数が、同じ Lean の定数（`OrderSaga.Order.confirm` など）の値を返す（PR #4 と、Go の在庫はこの記録）。

3 つの集約の 16 の振る舞いすべてが、TypeScript・Go・Rust の 3 言語で、この 4 段を通ってモデルにつながる。注文 8、決済 6、在庫 2 である。

つなぎ方の強さには差がある。

- ③・④・⑤ は 1 つの Lean のビルドの中にあり、`reachable_sim` は Veil の到達可能性から集約までを 1 つの定理で述べる。
- ⑤ と ⑥ は、別々のビルド（`chain/lean` と、各言語の leanfran のワークスペース）で検査し、同じパッケージ `../impl/lean` の同じ定数を通してつないでいる。ホストの関数からモデルまでを 1 つの定理にはしていない。leanfran のワークスペースに Veil などを読み込ませれば 1 つの定理にできる見込みはあるが、試していない。
- 各言語の証明は、入力が不変条件を満たすこと（`valid`）を前提にする。不変条件の部分は `Sim` が保証する。残りはホストの表現についての前提で、モデルからは出てこない。固定幅の整数に値が収まること、Go の在庫の 3 つのスライスの長さがそろい 2^62 件未満であること、Rust の `Vec` の長さが `usize` の上限未満であること、TypeScript の列挙の名前が正しいこと、がこれに当たる。

## 示していないこと

- 集約が出す出来事（EV-*）と、モデルのネットワーク上のメッセージの対応。サーガがどのコマンドを送るか（`Saga.commandFor`）は `execStep` の側にあり、集約の出来事とは結んでいない。
- 逆向きの世界全体の対応。集約の振る舞いが状態を変えれば、それはモデルの振る舞いの結果と等しい（振る舞いごとの対応）。ただし、モデルの遷移には、メッセージがネットワークにあることなどサーガの側の条件も要るので、「集約のどの遷移にもモデルの遷移がある」とは示していない。
- 抽象化で落とした値どうしの関係。注文の SKU が `SKU_OF` の値であること、決済の金額が注文の金額と等しいことは、`aggStep` の作り方からそうなるが、`Sim` には入れておらず、定理としては述べていない。
- 結果整合（EVC-001〜004）。PR #3 と同じく、Veil の埋め込みでは扱えない。

## Go の在庫

PR #4 では 2 つの制約が重なって止めた。構造体の要素を持つスライスに `append` できないことと、生成されるランダムテストの入力を差し替えられず、`requires` を付けると前提を満たす入力が足りずに `go test` が失敗することである。今回は次の 2 つの回避策で両方を外した。

1. **記録を 3 つのスカラーのスライスに分けた。** `InventoryGo` は注文 ID（`[]string`）・数量（`[]int64`）・状態の番号（`[]int64`。0 が HELD、1 が REJECTED、2 が RELEASED）を持つ。新しいスライスは、関数の中で `[]T{}` から作って `append` し、返す補助関数（`PushString`・`PushInt`・`ReleaseStatuses`）で作る。leanfran は、補助関数にも `//leanfran:model` の指示がないと、呼び出しを抽出しない（`call to unmodeled function`）。そのため補助関数にも義務を付けた。
2. **義務をすべて `ensures` にし、前提を各 `ensures` の前件に置いた。** `requires` を使わないので、生成テストは入力を捨てない。`Reserve`・`Release` の `spec` は「入力が `valid` なら、`ofGo` で読んだ結果が仕様の関数の結果と等しく、出来事も等しい」。Rust の在庫の `ensures(spec = ...)` と同じ形である。生成テストの入力はほとんど `valid` でないので、そのままでは `ensures` が前件で成り立ってしまう。そこで、空の在庫から `Reserve`・`Release` を無作為に続けて `valid` な在庫を作り、各段で生成された Lean の述語（`ReserveAsSpec`・`ReleaseAsSpec`・`Valid`）を呼ぶテストを手で書いた（`inventory/inventory_test.go`。200 回 × 30 段）。

義務は、`Reserve`・`Release` がそれぞれ `spec` と INV-INV-001〜003 の 4 つ、`HeldQuantity`・`ReleaseStatuses`・`PushString`・`PushInt` がそれぞれ `spec` の 1 つで、合わせて 12。証明は `../impl/go/lean/Proofs/Inventory.lean` にある。leanfran が出力する Lean のモデルでは、ループは Go の `Except` モナドの中の `List.zipIdx` 上の `forIn` になる。値を足していくだけのループは畳み込みに、最初に一致した位置で返るループは `List.find?` に書き換える補題を 1 つずつ用意した。添字は 2^62 未満なら `int64` に収まるので、境界の検査と `Go.index` は Lean の配列の読み出しと同じになる。合計は `int64` で回るが、`Int64.ofInt` が足し算を保つことと、不変条件から合計が `0` 以上 `onHand` 以下であることから、仕様の整数の合計と一致する。

PR #6 の MBT では、Go の外殻が検証していない在庫の中核を自前で持っていた。外殻をこの中核に切り替え、自前の中核を消した。切り替えた後も 350 本のトレースの再生はすべて一致した（`../mbt/NOTES.md`）。

## 再現の手順

```sh
cd examples/order-saga
export SPIKE_TOOLS=...   # ../spike/lean-chain/NOTES.md のツールディレクトリ
source spike/lean-chain/env.sh

# ④ ⇄ ⑤: lean-spec と impl/lean を 1 回のビルドで読む
(cd chain/lean && lake build)

# Go の在庫（check の終了コードは証明の失敗を検出しないので、証明は別にビルドする）
(cd impl/go && leanfran --lang go check --require proved && go test ./...)
(cd impl/go/.leanfran/go/workspace && lake build Proofs.Inventory Proofs.Order Proofs.Payment)
```

`chain/lean` が読む Veil などのパッケージは、`chain/lean/.lake/packages` に置く。今回は PR #3 のビルドで取得・ビルド済みのパッケージを複製して使った。何もない状態から取得・ビルドする手順は試していない。
