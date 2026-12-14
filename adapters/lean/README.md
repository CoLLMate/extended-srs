# Extended SRS Lean Adapter

`srs.md` を唯一の正本として、仕様証明（`lean-spec` / Veil: `quint verify --backend veil --proofs`）および実装証明（`lean-impl` / `leanfran`（TypeScript）・`aeneas`（Rust））の対象性質・集約不変条件一覧と実行構成を自動導出し、`lakefile.toml`・`lean-toolchain`・証明スタブのひな形生成、証明出力の厳密検査（`✓ <名前> is proved`・`sorry` / `axiom` 検出）、否定対照検証、機械生成証拠（`VerificationOutcome` JSON）の出力までを行う外付けアダプターです。

証明を実行する環境に、採用するレーンのツールチェーンを用意してください。

## 準備と CLI

[共通の準備](../README.md)を済ませて、Extended SRS のルートで実行します。計画とひな形の生成には Node.js 24、証明の実行には対象に合った Lean ツールチェーンが必要です。

```sh
npm --prefix adapters/lean ci --omit=dev
npm --prefix adapters/lean run cli -- plan "$PWD/examples/order-saga/srs.md"
```

自分のプロジェクトで `plan` の対象と生成先を確認し、次の順に進めます。`scaffold` は新規の証明ファイルを生成し、既存ファイルを維持します。生成したひな形に対象実装の定義と証明を書いてから `run` を実行します。

```sh
srs=/absolute/path/to/srs.md
npm --prefix adapters/lean run cli -- scaffold "$srs"
npm --prefix adapters/lean run cli -- run "$srs" --lane lean-spec
npm --prefix adapters/lean run cli -- run "$srs" --lane lean-impl
```

| レーン | 利用プロジェクトの準備 | 実行 |
| --- | --- | --- |
| `lean-spec` | 対象の Quint モデル、不変条件、Veil の証明ファイル | `quint verify --backend veil --proofs` を含む計画上のコマンド |
| `lean-impl`（TypeScript） | 対象の実装、leanfran の設定と証明 | `leanfran check` |
| `lean-impl`（Rust） | Aeneas で得た定義と、それに対する Lean 証明を Lake プロジェクトに用意 | 計画にある証明モジュールを `lake build` |

`run` は各レーンの証明と指定された否定対照を 1 件ずつその環境で実行し、レーン別の `outcomes` と `evidencePaths` を返します。証明の合否は各要件の `outcomes[].outcomes[].result` で確認します。既存の証明ログを照合する場合は、対象に合わせて `verify-output` に `veil`、`leanfran` または `aeneas` を指定します。

```sh
npm --prefix adapters/lean run cli -- verify-output veil /absolute/path/to/output.log --proof /absolute/path/to/Proof.lean --expect SAF_001
```

## 否定対照

`runLeanAdapter` の `negativeControls` に、対象の `lane`・`ref`、欠陥の種類を示す `kind`、対照の `targetFile` を指定します。壊したモデルや実装を検証する場合はその `command` も渡します。通常の証明の `proved` と、意図した欠陥を検出した対照の `control: true`・`result: "failed"` をそれぞれ確認します。引数の詳細と、Veil を使った証明の実例を参照できます。[否定対照の型](src/types.ts) · [注文サーガの仕様証明](../../examples/order-saga/lean-spec/README.md)
