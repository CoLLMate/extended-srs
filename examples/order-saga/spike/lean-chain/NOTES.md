# スパイク: Lean の検証チェーンはつながるか

Issue #1 の「仕様のつながり」の 2〜4 段目を、在庫 1 SKU の引き当てと戻しという小さな題材で試した。本番のモデルではない。検証チェーンのうち最も弱い箇所を先に確かめるためのもの。

## 結論

検証チェーンは 1 本の Lean v4.35.0 で全段階つながった。(a)〜(c) のどれも動き、止まった段階はない。

| 段 | 結果 | 確かめたコマンド |
|---|---|---|
| (a) Quint の埋め込みと不変条件の証明 | 成功 | `quint verify stock.qnt --backend veil --proofs StockProof.lean --invariants reservedWithinStock` → `✓ reservedWithinStock is proved` |
| (b) 実行できる Lean 関数が埋め込みを詳細化する | 成功 | `lake build StockRefine`（`step_refines`・`step_complete`・`init_*`・`step_veil`。標準の公理だけ） |
| (c-TS) leanfran | 成功 | `leanfran --lang typescript check --require proved` → `reserve`・`release` の `refines` が `proved` |
| (c-Go) leanfran | 成功 | `leanfran --lang go check --require proved` → `Reserve`・`Release` の `refines` が `proved` |
| (c-Rust leanfran) | 成功 | `leanfran --lang rust check --require proved` → `reserve`・`release` の `refines` が `proved`。`cargo test` も通る |
| (c-Rust Aeneas/Charon) | 成功（leanfran 経由） | 上と同じ実行。`charon cargo --preset=aeneas` と `aeneas -backend lean` が関数 2 つを翻訳した |

Rust では leanfran の Rust 対応（`cargo-leanfran`）が Charon と Aeneas を呼んで関数を Lean に翻訳する。今回の Charon と Aeneas は leanfran の駆動の下で動かしただけで、Aeneas を単独で動かして結果を比べてはいない。表の (c-Rust Aeneas) と (c-Rust leanfran) は同じ 1 回の実行で確かめた。

各言語の `lean/Proofs/Chain.lean` は、ホストの関数が値を変えたら、その変化が Veil の意味での `stock.qnt` の遷移になる、という 1 つの定理にまとめてある。公理は `propext`・`Classical.choice`・`Quot.sound` だけ。`leanfran check` は `Chain.lean` もビルドするが、そのビルドが失敗しても終了コードは 0 のままだった（Rust で `Chain.lean` をわざと壊して確かめた）。`check` の終了コードが見るのは証明義務の証明だけ。そのため検証チェーン全体の定理は、各ワークスペースで `lake build Proofs.Chain` を別に実行して確かめる必要がある（下の再現手順）。

### 判断

ツールの接続（Quint の埋め込み → 実行可能な Lean → 3 つのホスト言語）は、整数 2〜3 個を受け取る純粋な関数については、1 本の Lean で動く。本番のモデルでも同じ接続方法が使える見込みは高い。ただし、今回の題材が試していないことがあり、そこに本番の費用と危険がある。

費用は主に次の所にかかる。

1. (b) の手書きの証明。`StockRefine.lean` はアクション 2 つで 102 行あり、`#gen_steps` が残す穴（Veil の遷移関係から `Step` への向きしかない）を `step_veil` で自分でふさいだ。アクションと状態が増える本番のモデルでは、ここが最も重くなる見込み。
2. 固定幅の整数。Go の `int64` は桁あふれで値が回り、Aeneas の `i64` は桁あふれで失敗する。仕様側は `Int` なので、関数ごとに「前提の下では桁あふれしない」証明が要る。証明の行数は TS（`bigint`）19 行、Go 53 行、Rust 88 行だった。
3. 版の固定。Quint 0.35.0、Veil、leanfran 0.16.0、Aeneas `c5eb4a28`、Mathlib v4.35.0 が同じ Lean の版に乗っている。どれか 1 つを上げると、残りもそろえて上げる必要がある。mise にある Aeneas の nightly はすでに v4.36.0 で、このままでは使えない。
4. ビルドの時間。Aeneas は Mathlib を引くので、Rust のワークスペースは約 1,800〜2,900 のジョブを組む。今回の最初の `sync` は 1 分 44 秒だった。ただし `../lean/.lake/packages` にパッケージがすでにあり、Mathlib のビルド結果がキャッシュから来たかどうかは確かめていない。何もない状態からの時間は測っていない。Aeneas 本体を nix でソースからビルドすると OCaml のコンパイルに数分かかる。CI では両方のキャッシュが要る。

今回の題材が試していないこと:

- 状態を持つ構造体や enum、マップなどのコレクション、ループ、`&mut`、並行性。leanfran の Rust ガイドによると、Aeneas が知らない型（`BTreeMap` など）は `lean/Proofs/External*.lean` に手でモデルを書く必要がある。Aeneas は `unsafe`・内部可変性・並行性を扱わない。
- Go と Rust の詳細化は `requires`（`reservedWithinStock`）の下でだけ成り立つ。呼び出し側がこの前提を守ることは証明していない。
- 検証チェーンが示すのは関数 1 つずつの正しさ。saga の原子性や公平性の性質は検証チェーンの外にある。

## 詳細

### (a) と (b)

- `lean/lakefile.lean` は Quint の Lean ライブラリをタグ v0.35.0 のコミットで require する。Veil と依存はそこから来る。
- `StockProof.lean` は `quint_module "stock.qnt"` と `#gen_steps` で遷移を `Step` として受け取り、`reachable_induction` で `reservedWithinStock` を示す。
- `StockRefine.lean` は `StockExec.step` の各ステップが `Step` であること、逆に `Step` の各ステップが `StockExec.step` で出せること（何でも拒む関数で詳細化を満たす抜け道をふさぐ）を示す。`#gen_steps` は Veil の遷移が `Step` であることしか示さないので、`step_veil` で Veil 自身の遷移関係まで届かせた。

### (c) leanfran

3 言語とも `leanfran.toml` の `[[require]] path = "../lean"` で同じ Lake パッケージを読み、Veil などのパッケージは `packages-dir = "../lean/.lake/packages"` で共有する。`refines=` の先は `StockExec.reserveQty`・`releaseQty` を包んだ仕様。

- TS: 仕様は `StockExec` をそのまま呼ぶ（`Int` 同士）。
- Go: 仕様は `Int64` を `Int` に直して `StockExec` を呼ぶ。`requires=withinStock` の下で桁あふれしないことを `Int.bmod` で示した。
- Rust: 仕様は Aeneas の `Std.I64` を `Int` に直して `StockExec` を呼び、結果を `Std.I64` に戻す。`Std.I64.ofInt` は範囲内である証明を引数に取るので、範囲外なら `none` を返す `toI64?` を挟んだ（最初の版はここで `could not synthesize default value for parameter 'hInBounds'` で止まった）。Aeneas が翻訳したモデルは `Result (Option Std.I64)` を返し、引き算と足し算はそれぞれ桁あふれで失敗しうる。証明では `IScalar.sub_equiv`・`add_equiv` から「前提の下では `ok`」を取り出した。Aeneas の `step*` は等式の形の証明義務には適用できなかった。

### Rust のツール

- `nix build 'github:conao3/lean-leanfran/v0.16.0#rust'` は leanfran、`cargo-leanfran`、Charon 0.1.313（`8cae8fd1`）、Aeneas（`c5eb4a28`）をまとめて作る。Charon は自前の Rust nightly で訳すので、手元の Rust（1.100.0）はクレートのビルドだけに使う。
- 前の作業者が始めた nix ビルドは Aeneas の OCaml のコンパイル中に中断されていた。同じコマンドをやり直すと数分で完了した。
- crates.io の `leanfran` 0.16.0・`leanfran-build` 0.16.0 でクレートはそのままビルドでき、`cargo test` は Lean の本体と Rust の関数を乱数で比べる。

### 再現の手順

```sh
export SPIKE_TOOLS=...   # 上の「実行環境」のディレクトリ
source env.sh
(cd lean && quint verify stock.qnt --backend veil --proofs StockProof.lean --invariants reservedWithinStock && lake build StockRefine)
(cd ts && npm ci && leanfran --lang typescript check --require proved)
(cd go && leanfran --lang go check --require proved && go test ./...)
(cd rust && leanfran --lang rust check --require proved && cargo test)
# check の終了コードは Chain.lean の失敗を検出しないので、検証チェーン全体の定理は別にビルドする
for w in ts/.leanfran/typescript/workspace go/.leanfran/go/workspace rust/.leanfran/rust/workspace; do (cd $w && lake build Proofs.Chain); done
```
