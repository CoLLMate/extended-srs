// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
//
// docs の PDF 3 つ（overview.pdf / report.pdf / verification-layer.pdf）を md から作る。
/* global window, document, getComputedStyle */
// 使い方: リポジトリのルートで `npm run build:pdf`
//   1. Python の生成スクリプト（このフォルダの fig-*.py）で SVG 図 5 枚を docs/figures/ に作り直す
//   2. md を HTML にする（marked）。overview.md は `---` で区切ったスライド、REPORT.md と verification-layer.md は A4 縦の文書
//   3. ```mermaid のブロックは、ブラウザの中で Mermaid が SVG に描く（元の PDF と同じ既定のテーマ）
//   4. md の画像参照（figures/*.svg）は SVG をそのまま埋め込む
//   5. Puppeteer（Chrome）で PDF にする
// 環境変数:
//   PDF_PYTHON  Python のコマンド（既定: python3）
//   PDF_CHROME  Chrome の実行ファイル（既定: Puppeteer が入れた Chrome）
//   PDF_OUT_DIR 出力先（既定: examples/order-saga/docs）

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';
import puppeteer from 'puppeteer';

const GEN = path.dirname(fileURLToPath(import.meta.url)); // examples/order-saga/docs/figures/gen
const DOCS = path.resolve(GEN, '../..'); // examples/order-saga/docs
const SAGA = path.resolve(DOCS, '..'); // examples/order-saga
const OUT = process.env.PDF_OUT_DIR ? path.resolve(process.env.PDF_OUT_DIR) : DOCS;

// 図の文字の最小サイズ（pt）。元の PDF の図の最小文字と 6pt の大きい方。これを下回る図があるとビルドを失敗させる。
// SVG の図はファイル名、Mermaid の図は文書内の出現順で指定する。
const MIN_PT = {
  svg: {
    'fig-seq': 6.9,
    'fig-state': 6,
    'fig-split': 8.1,
    'fig-chain': 6,
    'fig-vlayer': 6,
    chart: 6,
  },
  mermaid: {
    overview: [9.5],
    report: [7.6, 6.14, 6.0, 6.1, 6],
    'verification-layer': [12.1],
    statechart: [6],
  },
};
// 文書の Mermaid の図の枠（pt）と描き方。w・h は元の PDF の薄い灰色の枠を測った値（h=0 は高さ指定なし）。
// maxScale は 1 単位あたりの最大 pt（0.75 は CSS の 1px=0.75pt の等倍）。direction は PDF だけで流れの向きを変える、plain は枠線を引かない（元の PDF にも枠はなかった）、wrappingWidth は PDF だけで箱の中の文字を折り返す幅（px）を広げる（md は変えない）。
// 枠の高さは、最小文字 MIN_PT を満たすのに必要なら元の枠より高くなる。wide は図だけを A4 横の頁に置く（横に広く、縦の頁では文字が小さくなる図）。
const FIG_BOXES = {
  report: [
    { w: 510, h: 170 },
    { w: 510, h: 391 },
    { w: 510, h: 458 },
    { w: 510, h: 115, direction: 'TB' },
    { w: 510, h: 0, wide: true },
  ],
  'verification-layer': [{ w: 516, h: 0, maxScale: 0.76, wrappingWidth: 260, plain: true }],
};

const DOCS_TO_BUILD = [
  { name: 'overview', md: path.join(DOCS, 'overview.md'), kind: 'slides' },
  { name: 'report', md: path.join(SAGA, 'REPORT.md'), kind: 'doc', widePage: { w: 297, h: 210 } },
  { name: 'verification-layer', md: path.join(DOCS, 'verification-layer.md'), kind: 'vl' },
  // statechart.md の図（statechart-qnt の SVG と Mermaid）は大きいので、すべての図を 1 つずつ A3 横の頁に置く
  {
    name: 'statechart',
    md: path.join(DOCS, 'statechart.md'),
    kind: 'doc',
    widePage: { w: 420, h: 297, all: true },
  },
];

// ---------- 1. SVG 図の生成 ----------
function buildFigures() {
  const python = process.env.PDF_PYTHON || 'python3';
  for (const f of ['fig-chain.py', 'fig-seq.py', 'fig-split.py', 'fig-state.py', 'fig-vlayer.py']) {
    const r = spawnSync(python, [path.join(GEN, f)], { cwd: GEN, encoding: 'utf8' });
    if (r.status !== 0) {
      process.stderr.write(r.stdout || '');
      process.stderr.write(r.stderr || '');
      throw new Error(`SVG 図の生成に失敗しました: ${f}`);
    }
    process.stdout.write(r.stdout);
  }
}

// ---------- 2. md -> HTML ----------
const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// コードブロックの外にある `---` の行で区切る
function splitSlides(md) {
  const slides = [];
  let cur = [];
  let inFence = false;
  for (const line of md.split('\n')) {
    if (/^```/.test(line)) {
      inFence = !inFence;
    }
    if (!inFence && line.trim() === '---') {
      slides.push(cur.join('\n'));
      cur = [];
      continue;
    }
    cur.push(line);
  }
  slides.push(cur.join('\n'));
  // 著作権コメントだけの先頭部分は、表紙に含める
  return slides.filter((s) => s.replace(/<!--[\s\S]*?-->/g, '').trim() !== '');
}

function inlineSvg(svgPath) {
  let svg = readFileSync(svgPath, 'utf8');
  svg = svg.replace(/<\?xml[^>]*\?>\s*/, '');
  // width/height を外し、viewBox で縦横比を保って枠に合わせる
  svg = svg.replace(/<svg([^>]*)>/, (m, attrs) => {
    const a = attrs.replace(/\s(width|height)="[^"]*"/g, '');
    return `<svg${a} preserveAspectRatio="xMidYMid meet">`;
  });
  return svg;
}

function renderMarkdown(md, mdDir, docName = '') {
  const renderer = new marked.Renderer();
  let mermaidIndex = 0;
  renderer.code = ({ text, lang }) => {
    if (lang === 'mermaid') {
      const i = mermaidIndex++;
      const { direction, wrappingWidth } = (FIG_BOXES[docName] || [])[i] || {};
      let src = direction ? text.replace(/^(\s*flowchart\s+)\w+/, `$1${direction}`) : text;
      if (wrappingWidth) {
        src = `%%{init: {"flowchart": {"wrappingWidth": ${wrappingWidth}}}}%%\n${src}`;
      }
      const min = (MIN_PT.mermaid[docName] || [])[i];
      return `<div class="mermaid"${min ? ` data-min-pt="${min}"` : ''}>${escapeHtml(src)}</div>\n`;
    }
    return `<pre><code>${escapeHtml(text)}</code></pre>\n`;
  };
  renderer.image = ({ href, text }) => {
    const p = path.resolve(mdDir, href);
    if (href.endsWith('.svg') && existsSync(p)) {
      const name = path.basename(href, '.svg');
      const min = MIN_PT.svg[name];
      return `<figure class="fig" data-fig="${name}"${min ? ` data-min-pt="${min}"` : ''}>${inlineSvg(p)}</figure>`;
    }
    return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}">`;
  };
  return marked.parse(md, { renderer, gfm: true, breaks: false });
}

// 図を横長の頁に置く文書の頁の指定（本文の頁は A4 縦、余白は report と同じ）。w・h は横長の頁の大きさ（mm）
const widePageCss = ({ w, h }) => `
@page { size: A4; margin: 14mm 15mm 16mm 15mm; }
@page wide { size: ${w}mm ${h}mm; margin: 12mm; }
.wide-fig { page: wide; display: flex; flex-direction: column; justify-content: center; align-items: center; height: ${h - 27}mm; margin: 0; }
.wide-fig > h2, .wide-fig > h3 { align-self: stretch; }
.wide-fig > * { margin: 0; }
`;

function pageHtml(doc) {
  const md = readFileSync(doc.md, 'utf8');
  const css = readFileSync(path.join(GEN, 'pdf-styles.css'), 'utf8');
  const mdDir = path.dirname(doc.md);
  let body;
  if (doc.kind === 'slides') {
    const slides = splitSlides(md);
    body = slides
      .map((s, i) => {
        const html = renderMarkdown(s, mdDir, doc.name);
        if (i === 0) {
          // 表紙: h1・副題・補足を取り出す
          const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
          const ps = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
          return `<div class="page"><section class="slide cover"><div class="panel"></div><div class="stripe"></div><div class="inner"><h1>${
            h1 ? h1[1] : ''
          }</h1><div class="sub">${ps[0] ?? ''}</div><div class="rule"></div><div class="meta">${ps[1] ?? ''}</div></div></section></div>`;
        }
        const hasFig = /<figure class="fig"|class="mermaid"/.test(html);
        return `<div class="page"><section class="slide${hasFig ? ' fit' : ''}">${html}</section></div>`;
      })
      .join('\n');
  } else {
    body = renderMarkdown(md, mdDir, doc.name);
  }
  const cls = doc.kind === 'slides' ? 'slides' : doc.kind;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>${doc.name}</title>
<style>
${css}
${doc.widePage ? widePageCss(doc.widePage) : ''}
</style>
</head><body class="${cls}">
${body}
</body></html>`;
}

// ---------- 3-5. 図の大きさ・Mermaid・PDF（ブラウザの中で動く関数。外の変数は使えない） ----------
// スライド: 図に、スライドの残りの高さをすべて回す。図の最小文字が data-min-pt に届かないときは、図の後ろの内容
// （表・箇条書き）を「（続き）」のスライドに移し、図に高さを回す。
function fitSlides() {
  const minUnits = (svg) => {
    const v = [...svg.querySelectorAll('text')]
      .map((t) => parseFloat(getComputedStyle(t).fontSize))
      .filter((n) => n > 0);
    return v.length ? Math.min(...v) : 16;
  };
  const out = [];
  for (const slide of [...document.querySelectorAll('.slide.fit')]) {
    const fig = slide.querySelector(':scope > figure.fig, :scope > .mermaid');
    const svg = fig && fig.querySelector('svg');
    if (!svg) {
      continue;
    }
    svg.style.maxHeight = 'none';
    const vb = svg.viewBox.baseVal;
    const unit = minUnits(svg);
    const minPt = parseFloat(fig.dataset.minPt || '0');
    const room = () => {
      const cs = getComputedStyle(slide);
      const avail = slide.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      let others = 0;
      for (const el of slide.children) {
        if (el !== fig) {
          const s = getComputedStyle(el);
          others += el.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom);
        }
      }
      const fs = getComputedStyle(fig);
      others +=
        parseFloat(fs.marginTop) +
        parseFloat(fs.marginBottom) +
        parseFloat(fs.paddingTop) +
        parseFloat(fs.paddingBottom) +
        parseFloat(fs.borderTopWidth) +
        parseFloat(fs.borderBottomWidth);
      const figW = fig.clientWidth - parseFloat(fs.paddingLeft) - parseFloat(fs.paddingRight);
      const max = Math.max(40, avail - others - 2);
      return Math.min(max, (figW * vb.height) / vb.width);
    };
    const ptOf = (h) => (h / vb.height) * 0.75 * unit;
    let h = room();
    let split = false;
    if (minPt && ptOf(h) < minPt) {
      const tail = [];
      for (let n = fig.nextElementSibling; n; n = n.nextElementSibling) {
        tail.push(n);
      }
      if (tail.length) {
        const page = document.createElement('div');
        page.className = 'page';
        const next = document.createElement('section');
        next.className = 'slide';
        const h2 = slide.querySelector('h2');
        if (h2) {
          const c = h2.cloneNode(true);
          c.textContent = `${h2.textContent.trim()}（続き）`;
          next.appendChild(c);
        }
        for (const el of tail) {
          next.appendChild(el);
        }
        page.appendChild(next);
        slide.parentElement.after(page);
        split = true;
        h = room();
      }
    }
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = `${(h * vb.width) / vb.height}px`;
    svg.style.height = `${h}px`;
    svg.style.maxHeight = 'none';
    out.push({
      fig: fig.dataset.fig || 'mermaid',
      usedPx: Math.round(h),
      minPt: +ptOf(h).toFixed(1),
      split,
    });
  }
  return out;
}

// 文書の Mermaid の図: 元の枠に収め、最小文字が data-min-pt に届かないときは枠を高くする
function fitDocMermaid(boxes) {
  const minUnits = (svg) => {
    const v = [...svg.querySelectorAll('text')]
      .map((t) => parseFloat(getComputedStyle(t).fontSize))
      .filter((n) => n > 0);
    return v.length ? Math.min(...v) : 16;
  };
  const out = [];
  [...document.querySelectorAll('.mermaid')].forEach((div, i) => {
    const svg = div.querySelector('svg');
    if (!svg) {
      return;
    }
    const minPt = parseFloat(div.dataset.minPt || '0');
    const frame = document.createElement('div');
    frame.className = 'figframe';
    div.replaceWith(frame);
    frame.appendChild(div);
    const box = boxes[i];
    if (!box) {
      return;
    }
    if (box.plain) {
      frame.classList.add('plain');
    }
    if (box.wide) {
      // 大きさは fitWideFigures が横長の頁に合わせて決める
      frame.classList.add('to-wide');
      out.push({ wide: true, tooWide: false });
      return;
    }
    const vb = svg.viewBox.baseVal;
    const cs = getComputedStyle(frame);
    const padX = (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2) * 0.75; // px -> pt
    const padY = (parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2) * 0.75;
    const innerW = box.w - padX;
    const innerH = box.h > 0 ? box.h - padY : Infinity;
    let scale = Math.min(innerW / vb.width, innerH / vb.height);
    if (box.maxScale) {
      scale = Math.min(scale, box.maxScale);
    }
    const need = minPt ? minPt / minUnits(svg) : 0;
    scale = Math.max(scale, need);
    svg.removeAttribute('style');
    svg.style.width = `${vb.width * scale}pt`;
    svg.style.height = `${vb.height * scale}pt`;
    svg.style.maxWidth = 'none';
    const needH = vb.height * scale + padY;
    frame.style.height = box.h > 0 && needH <= box.h ? `${box.h}pt` : `${needH}pt`;
    out.push({
      vb: [Math.round(vb.width), Math.round(vb.height)],
      scale: +scale.toFixed(3),
      widthPt: Math.round(vb.width * scale),
      frameHeightPt: Math.round(box.h > 0 && needH <= box.h ? box.h : needH),
      tooWide: vb.width * scale > innerW + 0.5,
    });
  });
  return out;
}

// 横長の頁（@page wide）に、図を 1 つずつ置く。頁に収まる大きさまで拡大する（1 単位 0.75pt まで）
function fitWideFigures({ w, h, all }) {
  const mm = 96 / 25.4;
  const availW = (w - 24) * mm - 24;
  const availH = (h - 31) * mm;
  const out = [];
  const figs = [...document.querySelectorAll(all ? 'figure.fig, .figframe' : '.to-wide')];
  for (const fig of figs) {
    const svg = fig.querySelector('svg');
    if (!svg) {
      continue;
    }
    const holder = fig.parentElement && fig.parentElement.tagName === 'P' ? fig.parentElement : fig;
    const wrap = document.createElement('div');
    wrap.className = 'wide-fig';
    // 図の直前の見出しは、図と同じ頁に移す（見出しだけが前の頁の末尾に残らないようにする）
    const heads = [];
    for (
      let p = holder.previousElementSibling;
      p && /^H[1-6]$/.test(p.tagName);
      p = p.previousElementSibling
    ) {
      heads.unshift(p);
    }
    holder.replaceWith(wrap);
    for (const hd of heads) {
      wrap.appendChild(hd);
    }
    wrap.appendChild(fig);
    const headH = heads.reduce((s, hd) => s + hd.getBoundingClientRect().height + 24, 0);
    fig.style.height = 'auto';
    const vb = svg.viewBox.baseVal;
    const scale = Math.min(availW / vb.width, (availH - headH) / vb.height, 1);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = `${vb.width * scale}px`;
    svg.style.height = `${vb.height * scale}px`;
    svg.style.maxWidth = 'none';
    out.push({
      vb: [Math.round(vb.width), Math.round(vb.height)],
      ptPerUnit: +(scale * 0.75).toFixed(3),
    });
  }
  return out;
}

// すべての図について、PDF 上の最小文字（pt）を測る
function measureFigures() {
  const out = [];
  for (const fig of document.querySelectorAll('[data-min-pt]')) {
    const svg = fig.querySelector('svg');
    if (!svg) {
      continue;
    }
    const v = [...svg.querySelectorAll('text')]
      .map((t) => parseFloat(getComputedStyle(t).fontSize))
      .filter((n) => n > 0);
    const unit = v.length ? Math.min(...v) : 16;
    const vb = svg.viewBox.baseVal;
    const w = svg.getBoundingClientRect().width;
    out.push({
      fig: fig.dataset.fig || 'mermaid',
      pt: +((w * 0.75 * unit) / vb.width).toFixed(1),
      min: parseFloat(fig.dataset.minPt),
    });
  }
  return out;
}

async function main() {
  buildFigures();
  const mermaidJs = fileURLToPath(import.meta.resolve('mermaid/dist/mermaid.min.js'));
  const tmp = mkdtempSync(path.join(tmpdir(), 'build-pdf-'));
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PDF_CHROME || undefined,
    args: ['--no-sandbox', '--allow-file-access-from-files'],
  });
  try {
    for (const doc of DOCS_TO_BUILD) {
      const htmlFile = path.join(tmp, `${doc.name}.html`);
      writeFileSync(htmlFile, pageHtml(doc));
      const page = await browser.newPage();
      await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
      const count = await page.$$eval('.mermaid', (els) => els.length);
      if (count > 0) {
        await page.addScriptTag({ path: mermaidJs });
        await page.evaluate(async () => {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: 'default',
            securityLevel: 'loose',
            layout: 'dagre',
            htmlLabels: true,
            flowchart: { htmlLabels: true },
          });
          await window.mermaid.run({ querySelector: '.mermaid' });
        });
      }
      await page.evaluate(() => document.fonts.ready);
      if (doc.kind === 'slides') {
        const fits = await page.evaluate(fitSlides);
        console.log('図のスライドの調整:', JSON.stringify(fits));
      }
      if (doc.kind !== 'slides') {
        // Mermaid の図を、元の PDF の図の枠と同じ大きさにする。最小文字が MIN_PT に届かないときは、枠を高くして図を大きくする
        const boxes = await page.evaluate(fitDocMermaid, FIG_BOXES[doc.name] || []);
        console.log('Mermaid の図の枠:', doc.name, JSON.stringify(boxes));
        if (boxes.some((b) => b.tooWide)) {
          throw new Error(
            'Mermaid の図が枠の幅に収まりません。最小文字を満たすには図のレイアウトを変える必要があります',
          );
        }
      }
      if (doc.widePage) {
        const wide = await page.evaluate(fitWideFigures, doc.widePage);
        console.log('横長の頁に置いた図:', doc.name, JSON.stringify(wide));
      }
      const sizes = await page.evaluate(measureFigures);
      console.log('図の最小文字（pt）:', doc.name, JSON.stringify(sizes));
      const bad = sizes.filter((s) => s.pt < s.min - 0.05);
      if (bad.length) {
        throw new Error(`最小文字が基準（MIN_PT）に届かない図があります: ${JSON.stringify(bad)}`);
      }
      const landscape = doc.kind === 'slides';
      const out = path.join(OUT, `${doc.name}.pdf`);
      const portraitMargin = {
        top: doc.kind === 'doc' ? '14mm' : '15mm',
        bottom: doc.kind === 'doc' ? '16mm' : '17mm',
        left: doc.kind === 'doc' ? '15mm' : '14mm',
        right: doc.kind === 'doc' ? '15mm' : '14mm',
      };
      let margin = landscape ? { top: 0, bottom: 0, left: 0, right: 0 } : portraitMargin;
      if (doc.widePage) {
        // 頁の大きさと余白は CSS の @page で決める（A4 縦と横長の頁を混ぜる）
        margin = undefined;
      }
      await page.pdf({
        path: out,
        format: 'A4',
        landscape,
        printBackground: true,
        preferCSSPageSize: Boolean(doc.widePage),
        margin,
      });
      await page.close();
      console.log(`作成: ${path.relative(process.cwd(), out)}（Mermaid の図 ${count} 個）`);
    }
  } finally {
    await browser.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
