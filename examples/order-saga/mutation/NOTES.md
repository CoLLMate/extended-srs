# 作用外殻ミューテーションテスト ベースライン分析

既存の MBT（350 トレース）と BDD（12 シナリオ）をそのまま使い、Lean 証明の外側にある 3 言語の作用外殻にミューテーションテストを実行した。TypeScript は 78.88%（254/322）、Go は 56.00%（14/25）、Rust は 93.02%（40/43）だった。生き残ったミュータントを全件確認したところ、3 言語に共通して「決済ゲートウェイの順序外・重複決定ガード」「ドメインプリミティブの不正入力境界」「注文金額の乗算検証」の 3 つがテストの穴として浮かび上がった。

この計測では外殻の実装や既存テストには一切手を入れていない。次のステップで導入する Property-Based Testing（PBT）が狙うべき対象を、推測ではなく実測で特定することが目的である。

## ベースライン実測スコア

| 言語 | 対象ファイル | ツール | 実行スイート | 実行可能数 | Killed | Survived | Timeout | Unviable | スコア |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript | `mbt/ts/shell.ts` | StrykerJS 10.1.1 | MBT 350 本 + BDD 12 本 | 322 | 254 | 68 | 0 | 0 | **78.88%** |
| Go | `mbt/go/shell/shell.go` | gremlins v0.8.0 | MBT 350 本（論理演算子反転を含む） | 25 | 14 | 11 | 0 | 2 | **56.00%** |
| Rust | `mbt/rust/src/lib.rs` | cargo-mutants 27.1.0 | MBT 350 本 | 43 | 40 | 3 | 0 | 8 | **93.02%** |

Go の `gremlins` は既定オプション（論理演算子反転なし）だと 12/13 killed（92.31%、Survived 1 件）になる。`--invert-logical` を有効にすると `||` と `&&` の反転が 10 件追加され、入力境界ガードの穴が露出して 56.00% になった。また `bdd/go` は別 Go モジュールのため `gremlins` の単一モジュール実行には含まれない。

## 3 言語に共通する実ギャップ（次の PBT の標的）

生き残ったミュータントのうち、観測可能な振る舞いが変わるのに既存テストが見逃した実ギャップは 4 種類に集約される。

### 1. 決済ゲートウェイの順序外・重複決定ガード（TS / Go / Rust 全言語）

- TypeScript: `mbt/ts/shell.ts:67-68`（4 件: `if (!this.requested.has(key) || this.decisions.has(key)) return false;` の条件・論理演算子・本体・戻り値）
- Go: `mbt/go/shell/shell.go:80`（1 件: `!g.requested[key] || done` → `&&`）
- Rust: `mbt/rust/src/lib.rs:91`（1 件: `!self.requested.contains(key) || self.decisions.contains_key(key)` → `&&`）

Quint モデルでは `gatewayDecide` アクションの事前条件が「要求済みかつ未決定」を保証しているため、MBT トレースは要求前の決定や 2 回目の決定を一度も呼ばない。BDD も正常系・タイムアウト系のみを扱うため、このガードは 3 言語すべてで未検証だった。PBT で任意のキー列と決定列を `decide` に流し、「未要求キーは拒否される」「一度決まったキーは上書きされない」を検証すれば 3 言語とも即座に落とせる。

### 2. 外殻境界でのドメインプリミティブ不正入力と未知エンティティ（TS / Go）

- TypeScript: `mbt/ts/shell.ts:131-132`（不正 SKU、3 件）、`L175`（未知 SKU、1 件）、`L184-189`（`placeOrder` の `oid`/`cid`/`skuDP`/`qty`/`amt` の `null` チェックと `placed === null`、18 件）、`L202`（未知注文のキャンセル戻り値 `false` → `true`、1 件）、`L251, 259, 264, 279, 283, 299, 305, 309, 317, 333`（内部ハンドラの存在チェック・DP 生成チェック、29 件）
- Go: `mbt/go/shell/shell.go:196`（`exists || !known` → `&&`、1 件）、`L204`（`!validID || !validCustomer || !validSku || !validQty || !validAmt` の `||` → `&&`、4 件）、`L286`（`onReserve` の `!validID || !validQty`、1 件）、`L326`（`onAuthorize` の `!validPID || !validID || !validAmt`、2 件）

MBT のトレースは常に有効な注文 ID・SKU・数量（1〜3）だけを使い、BDD の 12 シナリオも業務上の有効入力だけを使う。そのため、空文字・0 以下の数量・未登録 SKU・未知の注文 ID といった境界外入力を外殻が拒否する経路がテストされていない。PBT で任意の文字列や整数（0、負数、極大値）を `placeOrder` や `cancelOrder` に渡して「不正入力は必ず `false` を返し、状態を変えない」を検証すれば、この群をまとめて検出できる。

### 3. 注文金額の計算式 `quantity * UNIT_PRICE` の未検証（Rust）

- Rust: `mbt/rust/src/lib.rs:217`（1 件: `quantity * UNIT_PRICE` → `quantity + UNIT_PRICE`）

`quantity / UNIT_PRICE` は `1 / 100 = 0` になって `new_money(0)` が `None` を返すため検出されたが、`quantity + UNIT_PRICE` は正の整数（例: `1 + 100 = 101`）になるため `new_money` を通過する。Quint モデルは金額を抽象化しており、BDD も `order.amount` の数値を検証していないため生き残った。PBT で「任意の正の数量に対し、作成された注文の金額が `quantity * UNIT_PRICE` と一致する」を不変条件として置けば検出できる。

### 4. `CancelOrder` の戻り値（Go MBT 単独実行の制約）

- Go: `mbt/go/shell/shell.go:223`（1 件: `return e.Kind == order.KindCancellationRequested()` → `!=`）

MBT リプレイドライバは `CancelOrder` の真偽値戻り値を見ず、注文状態の遷移だけを照合する。TypeScript では StrykerJS が BDD も同時に実行したため `bdd/ts` がこのミュータントを検出した。Go では `bdd/go` が別モジュールのため `gremlins` 実行時に走らず生き残った。

## 等価ミュータントの分類

以下の生き残りミュータントは、この外殻の仕様上、観測可能な振る舞いを変えない等価ミュータントである。テストを足して無理にスコアを上げる対象ではない。

| 対象 | 箇所と件数 | 等価である理由 |
| --- | --- | --- |
| `Shell.retry` の空実装化 | TS `L354-358`（6 件）、Rust `L410`（1 件） | `saveOrder` がすでに `commandFor(o)` を集合（`Set` / `BTreeSet`）の `sent` に登録しており、`deliver` は要素を削除しない。同じコマンドを再投入しても集合の中身は変わらない。 |
| `commandFor` の `AUTHORIZING && REQUESTED` → `\|\|` | TS `L99`（3 件）、Go `L113`（1 件） | Lean で証明された Order 状態機械において、`authorizationStep == REQUESTED` は `status == AUTHORIZING` のときに限り成立し、逆も成り立つ。到達可能な状態では両条件が同値になる。 |
| `onReserve` / `onRelease` の網羅分岐とオプショナルチェーン | TS `L269, 271`（3 件）、`L288`（2 件）、`L375`（1 件） | 有効な `OrderId`・`Quantity` に対する `inventory.reserve` は必ず `stockReserved` か `stockReservationRejected` を返し、`inventory.release` は保留中なら必ず `stockReleased` を返す。 |

## まとめと PBT 導入後の再計測（Before → After）

実ギャップと等価ミュータントを切り分けた結果、ベースライン（PR #18）の生き残り内訳は次の通りだった。

- TypeScript: 68 件のうち 実ギャップ 56 件、等価ミュータント 12 件
- Go: 11 件のうち 実ギャップ 10 件（うち 1 件は BDD 未統合によるもの）、等価ミュータント 1 件
- Rust: 3 件のうち 実ギャップ 2 件、等価ミュータント 1 件

そこで、外殻の本番ロジックには一切手を入れず、3 言語すべてに Property-Based Testing（TS: `fast-check`、Go: `pgregory.net/rapid`、Rust: `proptest`）を追加した。6 種の Domain Primitive 境界、`FakeGateway.decide` の順序外・重複ガード、外殻境界の不正入力・未知エンティティ、`order.amount = quantity * UNIT_PRICE` の金額計算、ランダム操作列による `SAF-001〜004` の 5 群を検証し、同じミューテーションツールを再実行した結果が以下である。

| 言語 | ツール | Before（MBT + BDD） | After（MBT + BDD + PBT） | 改善幅 | 残存ミュータントの内訳 |
| --- | --- | --- | --- | ---: | --- |
| TypeScript | StrykerJS 10.1.1 | 78.88%（254/322, Survived 68） | **89.44%**（288/322, Survived 34） | **+10.56 pt**（+34 killed） | 等価ミュータント 12 件＋既検証済み DP に対する到達不能な防御的 null チェック 22 件 |
| Go | gremlins v0.8.0 | 56.00%（14/25, Survived 11） | **88.00%**（22/25, Survived 3） | **+32.00 pt**（+8 killed） | 等価ミュータント 1 件（`CommandFor`）＋`onAuthorize` 内の到達不能な DP 再検証 2 件（実ギャップ 0 件） |
| Rust | cargo-mutants 27.1.0 | 93.02%（40/43, Survived 3） | **97.67%**（42/43, Survived 1） | **+4.65 pt**（+2 killed） | 等価ミュータント 1 件（`Shell::retry`）のみ（実ギャップ 0 件） |

3 言語に共通して特定した 3 つの実ギャップ（決済ゲートウェイの順序外・重複決定ガード、外殻境界の DP 不正入力・未知エンティティ、Quint モデルが抽象化していた `quantity * UNIT_PRICE` の金額計算）および Go の `CancelOrder` 戻り値は、すべて PBT によって検出・解消された。Go と Rust では到達可能な実ギャップが 0 件になり、TypeScript でも生き残り数がちょうど半減（68 → 34）した。
