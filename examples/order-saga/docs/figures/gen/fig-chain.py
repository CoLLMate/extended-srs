# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 検証チェーンの全体像（overview.md 8 の flowchart TD の描き直し）v3: GWT -> .feature -> BDD/Quint、PBT、ミューテーションテストを含む全体像
from lib import *
d=Svg(1680,1170)
S=18; LH=25
SPEC_FILL='#eaf4f9'; IMPL_FILL='#eceff1'
BX=200; BW=560; BH=92; GAP=68
def box(x,y,w,lines,fill,h=BH,vlines=()):
    d.rect(x,y,w,h,fill=fill,name=lines[0])
    n=len(lines); top=y+(h-(n-1)*LH)/2+6
    for k,l in enumerate(lines):
        d.text(x+16,top+k*LH,l,S,'start',bold=(k==0),fill=BLUE if k in vlines else NAVY)
# 帯
d.rect(20,20,1040,830,fill='#f6fafc',stroke=BLUE,sw=1.5,name='band-spec',rx=6)
d.text(40,52,'仕様（srs.md・.feature・Quint・Lean 仕様）',S,'start',bold=True,fill=BLUE)
d.rect(20,870,1640,260,fill='#f5f5f3',stroke=GRAY,sw=1.5,name='band-impl',rx=6)
d.text(40,902,'実装（TS・Go・Rust の集約コア、副作用の外殻）',S,'start',bold=True,fill=GRAY)
ys=[70+i*(BH+GAP) for i in range(5)]   # S,Q,V,E,A
box(BX,ys[0],BW,['① srs.md の ID・GWT（12 件）','INV・SAF・EVC・ASM・acceptance_criteria','【済】extended-srs validate が srs.md を検証する'],SPEC_FILL,vlines=(2,))
box(BX,ys[1],BW,['② Quint モデル order_saga.qnt','モデル検査＋quint test（GWT 12/12 到達性）','【済】'],SPEC_FILL,vlines=(1,))
box(BX,ys[2],BW,['③ Veil への埋め込み','Lean が Quint モデルの SAF-001〜004 を証明する','【済 PR #3】'],SPEC_FILL,vlines=(1,))
box(BX,ys[3],BW,['④ 実行可能な Lean 遷移関数','execStep・OrderSagaExec','【済 PR #3】'],SPEC_FILL)
box(BX,ys[4],BW,['⑤ 集約の Lean 仕様 OrderSaga.*','srs.md から直接記述','【済 PR #4】'],SPEC_FILL)
yH=940
box(BX,yH,BW,['⑥ TS・Go・Rust の集約コア','3 集約・全 6 DP × 3 言語','【済】'],IMPL_FILL,h=130)
# 右側: verification.yaml と .feature 自動生成
YX=1120; YW=520
d.rect(YX,56,YW,122,fill='#fff',name='yaml')
for k,l in enumerate(['verification.yaml と 9 つのアダプター','quint / tlc / lean / leanfran / aeneas /','mbt / bdd / pbt / mutation','【済（31 性質・46 証拠・否定対照 13/13）】']):
    d.text(YX+16,56+(122-3*LH)/2+6+k*LH,l,S,'start',bold=(k==0))
FX=1120; FY=260; FW=520; FH=96
box(FX,FY,FW,['.feature 自動生成（GWT 12 件）','UC-001（5 件）・UC-002（7 件）から同期','【済】--check で鮮度を検証'],SPEC_FILL,h=FH,vlines=(2,))
MX=1040; MW=600
box(MX,yH,MW,['副作用の外殻（MBT・BDD・PBT・ミューテーション）','MBT: 3 言語で 350 本一致 ／ BDD: 3 言語で 12/12 合格','PBT: fast-check / rapid / proptest','ミューテーション: Before → After 改善 【済】'],IMPL_FILL,h=130,vlines=(1,2,3))
cx=BX+BW/2
def link(i,lines,blue=False):
    y1=ys[i]+BH; y2=ys[i+1]
    d.path([(cx,y1),(cx,y2)],color=BLUE if blue else LINE,sw=3 if blue else 2)
    d.lines(cx+16,y1+28,lines,S,anchor='start',lh=24)
link(0,['性質名の対応表','(quint tlc / Apalache / tlc2)'])
link(1,['変更せずに埋め込み','(Veil / quint_module)'])
link(2,['Lean が ③ と ④ の両方向の詳細化を証明する','(Lean 4.35)'],True)
link(3,['Lean が抽象化を通じて ④ と ⑤ の模倣関係を証明する','(Lean 4.35 / chain)'],True)
# ⑤ → ⑥（仕様→実装）
d.path([(cx,ys[4]+BH),(cx,yH)],color=BLUE,sw=3)
d.lines(cx+16,892,['leanfran / Charon+Aeneas が ⑥ の実装が','⑤ の仕様を満たす（refines・ensures）ことを証明する'],S,anchor='start',lh=24)
# ① → ⑤
sMid=ys[0]+BH/2; aMid=ys[4]+BH/2
d.path([(BX,sMid),(60,sMid),(60,aMid),(BX,aMid)])
d.lines(74,sMid+300,['INV を直接','Lean に記述'],S,anchor='start',lh=24)
# ① → verification.yaml
d.path([(BX+BW,sMid),(YX,sMid)])
d.text((BX+BW+YX)/2,sMid-12,'性質 ID で集約',S,'middle')
# ① → .feature 自動生成
d.path([(BX+BW,ys[0]+BH-16),(1080,ys[0]+BH-16),(1080,FY+30),(FX,FY+30)])
d.text(1090,220,'GWT 12 件を同期',S,'start')
# .feature → ② Quint（到達性）
d.path([(FX,FY+FH-20),(1010,FY+FH-20),(1010,ys[1]+34),(BX+BW,ys[1]+34)],color=BLUE,sw=3)
d.text(780,ys[1]+22,'quint test (12/12)',S,'start',fill=BLUE)
# ② → 外殻 MBT（仕様 → 実装）
qMid=ys[1]+BH-22
d.path([(BX+BW,qMid),(1110,qMid),(1110,yH)],color=BLUE,sw=3)
d.lines(1124,560,['MBT: Quint トレース','ITF 350 本を外殻で再生','(quint-connect /','自作 ITF ドライバー)'],S,anchor='start',lh=24)
# .feature → 外殻 BDD + PBT + Mutation
d.path([(1385,FY+FH),(1385,yH)],color=BLUE,sw=3)
d.lines(1400,450,['BDD: 3 言語 12/12','PBT: DP 境界・金額計算','ミューテーション:','TS 78.9→89.4%','Go 56.0→88.0%','Rust 93.0→97.7%'],S,anchor='start',lh=24)
# 外殻 → ⑥
hMid=yH+65
d.path([(MX,hMid),(BX+BW,hMid)])
d.text(900,hMid-14,'実行時に集約コアを呼ぶ',S,'middle')
# 凡例
d.text(40,1152,'凡例',S,'start',bold=True)
d.path([(100,1146),(150,1146)],color=BLUE,sw=3)
d.text(160,1152,'＝検証（矢印のラベルと青い文が、何が何を検証するかを表す）',S)
d.path([(740,1146),(790,1146)])
d.text(800,1152,'＝対応づけ・記述・同期・呼び出し・集約',S)
d.text(1340,1152,'【済】＝完了',S)
finish(d,'fig-chain',OUT,'検証チェーンの全体像')
