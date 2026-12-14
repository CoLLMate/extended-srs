<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 集約の中核の実装と証明の記録

Issue #1 の「仕様のつながり」の 2〜4 段を、注文サーガの 3 つの集約（注文・在庫・決済）で試した記録。[`README.md`](README.md) が構成と再現の手順、このファイルが結果・言語ごとの制約・回避策・仕様の判断を扱う。

## 結果

各集約の振る舞いを Lean の純粋な関数として書き（`lean/OrderSaga/*.lean`）、`srs.md` の不変条件を ID 付きの述語にし、各振る舞いが不変条件を保つことを Lean で証明した。そのうえで、TypeScript・Go・Rust の純粋な関数を leanfran で Lean の関数に結び付けた。`refines=` はホストの関数が仕様の関数と同じ値を返すこと、`ensures=` は次の状態が各 INV-* を満たすことを表す。

「証明済み」は `leanfran --lang <言語> check --require proved` が `proved` と報告し、各ワークスペースで `lake build Proofs.<集約>` が通ったことを指す。公理は `propext`・`Classical.choice`・`Quot.sound` だけ。

| 集約 | 不変条件 | Lean の仕様 | TypeScript | Go | Rust（Aeneas） |
|---|---|---|---|---|---|
| 注文 `Order` | INV-ORD-001〜009 | 8 振る舞いすべてで保存を証明 | 90/90 証明済み | 90/90 証明済み | 90/90 証明済み |
| 決済 `Payment` | INV-PAY-001〜003 | 6 振る舞いすべてで保存を証明 | 30/30 証明済み | 30/30 証明済み | 26/26 証明済み |
| 在庫 `Inventory` | INV-INV-001〜003 | 2 振る舞いすべてで保存を証明 | 17/17 証明済み | 18/18 証明済み（PR #4 では止め、後で追加した。下記） | 11/11 証明済み |

各振る舞いの義務は `refines` 1 つと、INV-* ごとの `ensures` 1 つ。注文なら 8 振る舞い × (1 + 9) = 80 に、5 つの Domain Primitive（`OrderId`・`CustomerId`・`Sku`・`Quantity`・`Money`）のスマートコンストラクタ（各 `refines` と `valid` の 2 義務、計 10）を足して 90。TypeScript と Go はパッケージ・モジュールごとに DP 型とスマートコンストラクタを持つため、決済は 24 + 3 DP × 2 = 30（`OrderId`・`PaymentId`・`Money`）、在庫は TS が 11 + 3 DP × 2 = 17、Go が 12 + 3 DP × 2 = 18（`OrderId`・`Sku`・`Quantity`）となる。Rust はクレート内で単一の DP 型を共有し、`order.rs` で 5 型（`OrderId`・`CustomerId`・`Sku`・`Quantity`・`Money`）、`payment.rs` で `PaymentId` を定義して `lib.rs` から再公開するため、注文 90・決済 26（24 + 2）・在庫 11 の合計 127 義務。在庫の振る舞い自体の義務は `reserve`・`release` の 2 × (1 + 3) = 8 に、ループを持つ補助関数（TS は 3 つ、Go は 4 つ、Rust は 3 つ）の義務を足したもの。

### 値オブジェクト 6 型の Domain Primitive（DP）化

`srs.md` の値オブジェクト 6 型（`OrderId`・`CustomerId`・`Sku`・`PaymentId` は非空文字列、`Quantity` は `≥ 1` の整数、`Money` は `≥ 0` の整数）を、単なるプリミティブではなく専用の型として 3 言語すべてに導入した（在庫の `onHand` は `0` を取りうるため `Quantity` ではなく非負整数のまま維持し、`Order`・`Payment` では `INV-ORD-001`・`INV-PAY-001` により `amount.value ≥ 1` を引き続き強制する）。

- **共通 Lean 仕様（`lean/OrderSaga/{OrderId,CustomerId,Sku,PaymentId,Quantity,Money}.lean`）**: 各型に `structure`、妥当性述語 `valid`・`isValid`、スマートコンストラクタ `mk?` を定義し、`mk? x = some v → valid v` を証明した。各集約の仕様（`Order Id` 等）は型引数 `Id` のまま保ち、`chain/lean`（`REF-AGG-EXEC`）との接続を維持した。
- **Go（`impl/go/{order,payment,inventory}`）**: 各パッケージの Lean ブロックに利用する DP の `structure` と `New*` スマートコンストラクタを置き、`leanfran` で検証条件を証明した。`OrderGo`・`PaymentGo`・`InventoryGo.Sku`・`EventGo` および各振る舞いの引数はすべて DP 型。`InventoryGo` の並列スライス `OrderIds`（`[]string`）と `Quantities`（`[]int64`）は、`leanfran 0.16.0` が構造体スライス（`[]OrderId`・`[]Quantity`）への `append` を拒否する制約（`slice writes require a uniquely owned local slice literal of scalar elements`）のため内部表現のみスカラー配列を維持し、スライス境界で `.Value` へ変換した。
- **TypeScript（`impl/ts/src/{order,payment,inventory}.ts`）**: 6 型の `*Ts` 構造体と `new*` スマートコンストラクタを導入し、`ReservationTs`（`orderId: OrderId`, `quantity: Quantity`）を含めすべて DP 型にした。JavaScript のオブジェクト比較が参照等価になるため、在庫の検索・解放では `r.orderId.value === orderId.value` で値等価を比較する。
- **Rust（`impl/rust/src/{order,payment,inventory}.rs`）**: `order.rs` で `OrderId`・`CustomerId`・`Sku`・`Quantity`・`Money` と `new_*` を、`payment.rs` で `PaymentId` と `new_payment_id` を定義し、`lib.rs` から再公開して 3 集約で単一の型を共有した。外部からは `new_*` 経由でしか生成できない。`String::new()`・`String::clone`・`==` の 3 関数のみを `lean/Proofs/External.lean` の信頼の前提として維持し、Aeneas 単独翻訳でも 25/25 関数が透明な Lean 定義に翻訳された。

### 不変条件を Lean で示すうえで見つかったこと

**INV-ORD-001〜009 だけでは帰納的でない。** 9 つをすべて満たすのに、`recordReleased` の後で INV-ORD-008 を破る状態がある。例は、COMPENSATING・キャンセル要求なし・OUT_OF_STOCK・RELEASE_REQUESTED・NOT_REQUESTED の注文。`recordReleased` で FAILED・RELEASED・NOT_REQUESTED・OUT_OF_STOCK になり、INV-ORD-008 の 2 つの選択肢のどちらにも当たらない。AUTHORIZATION_DECLINED で与信の取消を待つ注文も、取消・戻しの後に同じ形で破る。`place` から到達できる状態ではないので、Quint のモデル検査（到達可能な状態だけを見る）では表に出ない。

Lean の証明では、INV の ID を付けない補強 `aux_ord_compensating_declined`（「COMPENSATING で不成立の理由があれば、理由は AUTHORIZATION_DECLINED で、authorizationStep は DECLINED」）を不変条件に加えて帰納法を回した。反例は定理 `invariants_alone_not_inductive` として残した。`srs.md` へのフィードバックとして、この条件を INV-ORD-006 に足すか、別の INV にすることを提案する。ホスト言語の前提（`valid`）もこの補強を含む。

## 言語ごとの制約と回避策（leanfran 0.16.0）

### 3 言語に共通

- **型の対応表を言語ごとに書いた。** 仕様の関数は Lean の型（`Int`・`Nat`・列挙・`List`）で書き、ホスト言語の関数は各言語の型で書く。leanfran の `refines` は同じ型の関数どうしを比べるので、各言語のブロックに「ホストの型 → 仕様の型 → ホストの型」の変換を書き、`refines=` の先を「変換して仕様の関数を呼び、戻す」関数にした（`lift`）。証明の多くは、この変換が往復で元に戻ること（固定幅の整数では範囲内であること）を示す部分にある。
- **識別子は型引数にした。** 仕様の `Order Id` などは識別子の型を引数に取り、どの振る舞いも識別子を写すだけ（在庫だけが等しさを比べる）。3 言語とも `String` を使った。
- **前提の置き方。** 振る舞いの保存は入力の状態が不変条件を満たすことを前提にする。置き方は 2 通りで、どちらも同じ命題を表す。
  - `requires=`: TypeScript の全関数、Rust の決済の `capture`（桁あふれを防ぐ前提が `refines` にも要る）、Rust の在庫の `reserve`・`release`（不変条件を満たす在庫を作る proptest の戦略を付けた）。
  - 各 `ensures` の前件（「入力が不変条件を満たすなら、出力は INV-* を満たす」）: Go の全関数と、Rust の注文・決済（`capture` を除く）。変換が全域なので `refines` は前提なしで成り立つ。理由は Go の節。Go の在庫は後で追加したもので、`refines` を置かず、仕様との一致も `ensures` の `spec` で前件付きで述べる（「在庫」の節）。
  - 前件に置いた関数では、生成されるランダムテストの入力の多くが前提を満たさないので、`ensures` はほぼ自明に通り、ランダムテストが実際に確かめるのは主に `refines` になる。`ensures` の保証は証明による。

### TypeScript

| 制約 | 影響 | 回避策 |
|---|---|---|
| 検証する関数の中で、文字列リテラルから列挙の値を作れない（`'captured'` は `string` で、列挙の場所に置けない。`===` で列挙とリテラルも比べられない。`switch` だけは使える） | 状態を進める関数が書けない | ブロックに TypeScript 用の状態の型を置き、列挙を `srs.md` の名前の文字列（`'AUTH_PENDING'` など）で持つ。変換は名前の表で行い、名前でない文字列は前提 `valid` で除く |
| 型引数を持つ型（`Payment String`）が検証する関数のモデルで型引数を失い、Lean が拒む | 仕様の型をそのまま使えない | 状態と出来事の型をブロックに単相で書き直した |
| オブジェクトのスプレッド（`{ ...p, status }`）が使えない | — | フィールドをすべて書く |
| `x !== null` の絞り込みが可変変数の影を作り、Lean が拒む（`mutable variable cannot be shadowed`） | 見つけた記録を変数で受けられない | `for ... of` の中で見つけた時点で `return` する形にした |
| 構造体に入れた配列へ後から `push` できない（`records may be another array`） | — | 配列を作って返す補助関数 `appendRecord` を検証する関数として分けた |
| 型引数を消した仕様の関数を部分適用のまま渡すと、生成された TypeScript の実行時に `expected a constructor object` で落ちる（`lift capture p`） | 仕様の関数を TypeScript から呼ぶテストが落ちる（証明には影響しない） | η 展開した形（`lift (capture ·) p`）にした |

### Go

| 制約 | 影響 | 回避策 |
|---|---|---|
| 検証する関数で、フィールドを持つ帰納型（sealed interface）、ポインタ、`Option` を扱えない | 出来事を `Option` の帰納型で返せない。拒否を `none` で返せない | 出来事は「種類（`Kind`、出来事なしは `none`）＋全種類のフィールド」の構造体にした。拒否は戻り値の `bool` |
| 生成されるランダムテストは型の値を無作為に作り、`requires` を満たさない入力を捨てる。捨てた数が上限を超えると失敗する。戦略を差し替える手段がない | 不変条件を `requires` にすると、注文では 200 件中 74 件しか見つからず `go test` が失敗した | `requires` を外し、不変条件を各 `ensures` の前件にした。Go の変換は全域なので `refines` は前提なしで成り立つ |
| `int64`・`uint64` は桁あふれで回る | — | 変換も同じく回る（`Int64.ofInt`・`UInt64.ofNat`）ので、`refines` はすべての入力で成り立つ。`ensures` では「金額・数量は入力のまま」と「捕捉回数は 1 以下」を使って、変換が往復で戻ることを示した |
| 構造体の要素を持つスライスへ書き込めない（`append` を含む）。スカラー（数値・文字列）のスライスは、関数の中で作ったものなら書き込めるが、それを構造体リテラルに入れて返せない（別の関数で作って返すのは可）。列挙のスライスにも書き込めない | 在庫の記録の一覧（`[]Reservation`）を更新できない | 下の「在庫」の節 |
| 生成されるランダムテストの入力の作り方を差し替えられない | 前提が強い関数（在庫）で `go test` が失敗する | 下の「在庫」の節 |

### Rust（Charon・Aeneas 経由）

| 制約 | 影響 | 回避策 |
|---|---|---|
| 仕様は Aeneas が生成した型（`order_saga_aggregates.order.Order`、`Std.I64` など）で書く | 共通の仕様の型をそのまま使えない | ブロックに変換（`ofRust`・`toRust`）を書いた。`i64`・`u64` は `BitVec.ofInt`・`ofNat` で包み、値が範囲内なら往復で戻ることを示した |
| `String::clone` と `String == String` を Aeneas が翻訳せず、公理になる | 公理があると `proved` にならない | `lean/Proofs/External.lean` で「同じ文字列を返す」「文字列として等しいか」と定義した。このモデルは信頼の前提で、`cargo test` は比べない |
| 仕様の関数で Aeneas の `Vec` を作れない（長さの証明を持つ） | `Vec` を返す関数に `refines` を書けない | `ensures(spec = ...)` で、抽象化関数を通した等式にした（在庫の節） |
| `+` は桁あふれで失敗する（overflow-checks と同じ） | `capture` の `capture_count + 1` | `capture` だけ `requires = valid`（INV-PAY-002 で 1 以下）を置き、`add_equiv` から `ok` を取り出した |
| 生成されるランダムテストに、独自の構造体・列挙の値の作り方がない（`Inputs<Payment>` がない） | `cargo test` がコンパイルできない | `strategy =` で proptest の戦略を書いた（`#[cfg(test)]`） |

## 在庫（Inventory）

在庫は 3 つの集約のうち、コレクション（引当記録の一覧）・ループ（合計・検索・書き換え）・識別子の比較を持つ唯一の集約で、言語の差が最も大きく出た。

| 言語 | 結果 | 形 |
|---|---|---|
| TypeScript | 17/17 証明済み | `for ... of` のループを持つ補助関数 3 つを別の検証する関数にし、`reserve`・`release` はそれを呼ぶ。`newOrderId`・`newSku`・`newQuantity` の 6 義務を含む。ループは `List.foldl`・`List.find?`・`++`・`List.map` に等しいことを帰納法で示した |
| Go | 18/18 証明済み | 記録の一覧を注文 ID・数量・状態の番号の 3 つのスカラーのスライスに分け、新しいスライスは補助関数で作る。`NewOrderId`・`NewSku`・`NewQuantity` の 6 義務を含む。義務はすべて `ensures`（DP コンストラクタは `refines` + `valid`）で、前提は前件に置く。ループは畳み込みと `List.find?` に等しいことを示した |
| Rust | 11/11 証明済み | `Vec<Reservation>`（`order_id: OrderId`, `quantity: Quantity`）と `for r in rs.iter()` のループ 3 つ（合計・検索・書き換え）。各ループを Aeneas の `partial_fixpoint` として、読んでいない残りの長さで帰納法を回した |

**Go で止めた理由（PR #4 の時点）。** 試したのはプローブまでで、証明は書いていない。測ったことと、そこからの推論を分けて書く。測ったこと: (1) `[]Reservation` への `append` は抽出で拒否された（`slice writes require a uniquely owned local slice literal of scalar elements`）。列挙のスライスへの書き込みも同じ。数値・文字列のスライスは、補助関数の中で作って返せば抽出できた（`func PushId(xs []string, x string) []string`）。そのため、記録の一覧を「注文 ID・数量・状態名」の 3 つのスライスに分ける形なら書ける見込みがある。(2) その形の `HeldQuantity` に `requires=valid`（3 つの長さがそろい、状態名が正しく、不変条件を満たす）を付けると、生成されたランダムテストは 200 件中 37 件しか前提を満たす入力を作れず、`go test` が失敗した。Go の生成テストには入力の作り方を差し替える手段（Rust の `strategy =` にあたるもの）がない。

推論（試していない）: `reserve` は `onHand - held` の比較が桁あふれしないことを前提にする。Go の `int64` は回るので、前提なしでは仕様と食い違う入力がありうる。そのため `refines` 自体に `requires` が要り、注文・決済で使った「前提を `ensures` の前件に移す」回避策は使えない。以上から、生成テストが通る形で在庫を結ぶ道筋が見えず、ここで止めた。`HeldQuantity` のように前提なしで `refines` が成り立つ関数（添字を長さで守り、和の回り方を仕様側の変換でそろえる）だけなら結べる可能性はある。

**その後の Go の形。** 上の推論の「`refines` 自体に `requires` が要る」は、`refines` を使わずに済ませて外した。Rust の在庫と同じく、`ensures` の `spec` で「入力が `valid` なら、結果を `ofGo` で読むと仕様の関数の結果と等しい」と書けば、前提を前件に置ける。`requires` がないので生成テストは入力を捨てない。前件の `valid` を満たす入力で確かめるテストは手で書いた。形と証明の詳細は [`../chain/NOTES.md`](../chain/NOTES.md) の「Go の在庫」にある。

**Rust の形。**

- 仕様の関数は Aeneas の `Vec`（長さの証明を持つ）を作れないので、`reserve`・`release` は `refines` ではなく `ensures(spec = ...)`、`release_records` は `ensures(same = ...)` で結んだ。`spec` は「結果を抽象化関数 `ofRust` で仕様の型に写すと、仕様の関数の結果と等しい」、`same` は「結果の要素の一覧が、仕様の `List.map` の結果と等しい」。`ofRust` は単射（`i64` は値、列挙は一対一）なので、等式による詳細化と同じ強さを持つ。`held_quantity`・`find` は `refines`。
- `String` の `==` と `clone` は Aeneas が翻訳しないので、`lean/Proofs/External.lean` にモデルを書いた（信頼の前提）。
- 合計の `+` は桁あふれで失敗する。数量が正で、HELD の合計が `onHand`（`i64`）以下という不変条件（INV-INV-001・003）から、途中の和がすべて `i64` に収まることを示した（共通の補題 `heldQuantity_nonneg`）。`Vec::push` は長さが `usize` の上限に達すると失敗するので、前提 `valid` に「長さが上限未満」を含めた。
- ランダムテストの入力は、不変条件を満たす在庫を作る proptest の戦略（注文 ID が重ならない、数量が正、HELD の合計以上の在庫数）にした。
- 証明の量は `rust/lean/Proofs/Inventory.lean` で約 400 行。TypeScript（`ts/lean/Proofs/Inventory.lean`、約 230 行）の 1.7 倍で、多くは Aeneas の反復子（`IteratorSliceIter.next`）、`partial_fixpoint` のループ、`Result` の扱いに使った。


## 仕様の判断（`srs.md` が決めていないこと）

- **冪等な繰り返しは同じ出来事を返す。** 確定済みの決済への `capture`、取消済みの決済への `void`、キャンセル要求済みの注文への `requestCancel`、RELEASED の記録への `release` は、状態を変えずに同じ出来事（`PaymentCaptured`・`AuthorizationVoided`・`CancellationRequested`・`StockReleased`）を返す。サーガが「成功するまで再試行」したときに成功の応答を得られるようにするため。
- **記録済みの注文への `reserve` は、その記録の結果を返す。** HELD なら `StockReserved`、REJECTED なら `StockReservationRejected`。RELEASED の記録も一度は引き当てたので `StockReserved` を返す（注文はもう RESERVING でないので無視する）。
- **数量・金額が 1 未満のコマンドは拒否する。** `place` と `requestAuthorization` は `none`（Go は `false`）を返す。`reserve` は記録も出来事も作らない。`Quantity`・`Money` の検証と INV-ORD-001・INV-PAY-001・INV-INV-003 を守るため。
- **通貨は持たない。** `Money` は通貨の最小単位の値だけにした。通貨を読む振る舞いも不変条件もない。
- **INV-INV-002 は「注文 ID の一覧に重複がない」（`List.Nodup`）とした。** `srs.md` の式「r1.orderId = r2.orderId ⇒ r1 = r2」は、一覧に同じ記録が 2 つあっても成り立つが、説明の「1 件まで」に合わせた。
- **`requestCancel` の拒否理由は列挙（CONFIRMED・FAILED）にした。** `srs.md` では文字列。与信失敗による補償中の注文も FAILED（BR-107）。
- **与信の結果を受け付ける範囲。** 決済の `recordAuthorizationResult` は AUTH_PENDING と AUTH_UNKNOWN（タイムアウトの後に届いた応答）で受け付ける。`recordQueryResult` も同じ範囲で、UNKNOWN は何も変えない。

### Quint のモデル（`../quint/order_saga.qnt`）との違い

- Quint は各操作をガード（`can...`）と更新に分け、ガードが偽なら操作が起きない。Lean の関数は全域で、合わない段階では状態を変えない。状態の変化は同じ。
- 注文の `UNKNOWN` の結果を、Quint は authorizationStep が REQUESTED のときだけ受け付ける。Lean は AUTHORIZING なら受け付け、すでに UNKNOWN なら同じ値を書く（状態は変わらない）。
- 在庫の記録を、Quint は注文 ID からのマップ（INV-INV-002 は構造で成り立つ）、Lean は一覧で持つ。Quint は記録のない注文だけ `reserve`、HELD だけ `release` を受け付け、Lean は上の冪等な扱いをする。
- Quint は金額を持たない（INV-ORD-001 の金額の部分と INV-PAY-001 を扱わない）。Lean は持つ。

## この PoC が示していないこと

- 集約をまたぐ性質（SAF-*・EVC-*）。ここで示したのは集約 1 つの中の不変条件だけ。
- ここの Lean の仕様と、Quint のモデルを詳細化する実行可能な遷移関数（`../lean-spec/OrderSagaExec.lean`、Issue #1 の検証チェーンの 3 段目）との接続。今回の Lean の仕様は `srs.md` から直接書いた。この接続は後で [`../chain/NOTES.md`](../chain/NOTES.md) で証明した。上の「Quint のモデルとの違い」の扱いもそこに書いた。
- `srs.md` の `available()` は Lean の仕様の関数としてあるが、ホスト言語の関数としては結んでいない（`reserve` の中で使う `heldQuantity` は結んだ）。
- 入出力を持つ外側（シェル）と、モデルに基づくテスト（MBT）。[`../mbt`](../mbt) で扱った。
