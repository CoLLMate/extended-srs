<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 注文サーガ PoC の資料

- [REPORT.md](../REPORT.md): 林様向けの最終報告書（導入の理由・未然検出と解消の実証・4 段階の検証チェーンと実測結果・限界と切れ目・ツールとの疎結合アーキテクチャ・extended-srs 本体への拡張提案・次の判断事項）
- [report.pdf](report.pdf): `../REPORT.md` の内容と Mermaid 図を PDF に出力したもの
- [overview.md](overview.md): PoC の目的・導入の理由・題材・検証チェーンの各段階の結果・残課題を、スライド形式でまとめた概要
- [overview.pdf](overview.pdf): `overview.md` の内容と SVG・Mermaid 図をスライド形式の PDF に出力したもの
- [verification-layer.md](verification-layer.md) / [verification-layer.pdf](verification-layer.pdf): ツールに依存しない検証記録層の PoC 概要資料（現在は extended-srs 本体の `srs.md` 正本＋機械生成証拠 `.verification/evidence/*.json`＋5 アダプター＋MCP 運用へ移行済み）
- [statechart.md](statechart.md) / [statechart.pdf](statechart.pdf): `statechart-qnt` で TLC 検証した単一注文モデルの状態遷移図（正常モデルと障害再現モデル B1 の Pele SVG・Mermaid ソース・最短違反経路・再生成手順）

## PDF の作り直し（`npm run build:pdf`）

リポジトリのルートで次を実行すると、SVG 図 5 枚（`figures/fig-*.svg`）を作り直し、そのあと PDF 4 つ（`overview.pdf`・`report.pdf`・`verification-layer.pdf`・`statechart.pdf`）を md から作ります。

```sh
npm ci
npx puppeteer browsers install chrome
npm run build:pdf
```

- スクリプト: `figures/gen/build-pdf.mjs`（見た目の指定は `figures/gen/pdf-styles.css`）
- 元にする md: `overview.md`（スライド、A4 横）、`../REPORT.md`（A4 縦）、`verification-layer.md`（A4 縦）、`statechart.md`（A4 縦）
- md の ` ```mermaid ` のブロックは Mermaid が SVG に描きます。md の画像参照（`figures/*.svg`）は SVG をそのまま埋め込みます。
- 図の最小文字: `build-pdf.mjs` の `MIN_PT` に、図ごとの最小文字（pt）を決めてあります（元の PDF の最小文字と 6pt の大きい方）。PDF 上の図の文字がこれを下回ると、ビルドが失敗します。
- スライドで図を大きくする必要があるときは、図の後ろの表や箇条書きを次のスライドに移します（見出しに「（続き）」を付けます）。文書の Mermaid の図は、必要なら枠を元より高くします。
- 縦の頁では文字が小さくなる図は、図だけを横長の頁に置きます（`statechart.pdf` の図はすべて A3 横、`report.pdf` の検証の段階の図は A4 横）。図の直前の見出しも同じ頁に移します。

必要なもの:

- Node.js 24 以上（`marked`・`mermaid`・`puppeteer` は `npm ci` で入ります）
- Puppeteer が使う Chrome（上の `npx puppeteer browsers install chrome` で入ります。別の Chrome を使うときは環境変数 `PDF_CHROME` に実行ファイルのパスを指定します）
- Python 3 と Pillow（SVG 図の生成に使います。`pip install pillow`。Pillow を入れた Python が `python3` と別のときは、環境変数 `PDF_PYTHON` にその Python のパスを指定します。例: `python3 -m venv .venv && .venv/bin/pip install pillow` のあと `PDF_PYTHON=.venv/bin/python npm run build:pdf`）
- 日本語フォント: macOS は標準のヒラギノ。Linux は Noto Sans JP または Noto Sans CJK JP と、等幅の Noto Sans Mono CJK JP（または DejaVu Sans Mono）を入れてください。フォントが違うと、改行位置や頁の分かれ方が少し変わります。

出力先を変えるときは環境変数 `PDF_OUT_DIR` にフォルダを指定します（既定は `examples/order-saga/docs`）。
