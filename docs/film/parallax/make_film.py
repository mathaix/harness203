"""Render the speculative short with the projection tools from the first film."""
import math
import sys
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from render import W, H, FPS, DURATION, SERIF, ITALIC, MONO, label, ramp, spark, project_layer, score

BG, WHITE, MUTE, LINE = '#070e17', '#f5f0e8', '#9eafc0', '#2f4354'
COLORS = ['#ffbd68', '#6ce2e1', '#f6a4bd']
NAMES = ['Orbit pass', 'Cloud forecast', 'Scope bookings']
DOMAINS = ['orbit.example', 'clouds.example', 'scope.example']
FIELDS = ['Above the horizon', 'Clear sky', 'Telescope available']
RANGES = [[(4,52)], [(5,19),(34,49)], [(8,16),(29,48)]]
OVERLAPS = [(max(a,c,e),min(b,d,f)) for a,b in RANGES[0] for c,d in RANGES[1]
            for e,f in RANGES[2] if max(a,c,e)<min(b,d,f)]
ART = Image.open(HERE/'instrument.png').convert('RGB').resize((W,H),Image.Resampling.LANCZOS)
BASE = Image.blend(Image.new('RGB',(W,H),BG),ART,.09)


def stamp(m):
    return f'{22+m//60:02d}:{m%60:02d}'


def cover(t, end=False):
    z=1+.037*ramp(t,0,4) if not end else 1.035-.035*ramp(t,35,40)
    img=ART.resize((round(W*z),round(H*z)),Image.Resampling.BICUBIC).crop((0,0,W,H))
    d=ImageDraw.Draw(img)
    label(d,(46,54),'harness203    /    FUTURE CONCEPT',16,COLORS[1])
    label(d,(45,236),'Parallax' if not end else 'Watch for the',63 if not end else 46,WHITE,SERIF)
    label(d,(45,309),'window' if not end else 'next opening.',63 if not end else 46,WHITE,ITALIC)
    label(d,(49,450),'A question across three tabs.' if not end else '“Tell me if the sky clears earlier.”',18,WHITE,SERIF)
    if end: label(d,(49,512),'PROPOSED WATCH  /  CLEAR SKY ≥ 10 MIN',14,COLORS[1])
    return img


@lru_cache(None)
def source(i, highlight=False):
    im=Image.new('RGBA',(364,260),BG)
    d=ImageDraw.Draw(im)
    col=COLORS[i]
    d.rectangle((1,1,362,258),outline=col,width=2)
    d.line((0,39,364,39),fill=LINE)
    for j in range(3): d.ellipse((14+12*j,17,19+12*j,22),fill=col)
    label(d,(69,12),DOMAINS[i],15,MUTE)
    label(d,(18,56),NAMES[i],30,WHITE,SERIF)
    # Each source tab plots a different measurement in its own coordinates.
    for j in range(5): d.line((20,99+10*j,343,99+10*j),fill='#192934')
    if i==0:
        pts=[(20+v,141-43*math.sin(math.pi*v/320)) for v in range(321)]
        d.line(pts,fill=col,width=2)
        spark(d,*pts[212],7,col)
    elif i==1:
        for h in range(5):
            d.line([(20+v,112+h*5+7*math.sin(v/33+h*.8)+5*math.sin(v/17)) for v in range(321)],fill=col)
    else:
        for a,b in RANGES[i]: d.rectangle((20+a*5.3,114,20+b*5.3,131),fill=col)
    label(d,(18,156),FIELDS[i],16,col)
    for j,(a,b) in enumerate(RANGES[i]):
        y=190+j*31
        if highlight and j==1: d.rectangle((12,y-5,346,y+22),outline=col)
        label(d,(21,y),f'{stamp(a)}  —  {stamp(b)}',19,WHITE)
    return im


def header(d, section):
    label(d,(50,39),'harness203    /    FUTURE CONCEPT',16,COLORS[1])
    label(d,(1230,39),section,15,MUTE,anchor='rt')


def workspace(t):
    im=BASE.copy()
    d=ImageDraw.Draw(im)
    header(d,'OBSERVATORY   /   SIMULATED NIGHT')
    question='Find the earliest six clear minutes to observe the satellite.'
    label(d,(50,107),question[:int(len(question)*ramp(t,3.6,7.4))],35,WHITE,SERIF)
    for i in reversed(range(3)):
        f=ramp(t,6.7+i*.18,10.1+i*.18)
        cx=640+(i-1)*395*f+i*11*(1-f)
        project_layer(im,source(i),cx,355+(i-1)*22*(1-f),-38*(1-f)+(1-i)*8*f,1.12-.09*f,7)
    label(d,(50,615),'The harness reads the visible time ranges from each open tab.',22,WHITE,SERIF)
    return im


def chart(t):
    im=BASE.copy()
    d=ImageDraw.Draw(im)
    header(d,'TIME INTERSECTION   /   SIMULATED NIGHT')
    minimum=round(6+4*ramp(t,22.4,24.8))
    valid=[(a,b) for a,b in OVERLAPS if b-a>=minimum]
    a,b=valid[0]
    title='When do all three agree?' if t<21.8 else 'What if we need ten minutes?'
    if t>=28: title='Why does the window start at 22:34?'
    label(d,(50,96),title,43,WHITE,SERIF)
    left,right=274,1202
    def x(m): return left+(right-left)*m/60
    scan=60*ramp(t,11.1,16.8)
    for tick in range(0,61,5):
        xx=x(tick)
        d.line((xx,194,xx,481),fill='#273847' if tick%10==0 else '#192632')
        if tick%10==0: label(d,(xx,170),stamp(tick),15,MUTE,anchor='mt')
    for i,name in enumerate(FIELDS):
        y=235+i*70
        label(d,(50,y-4),name,18,COLORS[i],SERIF)
        for start,stop in RANGES[i]:
            reach=min(stop,scan)
            if reach>start:
                d.rounded_rectangle((x(start),y,x(reach),y+12),4,fill=COLORS[i])
    if scan<60:
        d.line((x(scan),194,x(scan),481),fill=WHITE)
        spark(d,x(scan),192,6,WHITE)
    label(d,(50,448),'All three',23,WHITE,SERIF)
    for start,stop in OVERLAPS:
        reach=min(stop,scan)
        if reach<=start: continue
        eligible=(stop-start)>=minimum
        d.rectangle((x(start),432,x(reach),470),fill='#234847' if eligible else '#202932',outline=COLORS[1] if eligible else LINE)
        if reach-start>4:
            label(d,((x(start)+x(reach))/2,444),f'{stop-start} min',15,WHITE if eligible else MUTE,anchor='mt')
    if t>16.7:
        y=540
        label(d,(51,y),'MINIMUM',14,MUTE)
        label(d,(50,y+29),f'{minimum} min',35,WHITE,SERIF)
        d.line((237,591,426,591),fill=LINE,width=3)
        k=237+(minimum-6)/4*189
        d.ellipse((k-6,585,k+6,597),fill=COLORS[1])
        label(d,(520,y),'EARLIEST USABLE WINDOW',14,MUTE)
        label(d,(519,y+28),f'{stamp(a)} — {stamp(b)}',38,WHITE,SERIF)
        d.line((x(a),471,x(a),492),fill=COLORS[1],width=2)
        spark(d,x(a),493,7,COLORS[1])
    if t>=28:
        xx=x(a)
        v=ramp(t,28,29.6)
        d.line((xx,432,xx,432-123*v),fill=WHITE,width=2)
        spark(d,xx,432-123*v,8,WHITE)
    return im


def trace(t):
    im=BASE.copy()
    d=ImageDraw.Draw(im)
    header(d,'SOURCE TRACE   /   SIMULATED NIGHT')
    label(d,(60,168),'22:34',88,WHITE,SERIF)
    label(d,(65,287),'The clouds clear.',40,COLORS[1],ITALIC)
    label(d,(67,392),'The telescope is free from 22:29.',24,WHITE,SERIF)
    label(d,(67,435),'The sky sets the later start.',24,WHITE,SERIF)
    f=ramp(t,29.6,31.6)
    project_layer(im,source(1,True),926,350,-22+20*f,1.45,8)
    label(d,(65,606),'The answer leads back to the exact row that determined it.',22,WHITE,SERIF)
    return im


def frame(t):
    if t<3.4: return cover(t)
    if t<4.2: return Image.blend(cover(t),workspace(t),ramp(t,3.4,4.2))
    if t<10.9: return workspace(t)
    if t<11.8: return Image.blend(workspace(t),chart(t),ramp(t,10.9,11.8))
    if t<29.6: return chart(t)
    if t<30.4: return Image.blend(chart(t),trace(t),ramp(t,29.6,30.4))
    if t<35.2: return trace(t)
    if t<36.2: return Image.blend(trace(t),cover(t,True),ramp(t,35.2,36.2))
    return cover(t,True)


if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=HERE) as tmp:
        movie=Path(tmp)/'parallax-window.mp4'
        wav=Path(tmp)/'sound.wav'
        score(wav)
        cmd=['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}',
             '-r',str(FPS),'-i','-','-i',str(wav),'-c:v','libx264','-preset','fast','-crf','18',
             '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(movie)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as enc:
            for i in range(DURATION*FPS): enc.stdin.write(frame(i/FPS).tobytes())
            enc.stdin.close()
            if enc.wait(): raise RuntimeError('Encoding failed')
        subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
        movie.replace(HERE/movie.name)
