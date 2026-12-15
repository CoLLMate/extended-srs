# 検証アダプターの導入

Extended SRS のリリースに含まれるソースから、必要な検証だけをプロジェクトや CI に追加できます。Node.js 24 と npm を用意し、取得した Extended SRS のルートで core を一度ビルドします。`--include=dev` はビルドに使う TypeScript をインストールします。

```sh
npm --prefix extended-srs-core ci --include=dev
npm --prefix extended-srs-core run build
```

| アダプター | インストール（使う行だけ実行） | 提供する入口 |
| --- | --- | --- |
| [Quint](quint/README.md) | `npm --prefix adapters/quint ci --omit=dev` | 計画、構文照合、モデル実行。API から否定対照を指定 |
| [MBT](mbt/README.md) | `npm --prefix adapters/mbt ci --omit=dev` | トレース・ドライバーひな形の生成、API から対象実装に対して再生 |
| [Lean](lean/README.md) | `npm --prefix adapters/lean ci --omit=dev` | 仕様証明・実装証明の計画、ひな形、実行と結果検査 |
| [BDD / E2E](bdd-e2e/README.md) | `npm --prefix adapters/bdd-e2e ci --omit=dev` | Gherkin 生成、実装ドライバーと期待値を渡す E2E API |
| [構造化 E2E](structured-e2e/README.md) | 上の BDD / E2E を導入後、`npm --prefix adapters/structured-e2e ci --omit=dev` | 分割仕様と手順の検査、ドライバーによる途中観測、受入条件ごとの証拠生成 |
| [PBT / Mutation](pbt-mutation/README.md) | `npm --prefix adapters/pbt-mutation ci --omit=dev` | 性質を実行する API、ミューテーションレポートを評価する CLI |

たとえば Quint を選んだら、上のインストール後に次を実行します。自分のプロジェクトを検査するときは `srs.md` の絶対パスを指定してください。利用先と Extended SRS のチェックアウトは別の場所に置けます。

```sh
npm --prefix adapters/quint run cli -- plan "$PWD/examples/order-saga/srs.md"
```

各 API は選んだアダプターの `src/index.ts` から読み込めます。[Quint と MCP の実行例](../examples/order-saga/quint/README.md#quint-の結果を-mcp-に登録する)は、同梱のモデルで正常系と否定対照を実行し、証拠 JSON を登録するまでの手順です。プロジェクトで使う CI やエージェントには、そのプロジェクトで採用したレーンの実行コマンドを設定します。
