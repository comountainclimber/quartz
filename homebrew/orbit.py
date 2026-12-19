"""Orbit, a complete original NES cartridge. Python 3.7+, no dependencies.
SPDX-License-Identifier: CC0-1.0
"""
from pathlib import Path
import struct

# CHR-ROM. Each 8x8 tile occupies two eight-byte bitplanes.
def encode(rows):
    rows=list(rows)
    return bytes(sum((int(c) >> b & 1) << (7-i) for i,c in enumerate(row))
                 for b in range(2) for row in rows)

def tiles(table, pixels):
    out=[]
    for y in range(0,len(pixels),8):
        for x in range(0,len(pixels[0]),8):
            tile=encode(row[x:x+8] for row in pixels[y:y+8])
            if tile not in table:
                table.append(tile)
            out.append(table.index(tile))
    return out

bg=[bytes(16)]
font={' ':0}
# 5x7 font, left to right, top to bottom.
glyphs={
    '0':'0e11131519110e','1':'040c040404040e','2':'0e11010204081f',
    '3':'1e01010e01011e','4':'02060a121f0202','5':'1f101e0101011e',
    '6':'0710101e11110e','7':'1f010204080808','8':'0e11110e11110e',
    '9':'0e11110f01011e','A':'0e11111f111111','B':'1e11111e11111e',
    'C':'0f10101010100f','D':'1e11111111111e','E':'1f10101e10101f',
    'F':'1f10101e101010','G':'0f10101711110f','H':'1111111f111111',
    'I':'0e04040404040e','L':'1010101010101f','M':'111b1515111111',
    'N':'11191513111111','O':'0e11111111110e','P':'1e11111e101010',
    'R':'1e11111e141211','S':'0f10100e01011e','T':'1f040404040404',
    'U':'1111111111110e','V':'11111111110a04','Y':'11110a04040404',
    '+':'0004041f040400','*':'0004150e150400'
}
for ch,data in glyphs.items():
    rows=[[0]+[3*(n>>i&1) for i in range(4,-1,-1)]+[0,0] for n in bytes.fromhex(data)]
    font[ch]=tiles(bg,rows+[[0]*8])[0]
assert all(font[str(i)]==i+1 for i in range(10))
def message(s):
    return [font[c] for c in s]

# Nametables share a night sky. Each 16x16 region selects one of four palettes.
screen=[[0]*256 for _ in range(240)]
attr=[0]*64
def palette(x,y,w,h,p):
    for j in range(y,y+h,16):
        for i in range(x,x+w,16):
            attr[j//32*8+i//32] |= p << ((j&16)//4+(i&16)//8)

palette(144,0,112,80,1)
palette(0,80,256,112,2)
palette(0,192,256,48,3)
# Reusable star tiles, clear band for the score.
for y in range(3,24):
    for x in range(1,31):
        v=(x*199+y*73+x*y*29+y*y*47)%109
        if v<32:
            screen[y*8+(v%3)*2+1][x*8+(v%4)+2]=1+int(v<11)
        if v<2:
            for dy,dx in [(0,0),(0,-1),(0,1),(-1,0),(1,0)]:
                screen[y*8+4+dy][x*8+3+dx]=3 if dx==dy==0 else 2
# Tilted ring planet, shadowed latitude bands and a tiny moon.
for j in range(12,79):
    for i in range(145,249):
        x=i-196
        y=j-45
        r=x*x+y*y
        t=4*y+x
        ring=x*x+((t*6)//4)**2
        if r<=27**2:
            band=y+x//5+r//120
            screen[j][i]=1 if (x-10)**2+(y-5)**2<25**2 else 2
            if band in (-12,-11,-8,7,8,10,11,12):
                screen[j][i]=2
            if (x+2)**2+(y+2)**2>27**2 and (x+y)<-19:
                screen[j][i]=3
            if 1650<ring<2250 and t>0:
                screen[j][i]=1
        if (r>27**2 or t>0) and (1300<ring<1930 or 2190<ring<2430):
            screen[j][i]=3 if ring<1770 else 2
        if (i-150)**2+(j-30)**2<27:
            screen[j][i]=2 if i+j<181 else 1
# Distant violet peaks with stepped ridgelines.
for i in range(256):
    d=abs(i%64-32)
    h=205-d//3
    for j in range(192,240):
        if j>=h: screen[j][i]=3 if j==h else 2
        if j>=212-abs((i+16)%64-32)//2: screen[j][i]=1
        if j>=215+abs((i+8)%64-32)//2: screen[j][i]=0
play=tiles(bg,screen)
# Slanted title, chunky pixels with a bevel and drop shadow.
for y in range(80,192):
    screen[y][40:216]=[0]*176
for k,c in enumerate('ORBIT'):
    for y,bits in enumerate(bytes.fromhex(glyphs[c])):
        for x in range(5):
            if bits&(16>>x):
                for j in range(5):
                    for i in range(5):
                        row=80+y*5+j
                        col=52+30*k+x*5+i+9-(row-80)//4
                        screen[row+4][col]=1
                        screen[row][col]=3 if y<4 else 2
title=tiles(bg,screen)
def line(table,y,text,x=None):
    start=32*y+((32-len(text))//2 if x is None else x)
    table[start:start+len(text)]=message(text)
for table in (play,title):
    line(table,1,'STARS 00',2)
    line(table,1,'BEST 00',23)
line(title,21,'GATHER STARS')
line(title,22,'DODGE METEORS')
print(len(bg),'background tiles')
assert len(bg)<=256
sprites=[]
def art(picture):
    rows=picture.strip().replace('.','0').splitlines()
    assert len(rows)%8==0 and all(len(row)==len(rows[0]) for row in rows)
    return tiles(sprites,rows)
ship=art("""
........33......
........333.....
.......32233....
......3222233...
.3333333333333..
.12233322223333.
.122332111123333
.133332222233333
.13333333333333.
.122223333311...
.1111222333.....
....122233......
...12233........
..1233..........
.133............
................
""")
flame=art("""
........
........
......1.
....1222
..122333
12233333
..122333
....1222
......1.
........
........
........
........
........
........
........
""")
rock=art("""
.....333333.....
...333222223....
..33222222223...
.3322111222223..
.32211112222221.
322211122221121.
3222222222111211
3222222122111221
.222221112222211
.122221112222211
.12222222222211.
..1222211222211.
..112211122211..
...1112221111...
.....111111.....
................
""")
star=art("""
.......2........
......232.......
......232.......
.....12321......
.....23332......
...122333221....
.2223333333222..
123333333333321.
.1223333333221..
...122333221....
.....23332......
.....12321......
......232.......
......121.......
.......1........
................
""")
print(len(sprites),'sprite tiles')

# Assemble the following 6502 code in two passes. ZP and absolute operands
# have distinct opcodes, so addresses are never sized heuristically.
prg=bytearray()
labels={}
refs=[]
def mark(name):
    assert name not in labels
    labels[name]=0xc000+len(prg)
def emit(*data):
    for value in data:
        if isinstance(value,str):
            refs.append((len(prg),value))
            prg.extend([0] if value.startswith(':') else [0,0])
        else:
            prg.append(value)
def write(addr):
    emit(0x8d,addr&255,addr>>8)
def put(addr,val):
    emit(0xa9,val)
    if addr<256: emit(0x85,addr)
    else: write(addr)
def ppu(addr):
    put(0x2006,addr>>8)
    put(0x2006,addr&255)
def wait_vblank(label):
    mark(label)
    emit(0x2c,2,0x20,0x10,':'+label)

MODE,X,Y,ONES,TENS,BEST1,BEST10,TICK,PAD,PREV,SPEED,NOTE,TMP,PHASE=range(14)
OX,OY,LAST,SILENT=16,20,24,25
mark('reset')
emit(0x78,0xd8,0xa2,0xff,0x9a,0xe8)  # SEI CLD LDX #$FF TXS INX
emit(0x8e,0,0x20,0x8e,1,0x20,0x8e,0x10,0x40)
put(0x4017,0x40)
emit(0x2c,2,0x20)
wait_vblank('wait1')
mark('clear')
emit(0xa9,0,0x95,0,0xa9,0xff,0x9d,0,2,0xe8,0xd0,':clear')
wait_vblank('wait2')
ppu(0x3f00)
mark('colors')
emit(0xbd,'pal',0x8d,7,0x20,0xe8,0xe0,32,0xd0,':colors')
# Vertical mirroring. Screen A = $2000, screen B = $2400.
for screen_id in range(2):
    for page in range(4):
        bank='map%d_%d'%(screen_id,page)
        ppu(0x2000+1024*screen_id+256*page)
        emit(0xa2,0)
        mark('copy'+bank)
        emit(0xbd,bank,0x8d,7,0x20,0xe8,0xd0,':copy'+bank)
put(0x4015,3)
for base in (0x4000,0x4004):
    put(base+1,0x08)
    put(base,0x30)
put(X,119)
put(Y,125)
put(0x2005,0)
write(0x2005)
put(0x2000,0x88)  # NMI + sprite patterns at $1000
mark('idle')
emit(0x4c,'idle')
mark('irq')
emit(0x40)

mark('nmi')
# Main thread only spins, so we may freely use A, X and Y here.
put(0x2003,0)
put(0x4014,2)
emit(0x2c,2,0x20,0xa5,MODE,0xc9,1,0xf0,':play_screen')
ppu(0x2000+32*19+8)
emit(0xa2,0,0xa5,MODE,0xd0,':retry')
mark('start_text')
emit(0xbd,'launch',0x8d,7,0x20,0xe8,0xe0,16,0xd0,':start_text',0xf0,':title_score')
mark('retry')
emit(0xbd,'retry_text',0x8d,7,0x20,0xe8,0xe0,16,0xd0,':retry')
mark('title_score')
emit(0xa0,0x20,0xd0,':hud')
mark('play_screen')
emit(0xa0,0x24)
mark('hud')
for offset,digits in [(0x28,(TENS,ONES)),(0x3c,(BEST10,BEST1))]:
    emit(0x8c,6,0x20)
    put(0x2006,offset)
    for zp in digits:
        emit(0xa5,zp,0x18,0x69,1)
        write(0x2007)
put(0x2005,0)
write(0x2005)
emit(0xc0,0x24,0xa9,0x88,0x69,0)
write(0x2000)
put(0x2001,0x1e)
# Read pad 1 into A B SELECT START UP DOWN LEFT RIGHT, high to low.
emit(0xa5,PAD,0x85,PREV)
put(0x4016,1)
put(0x4016,0)
emit(0xa2,8)
mark('buttons')
emit(0xad,0x16,0x40,0x4a,0x26,PAD,0xca,0xd0,':buttons')
emit(0xe6,TICK,0x20,'music')
emit(0xa5,MODE,0xc9,1,0xf0,':move')
emit(0xa5,PREV,0x49,0xff,0x25,PAD,0x29,0x90,0xd0,':launching')
# Title idle. Gentle vertical oscillation on a 64-frame cycle.
put(X,119)
emit(0xa5,TICK,0x4a,0x4a,0x29,15,0xaa,0xbd,'bob',0x85,Y,0x4c,'draw')

mark('launching')
for addr,value in [(MODE,1),(X,40),(Y,120),(ONES,0),(TENS,0),(SPEED,2),
                   (LAST,0),(SILENT,0),(PHASE,0),(OX,128),(OX+1,204),
                   (OX+2,250),(OY,120),(OY+1,86),(OY+2,120)]:
    put(addr,value)
emit(0xa9,85,0x20,'chime',0x4c,'draw')

mark('move')
for idx,(mask,addr,lo,hi) in enumerate([(8,Y,32,182),(4,Y,32,182),(2,X,16,216),(1,X,16,216)]):
    skip='skip%d'%idx
    emit(0xa5,PAD,0x29,mask,0xf0,':'+skip,0xa5,addr)
    if idx%2:
        emit(0xc9,hi,0xb0,':'+skip,0x18,0x69,2)
    else:
        emit(0xc9,lo+1,0x90,':'+skip,0x38,0xe9,2)
    emit(0x85,addr)
    mark(skip)
# Three objects move through a staggered formation. Rotate lanes at wrap.
emit(0xa2,2)
mark('objects')
emit(0xb5,OX,0x38,0xe5,SPEED,0x95,OX,0xb0,':check')
emit(0xe6,LAST,0xa5,LAST,0x29,31,0xa8,0xb9,'lanes',0x95,OY)
emit(0xe0,0,0xd0,':next',0x86,SILENT,0xf0,':next')
mark('check')
emit(0xb5,OX,0xc9,241,0xb0,':next')
for src,dst in [(OX,X),(OY,Y)]:
    emit(0xb5,src,0x38,0xe5,dst,0x18,0x69,10,0xc9,21,0xb0,':next')
emit(0xe0,0,0xf0,':pick')
put(MODE,2)
put(0x4004,0x8a)
put(0x4006,0x74)
put(0x4007,0x13)
emit(0x4c,'draw')
mark('pick')
emit(0xa5,SILENT,0xd0,':next',0x20,'collect')
mark('next')
emit(0xca,0x10,':objects',0x4c,'draw')

mark('collect')
put(SILENT,1)
emit(0xa9,53,0x20,'chime')
emit(0xe6,ONES,0xa5,ONES,0xc9,10,0x90,':record')
put(ONES,0)
emit(0xe6,TENS,0xa5,TENS,0xc9,10,0x90,':record')
put(TENS,9)
put(ONES,9)
mark('record')
emit(0xa5,TENS,0xc5,BEST10,0x90,':done',0xd0,':higher')
emit(0xa5,ONES,0xc5,BEST1,0x90,':done')
mark('higher')
emit(0xa5,ONES,0x85,BEST1,0xa5,TENS,0x85,BEST10)
mark('done')
emit(0xa5,TENS,0xf0,':slow')
put(SPEED,4)
emit(0x60)
mark('slow')
emit(0xa5,ONES,0xc9,4,0x90,':return')
put(SPEED,3)
mark('return')
emit(0x60)

# Update the OAM shadow buffer. Each object is a 2x2 tile metasprite.
mark('draw')
def sprite(index,tile,attr,y,x,dx=0,dy=0):
    addr=0x200+4*index
    emit(0xa5,y,0x18,0x69,(dy-1)&255)
    write(addr)
    put(addr+1,tile)
    put(addr+2,attr)
    emit(0xa5,x,0x18,0x69,dx&255)
    write(addr+3)
def quad(i,pattern,palette,y,x):
    for z,tile in enumerate(pattern):
        sprite(i+z,tile,palette,y,x,z%2*8,z//2*8)
quad(0,ship,0,Y,X)
emit(0xa5,TICK,0x29,2,0x85,TMP,0xa5,X,0x18,0x65,TMP,0x85,TMP)
sprite(4,flame[0],1,Y,TMP,-8,2)
emit(0xa5,MODE,0xc9,1,0xf0,':actors')
# Hide all objects on the title or defeat page.
emit(0xa2,20,0xa9,255)
mark('hide')
emit(0x9d,0,2,0xe8,0xe8,0xe8,0xe8,0xe0,68,0xd0,':hide',0x40)
mark('actors')
for i in range(3):
    skip='offscreen%d'%i
    draw='visible%d'%i
    first=5+i*4
    if i==0:
        emit(0xa5,SILENT,0xd0,':'+skip)
    emit(0xa5,OX+i,0xc9,241,0x90,':'+draw)
    mark(skip)
    emit(0xa9,255)
    for z in range(4):
        write(0x200+4*(first+z))
    emit(0x4c,'end'+draw)
    mark(draw)
    quad(first,rock if i else star,2 if i else 1,OY+i,OX+i)
    mark('end'+draw)
emit(0x40)

# Two independent pulse voices. Triangle-like rising intervals under an
# envelope, with a higher pickup voice and a low, long crash note.
mark('music')
emit(0xa5,TICK,0x29,15,0xd0,':quiet')
emit(0xa5,TICK,0x4a,0x4a,0x4a,0x4a,0xaa)
put(0x4000,0x43)
emit(0xbd,'notes')
write(0x4002)
put(0x4003,0x10)
mark('quiet')
emit(0x60)
mark('chime')
write(0x4006)
put(0x4004,0x84)
put(0x4007,0x10)
emit(0x60)

mark('notes')
emit(253,169,142,126,142,169,190,142,213,169,142,106,126,142,190,169)
mark('bob')
emit(124,125,126,127,127,127,126,125,124,123,122,121,121,121,122,123)
mark('lanes')
emit(96,56,130,96,156,72,120,88,172,146,66,108,154,116,60,140,
     94,180,132,164,118,58,110,72,114,160,120,74,166,104,60,150)
mark('launch')
emit(*message('PRESS A OR START'))
mark('retry_text')
emit(*message('CRASH   A RETRY '))
mark('pal')
emit(0x0f,0x02,0x11,0x30, 0x0f,0x05,0x16,0x27, 0x0f,0x11,0x2c,0x30, 0x0f,0x02,0x14,0x25,
     0x0f,0x11,0x2c,0x30, 0x0f,0x17,0x28,0x30, 0x0f,0x06,0x16,0x26, 0x0f,0x02,0x14,0x30)
for i,table in enumerate([title,play]):
    data=table+attr
    assert len(data)==1024
    for k in range(4):
        mark('map%d_%d'%(i,k))
        emit(*data[k*256:k*256+256])
for offset,name in refs:
    if name.startswith(':'):
        rel=labels[name[1:]]-(0xc000+offset+1)
        assert -128<=rel<128,(name,rel)
        prg[offset]=rel&255
    else:
        struct.pack_into('<H',prg,offset,labels[name])
assert len(prg)<=16378
prg.extend(bytes(16378-len(prg)))
prg.extend(struct.pack('<HHH',labels['nmi'],labels['reset'],labels['irq']))
cart=b'NES\x1a'+bytes([1,1,1])+bytes(9)+prg
for table in (bg,sprites):
    cart+=b''.join(table).ljust(4096,b'\0')
assert len(cart)==24592
Path(__file__).with_name('Orbit.nes').write_bytes(cart)
