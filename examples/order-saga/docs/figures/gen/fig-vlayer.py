# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 検証記録層の全体アーキテクチャ（verification-layer.md 1 / REPORT.md の flowchart LR の描き直し）v2: アダプターを「仕様を検証する／実装を検証する」に分け、何が何を検証するかを文で書く
from lib import *
d=Svg(1500,1000)
S=18; LH=25
SPEC_FILL='#eaf4f9'; IMPL_FILL='#eceff1'
def box(x,y,w,h,lines,fill=TINT,vlines=(),boldfirst=True):
    d.rect(x,y,w,h,fill=fill,name=lines[0]+str(y))
    n=len(lines); top=y+(h-(n-1)*LH)/2+6
    for k,l in enumerate(lines):
        d.text(x+16,top+k*LH,l,S,'start',bold=(k==0 and boldfirst),fill=BLUE if k in vlines else NAVY)
# アダプター枠
d.rect(30,20,1440,475,fill='#fff',stroke=NAVY,sw=1.5,name='adapters')
d.text(50,54,'9 つのツール別アダプター (keep / parse / version)',S,'start',bold=True)
d.rect(50,70,1400,150,fill='#f6fafc',stroke=BLUE,sw=1.5,name='band-spec',rx=6)
d.text(70,98,'仕様を検証するアダプター',S,'start',bold=True,fill=BLUE)
d.rect(50,236,1400,248,fill='#f5f5f3',stroke=GRAY,sw=1.5,name='band-impl',rx=6)
d.text(70,264,'実装を検証するアダプター',S,'start',bold=True,fill=GRAY)
xs=[70,540,1010]; W3=420
ad_spec=[('quint (TLC / Apalache / Test)','モデル検査と 12 シナリオ到達性を検証する'),
         ('tlc (TLC 単独・差し替え実証)','モデル検査が TLA+ 仕様を直接検証する'),
         ('lean (Veil / lake build)','Lean が仕様の証明・詳細化を検証する')]
ad_impl_row1=[('leanfran (TS / Go / Rust)','3 言語の中核実装の証明を検証する'),
              ('aeneas (Charon)','Rust 翻訳の透明性を検証する'),
              ('mbt (TS / Go / Rust)','外殻を 350 トレースで照合する')]
ad_impl_row2=[('bdd (GWT 12 本 / TS・Go・Rust)','受入条件を 3 言語で検証する'),
              ('pbt (fast-check / rapid / proptest)','境界・金額・安全性をランダム検証する'),
              ('mutation (TS / Go / Rust)','外殻テストの検出力を実測する')]
for x,(n,s) in zip(xs,ad_spec): box(x,114,W3,86,[n,s],SPEC_FILL,vlines=(1,))
for x,(n,s) in zip(xs,ad_impl_row1): box(x,280,W3,86,[n,s],IMPL_FILL,vlines=(1,))
for x,(n,s) in zip(xs,ad_impl_row2): box(x,382,W3,86,[n,s],IMPL_FILL,vlines=(1,))
cx=750
# update.ts ・ coverage.md
box(610,580,280,90,['update.ts','実行・ログ記録・集約'])
box(1050,580,280,90,['coverage.md','網羅表（自動生成）'])
d.path([(cx,495),(cx,580)])
d.lines(cx+16,530,['共通の Outcome 形式で','結果を渡す'],S,anchor='start',lh=24)
d.path([(890,625),(1050,625)])
d.text(970,610,'網羅表を生成',S,'middle')
# verification.yaml ・ srs.md ・ validate.ts
box(600,800,300,110,['verification.yaml','properties / lanes','plan / evidence'])
box(160,810,240,90,['srs.md','要求・性質 ID','(INV / SAF / EVC)'])
box(1100,800,320,110,['validate.ts','JSON Schema + 参照検査','verification.yaml を検証する'],vlines=(2,))
d.path([(cx,670),(cx,800)])
d.text(cx+16,742,'結果を書き込み',S,'start')
d.path([(400,855),(600,855)])
d.text(500,840,'性質 ID で参照',S,'middle')
d.path([(900,855),(1100,855)])
d.text(1000,840,'検証の対象にする',S,'middle')
# 凡例
d.text(30,952,'凡例',S,'start',bold=True)
d.text(90,952,'青い文＝何が何を検証するか。青い帯＝仕様を検証するアダプター、灰色の帯＝実装を検証するアダプター。',S)
d.text(90,980,'矢印は参照・書き込み・生成の向き。',S)
finish(d,'fig-vlayer',OUT,'検証記録層の全体アーキテクチャ')
