# Copyright (c) 2026 CoLLMate, Inc.
# SPDX-License-Identifier: Apache-2.0
# 共通ライブラリ: SVG 生成と「文字が線・文字・枠にぶつからないか」の自動点検
#
# 使い方: このフォルダで `python3 fig-chain.py` のように実行すると、1 つ上の docs/figures/ に SVG を書く。
# 実行前に、文字と線・枠の重なり点検（check）を通す。重なりがあるとエラーを表示する。
# 必要なもの: Python 3、Pillow、Noto Sans CJK JP（文字幅の計測）。
# PNG も確認したいときは環境変数 FIG_PNG=1 を付ける（google-chrome が必要）。PNG は docs/figures/ に出し、コミットしない。
import re, subprocess, os, sys
from PIL import ImageFont

OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
NAVY='#15364a'; BLUE='#0077ad'; TINT='#eaf4f9'; GRAY='#5b7585'; LINE='#15364a'
FONT_CANDIDATES = {
    False: [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        '/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc',
        '/System/Library/Fonts/Hiragino Sans GB.ttc',
    ],
    True: [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
        '/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc',
        '/System/Library/Fonts/Hiragino Sans GB.ttc',
    ],
}
_fonts={}
def _font(size, bold=False):
    k=(size,bold)
    if k not in _fonts:
        f=next((p for p in FONT_CANDIDATES[bold] if os.path.exists(p)), FONT_CANDIDATES[bold][0])
        _fonts[k]=ImageFont.truetype(f,size,index=0)
    return _fonts[k]
def tw(s,size,bold=False):
    return _font(size,bold).getlength(s)

class Svg:
    def __init__(s,W,H):
        s.W,s.H=W,H; s.o=[]; s.texts=[]; s.segs=[]; s.boxes=[]
        s.min_font=999
    def add(s,x): s.o.append(x)
    def rect(s,x,y,w,h,fill='#fff',stroke=NAVY,sw=1.5,rx=4,dash=None,name=None,double=False):
        d=f' stroke-dasharray="{dash}"' if dash else ''
        s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
        if double:
            s.add(f'<rect x="{x+6}" y="{y+6}" width="{w-12}" height="{h-12}" rx="{max(rx-2,1)}" fill="none" stroke="{stroke}" stroke-width="{sw}"/>')
        s.boxes.append((x,y,w,h,name))
    def text(s,x,y,t,size=18,anchor='start',bold=False,fill=NAVY,inbox=None,check=True,mono=False):
        w=tw(t,size,bold)
        x0={'start':x,'middle':x-w/2,'end':x-w}[anchor]
        s.min_font=min(s.min_font,size)
        fw=' font-weight="700"' if bold else ''
        t2=t.replace('&','&amp;').replace('<','&lt;')
        s.add(f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" fill="{fill}"{fw}>{t2}</text>')
        if check:
            s.texts.append((x0,y-size*0.88,x0+w,y+size*0.22,t))
    def lines(s,x,y,ls,size=18,lh=None,anchor='middle',**k):
        lh=lh or size*1.4
        for i,l in enumerate(ls):
            if l: s.text(x,y+i*lh,l,size,anchor,**k)
    def path(s,pts,arrow=True,color=LINE,sw=2,dash=None,start_dot=False):
        d='M'+' L'.join(f'{x},{y}' for x,y in pts)
        da=f' stroke-dasharray="{dash}"' if dash else ''
        me=' marker-end="url(#a)"' if (arrow and color==LINE) else (' marker-end="url(#ab)"' if arrow else '')
        s.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{sw}"{da} stroke-linejoin="round"{me}/>')
        for a,b in zip(pts,pts[1:]): s.segs.append((a,b))
    def raw(s,x,segs=None):
        s.add(x)
        for a,b in (segs or []): s.segs.append((a,b))
    def svg(s,title=''):
        defs=('<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">'
              f'<path d="M0,0L10,5L0,10z" fill="{LINE}"/></marker>'
              '<marker id="ab" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">'
              f'<path d="M0,0L10,5L0,10z" fill="{BLUE}"/></marker></defs>')
        return ('<!-- Copyright (c) 2026 CoLLMate, Inc. -->\n<!-- SPDX-License-Identifier: Apache-2.0 -->\n'
                f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s.W} {s.H}" width="{s.W}" height="{s.H}" '
                f'font-family="Hiragino Sans, Hiragino Kaku Gothic ProN, Noto Sans JP, Noto Sans CJK JP, sans-serif">'
                f'<title>{title}</title>{defs}<rect width="{s.W}" height="{s.H}" fill="#fff"/>'+'\n'.join(s.o)+'</svg>')
    # ---- 点検 ----
    def check(s,pad=3):
        errs=[]
        T=s.texts
        for i,a in enumerate(T):
            for b in T[i+1:]:
                if a[0]<b[2] and b[0]<a[2] and a[1]<b[3] and b[1]<a[3]:
                    errs.append(f'文字と文字が重なる: 「{a[4]}」と「{b[4]}」')
            if a[0]<0 or a[2]>s.W or a[1]<0 or a[3]>s.H: errs.append(f'キャンバス外: 「{a[4]}」')
            for (x,y,w,h,n) in s.boxes:
                # 文字は枠の中に完全に入るか、完全に外にあること
                inter = a[0]<x+w and x<a[2] and a[1]<y+h and y<a[3]
                inside = a[0]>=x and a[2]<=x+w and a[1]>=y and a[3]<=y+h
                if inter and not inside:
                    errs.append(f'文字が枠をまたぐ: 「{a[4]}」 枠={n or (x,y)}')
            for (p,q) in s.segs:
                if seg_hits_rect(p,q,(a[0]-pad,a[1]-pad,a[2]+pad,a[3]+pad)):
                    errs.append(f'文字が線と重なる: 「{a[4]}」 線={p}->{q}')
        return errs

def seg_hits_rect(p,q,r):
    x0,y0,x1,y1=r
    (ax,ay),(bx,by)=p,q
    if min(ax,bx)>x1 or max(ax,bx)<x0 or min(ay,by)>y1 or max(ay,by)<y0: return False
    if ax==bx or ay==by: return True  # 水平・垂直線は上の範囲判定で十分
    # 斜め線: 矩形の4辺との交差
    def inter(p1,p2,p3,p4):
        def ccw(a,b,c): return (c[1]-a[1])*(b[0]-a[0])>(b[1]-a[1])*(c[0]-a[0])
        return ccw(p1,p3,p4)!=ccw(p2,p3,p4) and ccw(p1,p2,p3)!=ccw(p1,p2,p4)
    c=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    return any(inter(p,q,c[i],c[(i+1)%4]) for i in range(4))

def render(svgfile,pngfile,scale=2):
    svgfile=os.path.abspath(svgfile); pngfile=os.path.abspath(pngfile)
    from PIL import Image
    t=open(svgfile).read()
    W=int(re.search(r'width="(\d+)"',t).group(1)); H=int(re.search(r'height="(\d+)"',t).group(1))
    html=svgfile+'.html'
    open(html,'w').write(f'<html><body style="margin:0">{t}</body></html>')
    subprocess.run(['google-chrome','--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
        f'--force-device-scale-factor={scale}',f'--window-size={W},{H}',f'--screenshot={pngfile}',f'file://{html}'],
        check=True,capture_output=True)
    os.remove(html)

def finish(d,name,outdir,title):
    os.makedirs(outdir,exist_ok=True)
    f=f'{outdir}/{name}.svg'
    open(f,'w').write(d.svg(title))
    errs=d.check()
    print(name,'最小文字',d.min_font,'px / 点検エラー',len(errs))
    for e in errs: print('  ',e)
    if os.environ.get('FIG_PNG'): render(f,f'{outdir}/{name}.png')
    return errs
