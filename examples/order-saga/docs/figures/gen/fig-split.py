# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 検証の分担（overview.md 7 の flowchart LR の描き直し）v3: GWT -> .feature -> BDD、PBT、ミューテーションテストを含む全体像
from lib import *
d=Svg(1560,860)
S=18; LH=26
SPEC_FILL='#eaf4f9'; IMPL_FILL='#eceff1'
AX,AW=30,330; BX,BW=440,660; CX,CW=1180,350
def box(x,y,w,h,lines,fill,vlines=(),boldfirst=False,stroke=NAVY,sw=1.5):
    d.rect(x,y,w,h,fill=fill,stroke=stroke,sw=sw,name=lines[0]+str(y))
    n=len(lines); top=y+(h-(n-1)*LH)/2+6
    for k,l in enumerate(lines):
        d.text(x+16,top+k*LH,l,S,'start',bold=(k==0 and boldfirst),fill=BLUE if k in vlines else NAVY)
# 帯
d.rect(10,10,1540,350,fill='#f6fafc',stroke=BLUE,sw=1.5,name='band-spec',rx=6)
d.text(30,42,'仕様（srs.md・Quint）',S,'start',bold=True,fill=BLUE)
d.rect(10,380,1540,420,fill='#f5f5f3',stroke=GRAY,sw=1.5,name='band-impl',rx=6)
d.text(30,412,'実装（TS・Go・Rust 共通）',S,'start',bold=True,fill=GRAY)
R={1:(60,126),2:(210,126),3:(432,172),4:(660,118)}
# 検証される対象
box(AX,R[1][0],AW,R[1][1],['要求仕様','(srs.md)','GWT 12 件を含む'],SPEC_FILL,boldfirst=True)
box(AX,R[2][0],AW,R[2][1],['Quint 仕様','(order_saga.qnt)'],SPEC_FILL,boldfirst=True)
box(AX,R[3][0],AW,R[3][1],['副作用の外殻','並行処理・再試行・','外部 I/O（3 言語）'],IMPL_FILL,boldfirst=True)
box(AX,R[4][0],AW,R[4][1],['純粋関数のコア','（3 集約・全 6 DP）','状態 + コマンド → 次状態'],IMPL_FILL,boldfirst=True)
# 検証（何が何を検証するか）
box(BX,R[1][0],BW,R[1][1],[
    '既存検証: extended-srs（JSON Schema / validate）が',
    '要求仕様 srs.md の構造・整合性を検証する',
    '＋ GWT（acceptance_criteria 12 件）から',
    '.feature を自動生成し BDD・Quint へ渡す'
],'#fff',vlines=(1,3),stroke=BLUE,sw=2)
box(BX,R[2][0],BW,R[2][1],[
    'モデル検査（quint tlc / Apalache / tlc2）・',
    'quint test（GWT 12 シナリオ到達性）・',
    'Lean 仕様証明（Veil）が',
    'Quint 仕様を検証する'
],'#fff',vlines=(3,),stroke=BLUE,sw=2)
box(BX,R[3][0],BW,R[3][1],[
    'MBT: quint-connect / 自作 ITF（350 本）',
    'BDD: Cucumber.js / Godog / cucumber-rs（12 本）',
    'PBT: fast-check / rapid / proptest',
    'ミューテーション: StrykerJS / gremlins / cargo-mutants',
    '外殻の振る舞い・境界・テスト品質を検証する'
],'#fff',vlines=(4,),stroke=BLUE,sw=2)
box(BX,R[4][0],BW,R[4][1],[
    'Lean 証明: leanfran（TS・Go・Rust）＋',
    'Charon + Aeneas（Rust）が',
    'コアの実装が仕様を満たすことを証明する'
],'#fff',vlines=(2,),stroke=BLUE,sw=2)
# 確かめられること
box(CX,R[1][0],CW,R[1][1],['要求の構造・整合性','（既存基盤）','GWT → .feature 自動生成'],'#fff',boldfirst=True)
box(CX,R[2][0],CW,R[2][1],['集約をまたぐ安全性・結果整合','(SAF-* / EVC-*)','GWT 12 シナリオ到達性'],'#fff',boldfirst=True)
box(CX,R[3][0],CW,R[3][1],['サーガの振る舞い (CONF-SHELL)','受け入れ基準 (CONF-BDD 12/12)','DP 境界・金額計算 (PBT)','テストの穴の可視化 (Mutation)'],'#fff',boldfirst=True)
box(CX,R[4][0],CW,R[4][1],['集約の不変条件','(INV-*)','6 DP の型安全'],'#fff',boldfirst=True)
for r in range(1,5):
    y,h=R[r]; m=y+h/2
    d.path([(BX,m),(AX+AW,m)],color=BLUE,sw=3)
    d.path([(BX+BW,m),(CX,m)],color=BLUE,sw=3)
# 外殻 → コア（依存）
sx=AX+60
d.path([(sx,R[3][0]+R[3][1]),(sx,R[4][0])])
d.text(sx+16,R[3][0]+R[3][1]+(R[4][0]-R[3][0]-R[3][1])/2+6,'実行時に状態遷移の計算を呼ぶ',S,'start')
# 凡例
d.text(30,837,'凡例',S,'start',bold=True)
d.path([(90,831),(140,831)],color=BLUE,sw=3)
d.text(150,837,'＝中央の検証が、左の対象を検証し、右のことを確かめる',S)
d.path([(800,831),(850,831)])
d.text(860,837,'＝外殻が実行時にコアを呼ぶ（依存）',S)
finish(d,'fig-split',OUT,'検証の分担')
