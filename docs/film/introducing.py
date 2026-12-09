"""Extended cut. Run with the same Pillow, NumPy and ffmpeg setup as render.py."""
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw
from render import (W, H, INK, EDGE, IVORY, TEAL, GOLD, SLATE, PANEL, SERIF, ITALIC,
                    MONO, STARS, label, font, pill, ramp, plate, draft, project_layer,
                    draw_browser_animation, browser, export_movie)

LENGTH = 90
CHAPTERS = [(6,'Ask questions of a page','Ask'), (18,'Extract data','Extract'),
            (34,'Create repeatable skills','Skills'), (51,'Enrich data','Enrich'),
            (67,'Translate information','Translate')]
SKILL = (Path(__file__).parent/'example-skill/SKILL.md').read_text().splitlines()
DOMES = ['North dome','West dome','South dome']


def typed(d, xy, words, size, t, seconds=1.7, color=IVORY, face=SERIF):
    n=int(len(words)*min(1,max(0,t/seconds)))
    label(d,xy,words[:n],size,color,face)
    if 0<=t<seconds and int(t*4)%2==0:
        x=xy[0]+font(size,face).getlength(words[:n])
        d.line((x+2,xy[1],x+2,xy[1]+size),fill=GOLD,width=2)


def title_card(t, closing=False):
    z=1+.024*ramp(t,0,5)
    im=plate.resize((round(W*z),round(H*z)),Image.Resampling.BICUBIC).crop((0,0,W,H))
    d=ImageDraw.Draw(im)
    label(d,(44,170),'OPEN SOURCE   /   APACHE 2.0' if closing else 'Introducing',21,GOLD,MONO if closing else ITALIC)
    label(d,(40,225),'harness203',56,IVORY,SERIF)
    label(d,(44,310),'A hacker’s tool.' if closing else 'A browser assistant.',28,IVORY,ITALIC)
    d.line((45,379,246,379),fill=GOLD)
    if closing:
        label(d,(44,410),'Built on the Pi agent harness.',20,IVORY,SERIF)
        label(d,(44,458),'github.com/mathaix/harness203',15,TEAL)
    elif t>2.5:
        typed(d,(44,410),'What can you do with it?',21,t-2.5,1.1,TEAL)
    return im


def panel_base():
    im=browser(0)
    d=ImageDraw.Draw(im)
    d.rectangle((552,134,912,394),fill=PANEL)
    return im,d


def project(im, layer, t):
    project_layer(im,layer,640,359,-11*(1-ramp(t,0,1.3)),1.07,14)


def ask(im,t):
    view,d=panel_base()
    typed(d,(570,155),'Summarize this ledger.',23,t-.25)
    if t>=2.35:
        label(d,(570,210),'read_page',16,TEAL)
    for i in range(3):
        f=ramp(t,2.65+i*.48,3.05+i*.48)
        if f:
            y=187+i*68
            d.line((103,y+30,103+128*f,y+30),fill=GOLD,width=2)
    if t>=4.45:
        label(d,(570,253),'Three observing targets',24,IVORY,SERIF)
        for i,(name,group) in enumerate(STARS):
            if t>=4.9+i*.43: label(d,(572,298+i*26),f'{name} in {group}',18,GOLD if i==0 else IVORY)
    project(im,view,t)
    return 'Ask your connected model to summarize what’s in the active tab.'


def sheet(d,box,heading):
    x,y,r,b=box
    d.rounded_rectangle(box,8,fill=INK,outline=EDGE,width=2)
    d.line((x+1,y+48,r-1,y+48),fill=EDGE)
    label(d,(x+21,y+16),heading,16,TEAL)


def skills(im,t):
    d=ImageDraw.Draw(im)
    sheet(d,(72,174,719,557),'night-brief / SKILL.md')
    # Wrap the description for the projected code editor.
    lines=[]
    for i,s in enumerate(SKILL):
        if s.startswith('description: '):
            lines.extend([('description: Make an observing brief',i),('  from a night sky ledger.',i)])
        else: lines.append((s,i))
    for j,(s,i) in enumerate(lines):
        if t>=j*.37: typed(d,(94,248+j*31),s,17,t-j*.37,.44,TEAL if i<=3 else IVORY,MONO)
    f=ramp(t,3.3,4.3)
    if f: d.line((719,365,719+58*f,365),fill=GOLD,width=2)
    if t>4:
        sheet(d,(777,174,1207,557),'harness203 / Skills')
        label(d,(800,250),'Add a skill from a file',25,IVORY,SERIF)
        label(d,(802,309),'night-brief',22,GOLD)
        kept=t>=7
        pill(d,802,361,'Skill added' if kept else 'Keep this skill')
        if 5.8<t<7.4:
            u=ramp(t,5.8,6.9)
            x,y=1046-100*u,444-63*u
            d.polygon([(x,y),(x+3,y+20),(x+9,y+14),(x+18,y+12)],fill=IVORY)
        if t>8.1:
            label(d,(802,433),'Next ledger',16,TEAL)
            typed(d,(802,467),'“Make a night brief.”',24,t-8.4)
        if t>11.1:
            label(d,(802,512),'Skills ▾   →   Night brief',16,GOLD)
    return ('Write the steps once in a Markdown file.' if t<4 else
            'Import the file and review its instructions before keeping it.' if t<8.1 else
            'Select targets on another ledger and run the same skill.')


def table(d,t):
    x,y=646,198
    sheet(d,(x,y,1205,542),'t1  /  Extracted targets')
    for xx,heading in [(670,'Target'),(820,'Group'),(976,'Instrument')]:
        if xx<976 or t>5.8: label(d,(xx,274),heading,17,TEAL)
    for i,((name,group),dome) in enumerate(zip(STARS,DOMES)):
        yy=330+58*i
        d.line((668,yy-13,1181,yy-13),fill=EDGE)
        label(d,(670,yy),name,23,IVORY,SERIF)
        label(d,(820,yy+2),group,19,SLATE)
        if t>6.3+i*1.1:
            typed(d,(976,yy+2),dome,18,t-6.3-i*1.1,.55,GOLD,MONO)
    if t>10: label(d,(671,503),'Copy     CSV ↓',16,TEAL)


def enrich(im,t):
    d=ImageDraw.Draw(im)
    sheet(d,(72,198,558,542),'MCP  /  Example observatory server')
    typed(d,(95,276),'Look up each target’s instrument.',23,t)
    if t>=2.5:
        label(d,(96,338),'lookup_target',18,TEAL)
    for i,((name,_),dome) in enumerate(zip(STARS,DOMES)):
        if t>3.2+i*.82:
            typed(d,(96,385+i*36),f'{name:<7}  →  {dome}',18,t-3.2-i*.82,.55,IVORY,MONO)
    table(d,t)
    for i in range(3):
        f=ramp(t,5.6+i*1.1,6.5+i*1.1)
        if 0<f<1:
            p=(558+(646-558)*f,373+i*8)
            d.line((558,p[1],p[0],p[1]),fill=GOLD,width=2)
            d.ellipse((p[0]-4,p[1]-4,p[0]+4,p[1]+4),fill=GOLD)
    return ('Connect a custom MCP server that knows your equipment.' if t<5.8 else
            'The model adds the lookup results to the extracted rows with add_columns.')


def translate(im,t):
    view,d=panel_base()
    d.rectangle((6,50,545,398),fill=INK)
    label(d,(33,76),'FIELD NOTES   /   03',16,TEAL)
    label(d,(32,119),'Observing notes',35,IVORY,SERIF)
    english=['Start with Vega.','Record the sky conditions.','Repeat for Deneb and Altair.']
    spanish=['Empieza con Vega.','Anota las condiciones del cielo.','Repite con Deneb y Altair.']
    typed(d,(570,159),'Translate these notes',22,t-.1,1.3)
    typed(d,(570,190),'into Spanish.',22,t-1.4,.8)
    if t>2.5: label(d,(570,253),'edit   /   selected text',16,TEAL)
    for i in range(3):
        y=185+i*59
        f=ramp(t,3.3+i*.85,4.05+i*.85)
        row=Image.new('RGB',(487,38),INK)
        label(ImageDraw.Draw(row),(3,4),spanish[i],23,GOLD,SERIF)
        label(d,(35,y+4),english[i],23,IVORY,SERIF)
        ww=int(row.width*f)
        if ww: view.paste(row.crop((0,0,ww,38)),(32,y))
        if 0<f<1: d.line((32+ww,y,32+ww,y+34),fill=GOLD,width=2)
    if t>6.3: pill(d,570,319,'Undo')
    project(im,view,t)
    return 'Translate the selected notes in place. The surrounding page stays readable.'


def workbench(t):
    im=draft.copy()
    d=ImageDraw.Draw(im)
    label(d,(60,68),'harness203   /   Open source',17,TEAL)
    label(d,(59,130),'A hacker’s tool.',60,IVORY,SERIF)
    parts=[('Model','Connect your provider','Pi model adapter'),('Tools','Connect an MCP server','tools/list → tools/call'),
           ('Skills','Write your own workflow','SKILL.md')]
    for i,(name,action,sub) in enumerate(parts):
        if t<i*.65: continue
        x=70+i*388
        sheet(d,(x,265,x+360,465),name)
        label(d,(x+18,342),action,23,IVORY,SERIF)
        label(d,(x+18,408),sub,17,GOLD)
    if t>2.5: label(d,(72,552),'Built on the Pi agent harness.  Open source under the Apache 2.0 license.',28,IVORY,SERIF)
    return im


def chapter(i,t,total):
    im=draft.copy()
    d=ImageDraw.Draw(im)
    label(d,(59,47),'Introducing harness203',17,TEAL)
    label(d,(57,88),CHAPTERS[i][1],39,IVORY,SERIF)
    label(d,(1218,51),f'0{i+1}  /  05',17,GOLD,anchor='rt')
    if i==0: caption=ask(im,t)
    elif i==1:
        film_time=6+20*t/16
        draw_browser_animation(im,film_time)
        caption=('Draw a box around the rows to collect.' if film_time<11.4 else
                 'Each gold thread traces a visible row to its element in the DOM.' if film_time<21.7 else
                 'Extract returns the original values in a table you can copy or download.')
    elif i==2: caption=skills(im,t)
    elif i==3: caption=enrich(im,t)
    else: caption=translate(im,t)
    label(d,(59,606),caption,24,IVORY,SERIF)
    for j,(start,_,short) in enumerate(CHAPTERS):
        end=CHAPTERS[j+1][0] if j<4 else 78
        x=60+236*j
        d.line((x,660,x+215,660),fill=EDGE,width=2)
        f=max(0,min(1,(total-start)/(end-start)))
        if f: d.line((x,660,x+215*f,660),fill=GOLD,width=2)
        label(d,(x,675),short,14,IVORY if j==i else SLATE)
    return im


def frame(t):
    if t<6: return title_card(t)
    if t>=84:
        f=ramp(t,84,84.8)
        return Image.blend(workbench(6),title_card(t-84,True),f) if f<1 else title_card(t-84,True)
    if t>=78:
        nxt=workbench(t-78)
        return Image.blend(chapter(4,11,78),nxt,ramp(t,78,78.65)) if t<78.65 else nxt
    i=max(i for i,(start,_,_) in enumerate(CHAPTERS) if t>=start)
    start=CHAPTERS[i][0]
    local=t-start
    cur=chapter(i,local,t)
    if local<.48:
        prev=title_card(6) if i==0 else chapter(i-1,start-CHAPTERS[i-1][0],start)
        return Image.blend(prev,cur,ramp(local,0,.48))
    return cur


def add_chapters(movie):
    chapters=[(0,'Introducing harness203'), *((s,h) for s,h,_ in CHAPTERS),
              (78,'A hacker’s tool'), (84,'Open source')]
    with tempfile.TemporaryDirectory(dir=movie.parent) as directory:
        tmp=Path(directory)
        meta=tmp/'chapters.txt'
        lines=[';FFMETADATA1','title=Introducing harness203']
        for (start,heading),(end,_) in zip(chapters,chapters[1:]+[(LENGTH,'')]):
            lines.extend(['[CHAPTER]','TIMEBASE=1/1000',f'START={1000*start}',
                          f'END={1000*end}',f'title={heading}'])
        meta.write_text('\n'.join(lines)+'\n')
        output=tmp/movie.name
        subprocess.run(['ffmpeg','-v','error','-i',str(movie),'-i',str(meta),
                        '-map','0:v:0','-map','0:a:0','-map_metadata','1',
                        '-map_chapters','1','-c','copy','-movflags','+faststart',str(output)],check=True)
        output.replace(movie)


if __name__=='__main__':
    export_movie('introducing-harness203.mp4',frame,LENGTH)
    add_chapters(Path(__file__).parent/'introducing-harness203.mp4')
