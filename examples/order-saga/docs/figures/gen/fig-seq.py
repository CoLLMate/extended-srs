# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 注文サーガのシーケンス（overview.md 2 / REPORT.md の sequenceDiagram の描き直し）
from lib import *
S=18
X={'C':330,'O':680,'I':1030,'P':1380,'G':1730}
names={'C':'顧客','O':'注文','I':'在庫（SKU ごと）','P':'決済','G':'決済代行サービス'}
W=1870
steps=[ # (frame, from, to, label lines, dashed, side)  side: 'span' label centred / 'left' label left-aligned next to the source
 (None,'C','O',['注文する（RESERVING）'],False,'mid'),
 (None,'O','I',['引き当てを依頼'],False,'mid'),
 (None,'I','O',['引き当て成功（在庫不足なら不成立）'],True,'mid'),
 (None,'O','P',['与信を依頼（AUTHORIZING）'],False,'src'),
 (None,'P','G',['与信を依頼'],False,'mid'),
 ('成功','G','P',['承認'],True,'mid'),
 ('成功','P','O',['与信成功（AUTHORIZED）'],True,'dst'),
 ('成功','NOTE','O',['確定（CONFIRMED、ピボット）'],False,''),
 ('成功','O','P',['売上を確定（成功するまで再試行）'],False,'src'),
 ('失敗','G','P',['拒否'],True,'mid'),
 ('失敗','P','O',['与信失敗（COMPENSATING）'],True,'dst'),
 ('失敗','O','I',['引き当てを戻す'],False,'mid'),
 ('失敗','I','O',['戻し済み（FAILED）'],True,'mid'),
 ('結果不明（タイムアウト）','P','G',['状態を問い合わせ、','成功か失敗を確定する'],False,'mid'),
]
# まず y を決める
y=112; ys=[]; frames={}; tabtop={}
prev=None
for st in steps:
    fr=st[0]
    if fr!=prev:
        if fr: y+=20; tabtop[fr]=y; y+=40
        elif prev: y+=10
    n=len(st[3])
    if st[1]=='NOTE': y+=24; ys.append(y); y+=26; prev=fr
    else:
        y+= 14+ (n-1)*24 +20; ys.append(y); y+=6; prev=fr
    frames.setdefault(fr,[ys[-1]-(n-1)*24-50 if st[1]!='NOTE' else ys[-1]-40,ys[-1]+22])
    frames[fr][1]=ys[-1]+22
H=y+56
d=Svg(W,H)
# 枠（先に描く）
fr_order=[f for f in ['成功','失敗','結果不明（タイムアウト）']]
tops={}
for f in fr_order:
    first=[i for i,s in enumerate(steps) if s[0]==f][0]
    tops[f]=None
fx0,fx1=70,W-40
bounds={}
for f in fr_order:
    idx=[i for i,s in enumerate(steps) if s[0]==f]
    a=tabtop[f]
    b=ys[idx[-1]]+18
    bounds[f]=(a,b)
for k,f in enumerate(fr_order):
    a,b=bounds[f]
    d.rect(fx0,a,fx1-fx0,b-a,fill='none',stroke=GRAY,sw=1.5,rx=4,name='枠'+f)
    d.rect(fx0,a,tw(f,S,True)+28,30,fill=TINT,stroke=GRAY,sw=1.5,rx=4,name='見出し'+f)
    d.text(fx0+14,a+22,f,S,'start',bold=True)
# ライフライン
noteY=[ys[i] for i,s in enumerate(steps) if s[1]=='NOTE']
for k,x in X.items():
    cuts=[(yy-28,yy+16) for yy in noteY] if k=='O' else []
    a=92
    for (c0,c1) in cuts+[(H-50,H-50)]:
        d.path([(x,a),(x,c0)],arrow=False,color='#9fb4c0',sw=1.5,dash='6 5'); a=c1
for k,x in X.items():
    t=names[k]; w=max(tw(t,S,True)+40,120)
    d.rect(x-w/2,26,w,56,fill=TINT,name='actor'+k)
    d.text(x,60,t,S,'middle',bold=True)
# メッセージ
for i,(fr,a,b,ls,dash,side) in enumerate(steps):
    yy=ys[i]
    # 番号
    num=sum(1 for s in steps[:i+1] if s[1]!='NOTE')
    if a=='NOTE':
        w=tw(ls[0],S,True)+28; x1=X['O']+w/2
        d.rect(x1-w,yy-26,w,40,fill='#fff',stroke=BLUE,sw=1.5,rx=4,name='note')
        d.text(x1-w/2,yy+2,ls[0],S,'middle',bold=True,fill=BLUE)
        continue
    xa,xb=X[a],X[b]
    d.path([(xa,yy),(xb,yy)],dash='7 5' if dash else None)
    n=len(ls); base=yy-10-(n-1)*24
    lo,hi=min(xa,xb),max(xa,xb)
    if side=='mid': 
        for k,l in enumerate(ls): d.text((lo+hi)/2,base+k*24,l,S,'middle')
    elif side=='src':   # 3 つ先まで線が続くので、起点のすぐ右に左揃えで置く
        for k,l in enumerate(ls): d.text(xa+16,base+k*24,l,S,'start')
    elif side=='dst':   # 終点のすぐ右に左揃え
        for k,l in enumerate(ls): d.text(xb+16,base+k*24,l,S,'start')
    # 番号バッジ
    d.raw(f'<circle cx="{fx0+26}" cy="{yy}" r="15" fill="{NAVY}"/>')
    d.raw(f'<text x="{fx0+26}" y="{yy+6}" font-size="18" text-anchor="middle" fill="#fff" font-weight="700">{num}</text>')
d.text(70,H-20,'実線＝送る側からの依頼　点線＝返ってくる結果　枠＝与信の結果による 3 通りの分岐（いずれか 1 つ）',S)
finish(d,'fig-seq',OUT,'注文サーガのシーケンス')
