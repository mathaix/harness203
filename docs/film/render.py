"""Render the film on macOS with Pillow, NumPy and ffmpeg. Run alongside plate.png."""
from functools import lru_cache
from pathlib import Path
import math
import subprocess
import tempfile
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
W, H, FPS, DURATION = 1280, 720, 24, 40
INK, IVORY, TEAL, GOLD, SLATE = '#091820', '#f1ebda', '#6fbdba', '#efbf6a', '#a3b4bb'
EDGE, PANEL = '#405761', '#102630'
STARS = [('Vega', 'Lyra'), ('Deneb', 'Cygnus'), ('Altair', 'Aquila')]
SERIF = '/System/Library/Fonts/Supplemental/Georgia.ttf'
ITALIC = '/System/Library/Fonts/Supplemental/Georgia Italic.ttf'
MONO = '/System/Library/Fonts/Menlo.ttc'


@lru_cache(None)
def font(size, face):
    return ImageFont.truetype(face, size)


def label(d, xy, words, size=18, color=IVORY, face=MONO, anchor='lt'):
    d.text(xy, words, font=font(size, face), fill=color, anchor=anchor)


def ramp(t, a, b):
    x = max(0, min(1, (t-a)/(b-a)))
    return x*x*(3-2*x)


def spark(d, x, y, r, color):
    d.polygon([(x,y-r),(x+r*.21,y-r*.21),(x+r,y),(x+r*.21,y+r*.21),
               (x,y+r),(x-r*.21,y+r*.21),(x-r,y),(x-r*.21,y-r*.21)],fill=color)


def pill(d, x, y, word):
    width = int(font(17, MONO).getlength(word)) + 24
    d.rounded_rectangle((x,y,x+width,y+32),5,fill='#203e46',outline=TEAL)
    label(d,(x+12,y+8),word,17)
    return width


def browser(t):
    img = Image.new('RGBA',(920,404))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((1,1,918,402),12,fill=INK,outline=IVORY,width=2)
    d.line((2,43,918,43),fill=EDGE)
    for i,c in enumerate((GOLD,TEAL,SLATE)):
        d.ellipse((18+i*17,18,25+i*17,25),fill=c)
    label(d,(92,14),'fieldnotes.example / sky',17,SLATE)
    d.rectangle((549,45,916,398), fill=PANEL)
    label(d,(570,65),'harness203',26,IVORY,SERIF)
    label(d,(570,101),'BROWSER ASSISTANT',13,TEAL)
    d.line((570,130,891,130),fill=EDGE)
    label(d,(32,70),'NIGHT SKY   /   FIELD NOTES',16,TEAL)
    label(d,(31,107),'Observing ledger',39,IVORY,SERIF)
    style=ramp(t,31.1,31.9)*(1-ramp(t,34.1,34.8))
    for i,(star,group) in enumerate(STARS):
        y=187+i*68
        d.line((32,y-13,520,y-13),fill=EDGE)
        # Each plotted constellation has its own fixed topology.
        path=[[(0,7),(14,-6),(27,2),(35,15),(19,12),(14,-6)],
              [(0,-2),(17,4),(34,-10),(17,4),(23,17),(17,4),(9,14)],
              [(0,11),(17,-6),(35,5),(14,12),(0,11)]][i]
        pts=[(47+x,y+12+v) for x,v in path]
        d.line(pts,fill=TEAL,width=1)
        for x,v in pts: spark(d,x,v,3,GOLD)
        label(d,(104,y),star,int(26+8*style),GOLD if style>.5 else IVORY,SERIF)
        label(d,(362,y+5),group,19,SLATE)
    sel=ramp(t,6,7.2)
    if sel and t<30.2:
        right,base=26+500*sel,169+201*sel
        d.rectangle((26,169,right,base),outline=GOLD,width=2)
        for x,y in [(26,169),(right,base)]:
            d.rectangle((x-3,y-3,x+3,y+3),fill=GOLD)
    if t<28:
        if t>=7.2:
            label(d,(570,148),'Selection · 3 targets',17,GOLD)
        phrase='Pull these targets into a table.'
        count=int(len(phrase)*ramp(t,7.6,10.1))
        label(d,(570,184),phrase[:min(count,23)],21,IVORY,SERIF)
        label(d,(570,211),phrase[23:count],21,IVORY,SERIF)
        if 7.6<t<10.2 and int(t*3)%2==0:
            s=phrase[:count] if count<=23 else phrase[23:count]
            x=571+font(21,SERIF).getlength(s)
            d.line((x,183 if count<=23 else 210,x,204 if count<=23 else 231),fill=GOLD,width=2)
        if 10.5<t<21.7:
            label(d,(570,268),'query' if t<16.6 else 'extract',19,TEAL)
            label(d,(570,300),'›  .target' if t<16.6 else '›  rows = li.target',19,IVORY)
        if t>=21.7:
            label(d,(570,247),'t1    TARGET     GROUP',15,TEAL)
            for i,(star,group) in enumerate(STARS):
                if t>=22+i*.45:
                    label(d,(570,273+23*i),f'{i+1:02}    {star:<9}  {group}',16)
            if t>=24: pill(d,570,353,'Copy'); pill(d,646,353,'CSV ↓')
    else:
        label(d,(570,155),'Make the target names',22,IVORY,SERIF)
        label(d,(570,186),'larger and gold.',22,IVORY,SERIF)
        if t>=30.9: label(d,(570,253),'› insert_css',18,TEAL)
        if t>=31.9: pill(d,570,317,'Undo' if t<34.1 else 'Undone')
    return img


def tree(t):
    img=Image.new('RGBA',(345,404))
    d=ImageDraw.Draw(img)
    d.rounded_rectangle((1,1,343,402),9,fill='#10232b',outline=TEAL,width=2)
    label(d,(22,22),'DOCUMENT OBJECT MODEL',16,TEAL)
    label(d,(22,73),'ul.targets',26,IVORY,SERIF)
    d.line((37,114,37,323),fill=TEAL,width=2)
    for i,(name,group) in enumerate(STARS):
        y=150+i*82
        d.line((37,y,70,y),fill=TEAL,width=2)
        d.ellipse((65,y-5,75,y+5),fill=GOLD)
        label(d,(86,y-15),'li.target',17,TEAL)
        label(d,(86,y+10),name+' / '+group,20,IVORY,SERIF)
    return img


def project(cx,cy,w,h,angle,scale,x,y,z=0):
    a=math.radians(angle)
    u,v=(x-w/2)*scale,(y-h/2)*scale
    depth=-u*math.sin(a)+z*math.cos(a)
    p=1300/(1300+depth)
    return cx+(u*math.cos(a)+z*math.sin(a))*p,cy+(v+.11*depth)*p


def project_layer(bg,img,cx,cy,angle,scale,depth):
    w,h=img.size
    def pt(x,y,z=0): return project(cx,cy,w,h,angle,scale,x,y,z)
    uv=[(0,0),(w,0),(w,h),(0,h)]
    quad=[pt(x,y) for x,y in uv]
    back=[pt(x,y,depth) for x,y in uv]
    d=ImageDraw.Draw(bg)
    for k in (0,1,2,3):
        j=(k+1)%4
        d.polygon((quad[k],quad[j],back[j],back[k]),fill='#29404a',outline=SLATE)
    left=max(0,int(min(x for x,y in quad))-1)
    top=max(0,int(min(y for x,y in quad))-1)
    width=min(W-left,int(max(x for x,y in quad))-left+2)
    height=min(H-top,int(max(y for x,y in quad))-top+2)
    eq=[]
    for (x,y),(u,v) in zip(quad,uv):
        x-=left; y-=top
        eq.extend(([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]))
    coeff=np.linalg.solve(eq,np.ravel(uv))
    face=img.transform((width,height),Image.Transform.PERSPECTIVE,coeff,Image.Resampling.BICUBIC)
    bg.paste(face,(left,top),face)
    return pt


plate=Image.open(HERE/'plate.png').convert('RGB').resize((W,H),Image.Resampling.LANCZOS)
draft=Image.new('RGB',(W,H),INK)
dd=ImageDraw.Draw(draft)
for x in range(32,W,32):
    for y in range(32,H,32): dd.point((x,y),fill=EDGE)
for x in (38,W-38):
    for y in (37,H-37):
        dd.line((x-6,y,x+6,y),fill=TEAL); dd.line((x,y-6,x,y+6),fill=TEAL)


def frontispiece(t,end):
    z=1+.022*ramp(t,0,4) if not end else 1.018-.018*ramp(t,36,40)
    img=plate.resize((round(W*z),round(H*z)),Image.Resampling.BICUBIC).crop((0,0,W,H))
    d=ImageDraw.Draw(img)
    label(d,(47,200),'H A R N E S S 2 0 3',15,GOLD)
    for i,line in enumerate(('The shape','of a tab.') if not end else ('A browser','assistant.')):
        label(d,(43,249+64*i),line,52,IVORY,ITALIC if i else SERIF)
    d.line((47,402,211,402),fill=GOLD)
    label(d,(47,427),'A study in three planes' if not end else 'github.com/mathaix/',16,TEAL)
    if end: label(d,(47,453),'harness203',16,TEAL)
    return img


def draw_browser_animation(img,t):
    d=ImageDraw.Draw(img)
    opening=1-ramp(t,3.7,6)
    exploded=ramp(t,11.3,14.7)*(1-ramp(t,20.1,22.9))
    cx=640-220*exploded; cy=366
    angle=-24*opening-44*exploded
    scale=1-.16*exploded
    if exploded>.005:
        tx=680+308*exploded
        track=project_layer(img,tree(t),tx,cy,-15*exploded,.95,6)
    page=project_layer(img,browser(t),cx,cy,angle,scale,18)
    if exploded>.72:
        for i in range(3):
            p=page(519,200+68*i); q=track(70,150+82*i)
            # Fine dotted correspondence curves are traced by moving gold points.
            def route(f):
                return (p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f-35*math.sin(math.pi*f))
            for j in range(0,81,2):
                d.line((route(j/81),route((j+1)/81)),fill='#b99a66',width=1)
            pos=route(((t*.44-i*.21)%1))
            spark(d,*pos,7,GOLD)
            # Read the leaf value outward, then carry it back toward the panel.
            travel=ramp(t,16.8+i*.78,18.5+i*.78)
            if 0<travel<1:
                x,y=route(1-travel*.72)
                value=STARS[i][0]
                width=font(18,MONO).getlength(value)
                d.rounded_rectangle((x-width/2-7,y-33,x+width/2+7,y-6),4,fill=INK,outline=GOLD)
                label(d,(x,y-28),value,18,GOLD,anchor='mt')


def frame(t):
    if t<3.6 or t>=36.6: return frontispiece(t,t>30)
    img=draft.copy()
    d=ImageDraw.Draw(img)
    beats=[(0,'The active tab','Draw a box around the three targets.'),
           (7.4,'The request','Ask the assistant in the side panel.'),
           (11.4,'Beneath the page','The selection points to elements in the page’s DOM.'),
           (16.6,'Follow one row','Each matching element supplies a name and a constellation.'),
           (21.7,'Back in the panel','Three source rows become table t1, ready to copy or download.'),
           (28,'A second request','The assistant can change how those same elements appear.'),
           (33.3,'Undo the edit','Undo restores the original typography.')]
    start,title,caption=next(b for b in reversed(beats) if t>=b[0])
    label(d,(59,53),'harness203   /   Anatomy of a browser assistant',16,TEAL)
    label(d,(57,84),title,37,IVORY,SERIF)
    draw_browser_animation(img,t)
    label(d,(59,618),caption,23,IVORY,SERIF)
    d.line((59,669,1220,669),fill=EDGE)
    d.line((59,669,59+1161*t/DURATION,669),fill=GOLD,width=2)
    label(d,(1218,55),f'PLATE 203   /   {int(t):02d}s',15,SLATE,anchor='rt')
    if t<4.3: return Image.blend(frontispiece(t,False),img,ramp(t,3.6,4.3))
    if t>35.7: return Image.blend(img,frontispiece(t,True),ramp(t,35.7,36.6))
    return img


def score(path, duration=DURATION):
    sr=44100
    mix=np.zeros(duration*sr)
    def note(start,pitch,length,amp):
        n=min(int(length*sr),len(mix)-int(start*sr))
        if n<=0: return
        x=np.arange(n)/sr
        hz=440*2**((pitch-69)/12)
        env=np.minimum(1,x/.03)*np.exp(-3*x/length)*np.minimum(1,(n/sr-x)/.18)
        tone=np.sin(2*np.pi*hz*x)+.28*np.sin(2*np.pi*hz*2*x)+.09*np.sin(2*np.pi*hz*3.005*x)
        mix[int(start*sr):int(start*sr)+n]+=amp*env*tone
    for i in range(math.ceil(duration/5)):
        bass=[38,41,43,45,38,46,43,38][i % 8]
        note(5*i,bass,5,.085)
        for j,delta in enumerate([12,19,24,28]): note(5*i+.48+j*.83,bass+delta,2.8,.042)
    for i,start in enumerate([7.2,14.7,17.2,18.1,19.1,22,22.45,22.9,31.9,34.1]):
        note(start,[74,77,81][i%3],1.15,.045)
    with wave.open(str(path),'wb') as out:
        out.setparams((1,2,sr,0,'NONE',''))
        out.writeframes((mix*32767).astype('<i2').tobytes())


def export_movie(filename, draw_frame, duration):
    with tempfile.TemporaryDirectory(dir=HERE) as tmp:
        movie=Path(tmp)/filename
        wav=Path(tmp)/'score.wav'
        score(wav, duration)
        args=['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}',
              '-r',str(FPS),'-i','-','-i',str(wav),'-c:v','libx264','-preset','fast','-crf','18',
              '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(movie)]
        with subprocess.Popen(args,stdin=subprocess.PIPE) as encoder:
            for idx in range(duration*FPS):
                encoder.stdin.write(draw_frame(idx/FPS).tobytes())
            encoder.stdin.close()
            if encoder.wait(): raise RuntimeError('Video encoding failed')
        subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
        movie.replace(HERE/movie.name)


if __name__=='__main__':
    export_movie('the-shape-of-a-tab.mp4', frame, DURATION)
