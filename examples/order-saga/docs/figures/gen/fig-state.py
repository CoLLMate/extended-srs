# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 注文の状態遷移図（overview.md 3 / srs.md UC-001）。
# docs/statechart/clean/chart.mmd（statechart-qnt が TLC の到達状態から作った図）と同じ 13 状態・22 本の矢印を、
# 書式を揃えて描き直したもの。状態・矢印を足したり減らしたりしない。
# 矢印のラベルは order-saga-view.mjs の step() のラベルに主語を足したもの。
# 同じラベルの矢印が 2 本に分かれるところだけ、order_saga_statechart.qnt の条件（cancelRequested）を括弧で書く。
from lib import *
W,H=2000,1130
d=Svg(W,H)
S=18; LH=24
HW,HH=135,36
FILL={'進行中':TINT,'結果不明':'#fff4cc','補償中':'#fde8d4','確定':'#ddf2ec','終了':'#ece8f4'}
L,M,R,F=270,730,1170,1640
ST={}; NAMES={}
def state(key,cx,cy,name,code,group):
    ST[key]=(cx,cy); NAMES[key]=name
    d.rect(cx-HW,cy-HH,2*HW,2*HH,fill=FILL[group],stroke=NAVY,sw=1.5,name=name)
    if code:
        d.text(cx,cy-6,name,S,'middle',bold=True)
        d.text(cx,cy+20,code,S,'middle',fill=GRAY)
    else:
        d.text(cx,cy+7,name,S,'middle',bold=True)
# 状態（chart.mmd の s0〜s12。括弧内は orderStatus）
state('s0',L,90,'注文前',None,'終了')
state('s1',L,240,'在庫引当中','RESERVING','進行中')
state('s2',R,240,'在庫引当中 / 取消受付済み','RESERVING','進行中')
state('s3',L,450,'与信処理中','AUTHORIZING','進行中')
state('s5',R,450,'与信処理中 / 取消受付済み','AUTHORIZING','進行中')
state('s6',M,660,'与信結果不明 / 照会待ち','AUTHORIZING','結果不明')
state('s4',F,660,'補償中 / 在庫戻し待ち','COMPENSATING','補償中')
state('s8',L,870,'与信承認済み / 確定待ち','AUTHORIZED','進行中')
state('s10',R,870,'補償中 / 与信取消待ち','COMPENSATING','補償中')
state('s9',L,1070,'注文確定 / 売上確定待ち','CONFIRMED','確定')
state('s7',1500,1070,'キャンセル完了','CANCELLED','終了')
state('s11',1840,1070,'注文失敗','FAILED','終了')
state('s12',780,1070,'注文確定 / 売上確定済み','CONFIRMED','確定')
def top(k,dx=0): x,y=ST[k]; return (x+dx,y-HH)
def bot(k,dx=0): x,y=ST[k]; return (x+dx,y+HH)
def lft(k,dy=0): x,y=ST[k]; return (x-HW,y+dy)
def rgt(k,dy=0): x,y=ST[k]; return (x+HW,y+dy)
def lab(x,y,ls,anchor='start',**k):
    d.lines(x,y,ls,S,anchor=anchor,lh=LH,**k)
# 初期状態
d.raw(f'<circle cx="{L}" cy="24" r="9" fill="{NAVY}"/>')
d.path([(L,33),top('s0')])
# s0 -> s1
d.path([bot('s0'),top('s1')]); lab(L+16,172,['顧客が注文を送信する'])
# s1 -> s2
d.path([rgt('s1'),lft('s2')]); lab((L+HW+R-HW)/2,226,['顧客がキャンセルを要求する'],'middle')
# s1 -> s3
d.path([bot('s1'),top('s3')]); lab(L-16,316,['注文が在庫確保を記録する'],'end')
# s2 -> s4
p=rgt('s2'); d.path([p,(1710,p[1]),(1710,ST['s4'][1]-HH)]); lab((p[0]+1710)/2,226,['注文が在庫確保を記録する'],'middle')
# s3 -> s4（上を回る）
a=top('s3',70); d.path([a,(a[0],352),(1580,352),(1580,ST['s4'][1]-HH)]); lab(1000,340,['注文が与信拒否を記録する'],'middle')
# s3 -> s5
d.path([rgt('s3',-14),lft('s5',-14)]); lab((L+HW+R-HW)/2,422,['顧客がキャンセルを要求する'],'middle')
# s3 -> s6
a=rgt('s3',16); d.path([a,(M-70,a[1]),(M-70,ST['s6'][1]-HH)])
lab(M-84,500,['決済の与信が','タイムアウトする、','または注文が','結果不明を記録する'],'end')
# s5 -> s6
a=lft('s5',16); d.path([a,(M+70,a[1]),(M+70,ST['s6'][1]-HH)])
lab(M+84,500,['決済の与信が','タイムアウトする、','または注文が','結果不明を記録する'],'start')
# s6 -> s3（キャンセル要求なし）
a=lft('s6',0); d.path([a,(L+50,a[1]),(L+50,ST['s3'][1]+HH)])
lab(L+64,690,['決済が決済基盤へ照会する','（キャンセル要求なし）'])
# s6 -> s5（キャンセル要求あり）
a=rgt('s6',16); d.path([a,(R-50,a[1]),(R-50,ST['s5'][1]+HH)])
lab(R-64,706,['決済が決済基盤へ照会する','（キャンセル要求あり）'],'end')
# s6 -> s4
a=rgt('s6',-16); d.path([a,lft('s4',-16)]); lab(M+HW+14,630,['注文が与信拒否を記録する'])
# s3 -> s8
d.path([bot('s3'),top('s8')]); lab(L-16,560,['注文が与信承認を','記録する'],'end')
# s5 -> s4
a=rgt('s5',16); d.path([a,(1540,a[1]),(1540,ST['s4'][1]-HH)]); lab((R+HW+1540)/2,428,['注文が与信拒否を','記録する'],'middle')
# s5 -> s10
d.path([bot('s5'),top('s10')]); lab(R+16,560,['注文が与信承認を','記録する'])
# s6 -> s8（キャンセル要求なし）
a=bot('s6',-60); d.path([a,(a[0],790),(L+60,790),(L+60,ST['s8'][1]-HH)])
lab(L+76,816,['注文が与信承認を記録する（キャンセル要求なし）'])
# s6 -> s10（キャンセル要求あり）
a=bot('s6',60); d.path([a,(a[0],760),(R-60,760),(R-60,ST['s10'][1]-HH)])
lab(M+76,790,['注文が与信承認を記録する','（キャンセル要求あり）'])
# s8 -> s9（ピボット）
d.path([bot('s8'),top('s9')],color=BLUE,sw=3); lab(L+16,976,['注文が確定する（ピボット）'],bold=True,fill=BLUE)
# s8 -> s10
d.path([rgt('s8',16),lft('s10',16)]); lab((L+HW+R-HW)/2,926,['顧客がキャンセルを要求する'],'middle')
# s10 -> s4
a=rgt('s10'); d.path([a,(1460,a[1]),(1460,ST['s4'][1]+20),lft('s4',20)]); lab((R+HW+1460)/2,834,['注文が与信取消を','記録する'],'middle')
# s4 -> s7（キャンセル要求あり）
a=bot('s4',-40); d.path([a,(a[0],990),(1500,990),top('s7')])
lab(1584,912,['注文が在庫戻しを','記録する','（キャンセル要求あり）'],'end')
# s4 -> s11（キャンセル要求なし）
a=bot('s4',100); d.path([a,(a[0],ST['s11'][1]-HH)])
lab(1756,760,['注文が在庫戻しを','記録する','（キャンセル要求なし）'])
# s9 -> s12
d.path([rgt('s9'),lft('s12')]); lab((L+HW+780-HW)/2,1056,['注文が売上確定を記録する'],'middle')
# 凡例
lx,ly=1130,44
d.text(lx,ly,'凡例',S,'start',bold=True)
x=lx+60
for g in ['進行中','結果不明','補償中','確定','終了']:
    d.rect(x,ly-16,34,20,fill=FILL[g],stroke=NAVY,sw=1.5,rx=3,name='凡例'+g)
    d.text(x+42,ly,g,S); x+=42+tw(g,S)+28
d.path([(lx+60,ly+28),(lx+110,ly+28)],color=BLUE,sw=3)
d.text(lx+120,ly+34,'＝元に戻せない確定（ピボット）　状態の下の英字＝注文の状態',S)
d.text(lx,ly+68,'（キャンセル要求あり／なし）＝同じ操作で行き先が分かれる条件',S)
d.text(lx,ly+102,'単一注文モデル（注文 1 件・在庫 1・数量 1）を TLC で検査し、',S)
d.text(lx,ly+128,'13 状態・22 本の矢印にまとめた図（docs/statechart/clean）。',S)
d.text(lx,ly+154,'同じ状態にとどまる 65 遷移と、複数注文の在庫不足は描かない。',S)

# ---- chart.mmd との突き合わせ（状態名と矢印の組が同じであること）----
DRAWN={('s0','s1'),('s1','s2'),('s1','s3'),('s2','s4'),('s3','s4'),('s3','s5'),('s3','s6'),('s5','s6'),
       ('s6','s3'),('s6','s5'),('s6','s4'),('s3','s8'),('s5','s4'),('s5','s10'),('s6','s8'),('s6','s10'),
       ('s8','s9'),('s8','s10'),('s10','s4'),('s4','s7'),('s4','s11'),('s9','s12')}
mmd=open(os.path.join(OUT,'..','statechart','clean','chart.mmd'),encoding='utf8').read()
want_states=dict(re.findall(r'^\s*(s\d+): (.+)$',mmd,re.M))
want_edges={(a,b) for a,b in re.findall(r'^\s*(s\d+) --> (s\d+):',mmd,re.M)}
init=re.findall(r'^\s*\[\*\] --> (s\d+)',mmd,re.M)
errs=[]
if want_states!=NAMES: errs.append(f'状態が chart.mmd と違う: {set(want_states.items())^set(NAMES.items())}')
if want_edges!=DRAWN: errs.append(f'矢印が chart.mmd と違う: 足りない {want_edges-DRAWN} / 余分 {DRAWN-want_edges}')
if init!=['s0']: errs.append(f'初期状態が chart.mmd と違う: {init}')
print('fig-state chart.mmd との突き合わせ:',f'状態 {len(NAMES)} / 矢印 {len(DRAWN)}','OK' if not errs else 'NG')
for e in errs: print('  ',e)
if errs: sys.exit(1)
if finish(d,'fig-state',OUT,'注文の状態遷移'): sys.exit(1)
