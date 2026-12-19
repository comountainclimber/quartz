"""Build Pulse.gb and Pulse.gbc from scratch. CC0-1.0. Python 3.7+."""
import struct
from pathlib import Path

# Original 5x7 display font. The dots on I and ! are single pixel wide.
font = {
 ' ': '00000000000000', 'P':'1e11111e101010','U':'1111111111110e',
 'L':'1010101010101f','S':'0f10100e01011e','E':'1f10101e10101f',
 'C':'0f10101010100f','O':'0e11111111110e','R':'1e11111e141211',
 'A':'0e11111f111111','T':'1f040404040404','H':'1111111f111111',
 'Y':'11110a04040404','!':'04040404040004','D':'1e11111111111e',
 '0':'0e11131519110e','1':'040c040404040e','2':'0e11010204081f',
 '3':'1e01010e01011e','4':'02060a121f0202','5':'1f10101e01011e',
 '6':'0e10101e11110e','7':'1f010204040808','8':'0e11110e11110e',
 '9':'0e11110f01010e'
}
def tile(rows):
    result = []
    for row in rows:
        for bit in [0,1]:
            result.append(sum(((int(col)>>bit)&1)<<(7-i) for i,col in enumerate(row)))
    return bytes(result)
patterns = [tile(['00000000']*8)]
def add(rows):
    patterns.append(tile(rows))
    return len(patterns)-1
glyph = {}
for char,bits in font.items():
    glyph[char]=add(['0'+format(row,'05b').replace('1','3')+'00' for row in bytes.fromhex(bits)]+['00000000'])
divider=add(['00000000']*3+['11111111']+['00000000']*4)
stripe=add(['11000011','11000011','00000000','00000000']*2)
side=add(['00000120','00000120','00001200','00001200','00012000','00012000','00120000','00120000'])
star=add(['00000000']*3+['00010000','00121000','00010000']+['00000000']*2)
dot=add(['00000000']*4+['01000000']+['00000000']*3)
# Object halves are contiguous 8x16 tile pairs. The right half is mirrored in hardware.
if len(patterns)%2: add(['00000000']*8)
def sprite(half):
    rows=half.split()
    assert len(rows)==16 and all(len(s)==8 for s in rows)
    return add(rows[:8]),add(rows[8:])
ship,_=sprite('''
00000003 00000023 00000023 00000233
00000231 00002231 03002311 03023311
03233311 23332111 33221333 32001222
20000323 00000032 00000012 00000001
''')
hazard,_=sprite('''
00000000 00003000 00003300 00023300
00023320 03023320 03023322 03233323
03233333 23331111 33311331 22111331
02111111 02223333 00122222 00000000
''')
gem,_=sprite('''
00000000 00000003 00000033 00000332
00003322 00033222 00332223 03322233
03322233 00232223 00023222 00002322
00000232 00000023 00000002 00000000
''')
screen=bytearray(32*18)
def text(x,y,s):
    screen[y*32+x:y*32+x+len(s)]=bytes(glyph[ch] for ch in s)
for y in range(18):
    for x in range(20):
        if y in (2,17): val=divider
        elif y>=3 and x in (2,17): val=side
        elif y>=3 and x in (7,12): val=stripe
        elif y>=3 and (x*19+y*7)%17==0: val=star
        elif y>=3 and (x*11+y*3)%13==0: val=dot
        else:continue
        screen[y*32+x]=val
text(11,1,'SCORE 00')
text(6,9,'PRESS A ')
waves=[1,2,0,2,1,0,1,2,1,2,0,1,0,2,0,1,2,0,1,2,1,0,2,1,0,1,2,0,2,1,0,1]
colors=['050819','19325e','4a8dcc','a6fff2', # BG
        '000000','2858a5','2ed4fc','faffff', # rocket
        '000000','953344','f83e5c','ff9160', # hazards
        '000000','a36525','ffc546','fffcd7'] # pickup
# Additional letters are appended only when a remix needs them. This keeps
# the tile numbers, payload and save IDs of both Pulse editions stable.
extra_font = {
    'B':'1e11111e11111e', 'F':'1f10101e101010', 'G':'0f10101711110f',
    'I':'0e04040404040e', 'J':'0702020212120c', 'K':'11121418141211',
    'M':'111b1515111111', 'N':'11191513111111', 'Q':'0e11111115120d',
    'V':'11111111110a04', 'W':'11111115151b11', 'X':'11110a040a1111',
    'Z':'1f01020408101f'
}


def build(cgb, *, title='PULSE', course=waves, ink=colors):
    if not (1 <= len(title) <= 9 and title.isascii() and title.isalnum() and title == title.upper()):
        raise ValueError('Use 1–9 uppercase letters or digits')
    if len(course) != 32 or any(lane not in (0, 1, 2) for lane in course):
        raise ValueError('Use exactly 32 lanes numbered 0 through 2')
    if len(ink) != 16 or any(len(c) != 6 or any(n not in '0123456789abcdefABCDEF' for n in c) for c in ink):
        raise ValueError('Use 16 six-digit RGB colors')
    palette = b''.join(struct.pack('<H', sum((int(col[i:i+2], 16) >> 3) << (5 * (i//2))
                                             for i in (0, 2, 4))) for col in ink)
    tiles = patterns.copy()
    letters = glyph.copy()
    board = screen.copy()
    for x, ch in enumerate(title, 1):
        if ch not in letters:
            letters[ch] = len(tiles)
            tiles.append(tile(['0' + format(b, '05b').replace('1', '3') + '00'
                               for b in bytes.fromhex(extra_font[ch])] + ['00000000']))
        board[32+x] = letters[ch]


    # Minimal LR35902 assembler for the instructions used here.
    rom=bytearray(32768)
    rom[0x100:0x104]=bytes([0,0xc3,0x50,1])
    name=title.encode('ascii')+(b' COLOR' if cgb else b'')
    rom[0x134:0x134+len(name)]=name
    rom[0x143]=0xc0 if cgb else 0
    rom[0x14a]=1
    code=bytearray()
    labels={}
    patches=[]
    def emit(*args):code.extend(args)
    def word(v):emit(v&255,v>>8)
    def label(name):labels[name]=0x150+len(code)
    def ref(name,opcode=0xc3):
        emit(opcode)
        patches.append((len(code),name))
        word(0)
    def call(name):ref(name,0xcd)
    def hl(v):emit(0x21);word(v)
    def a(v):emit(0x3e,v)
    def io(port,v):a(v);emit(0xe0,port)
    def load(v):emit(0xfa,v,0xc0)
    def save(v):emit(0xea,v,0xc0)
    def setv(v,n):a(n);save(v)
    def copy(ptr,start,count):
        ref(ptr,0x11);hl(start);emit(0x01);word(count);call('copy')
    def msg(s):
        hl(0x9800+9*32+6)
        for ch in s.ljust(8):a(glyph[ch]);emit(0x22)
    def sound(lo,hi,vol):
        io(0x16,0x80);io(0x17,vol);io(0x18,lo);io(0x19,0x80+hi)
    MODE,LANE,Y,ONES,TENS,SEQ,LAST,EDGE,SAFE,SPEED=range(10)
    emit(0xf3,0x31,0xfe,0xff) # DI, SP
    emit(0xf0,0x40,0xe6,0x80);ref('off',0xca)
    label('vblank');emit(0xf0,0x44,0xfe,144);ref('vblank',0xda)
    label('off');io(0x40,0)
    hl(0xfe00);emit(0x06,160,0xaf)
    label('clear');emit(0x22,0x05);ref('clear',0xc2)
    copy('patterns',0x8000,len(tiles)*16)
    copy('screen',0x9800,len(board))
    for p in (0x47,0x48,0x49):io(p,0x1b)
    if cgb:
        ref('colors',0x21)
        for port,count in [(0x68,8),(0x6a,24)]:
            io(port,128)
            for i in range(count):emit(0x2a,0xe0,port+1)
    io(0x26,0);io(0x26,0x80);io(0x24,0x77);io(0x25,0x22)
    for v in range(10):setv(v,course[0] if v==SAFE else int(v in (LANE,SPEED)))
    setv(Y,58);io(0x40,0x97) # BG + 8x16 OBJ
    label('loop')
    # Sample both joypad rows with a settling delay. Active edges only.
    io(0,0x20);emit(0xf0,0,0xf0,0,0xf0,0,0x2f,0xe6,3,0x47)
    io(0,0x10);emit(0xf0,0,0xf0,0,0xf0,0,0x2f,0xe6,9,0xcb,0x37,0xb0,0x47)
    load(LAST);emit(0x2f,0xa0);save(EDGE);emit(0x78);save(LAST);io(0,0x30)
    label('visible');emit(0xf0,0x44,0xfe,144);ref('visible',0xd2)
    label('wait');emit(0xf0,0x44,0xfe,144);ref('wait',0xc2)
    load(MODE);emit(0xfe,1);ref('playing',0xca)
    load(EDGE);emit(0xe6,0x90);ref('paint',0xca)
    for v in (LANE,SAFE,SPEED,MODE):setv(v,course[0] if v==SAFE else 1)
    for v in (ONES,TENS,SEQ):setv(v,0)
    setv(Y,40);msg('');sound(0x83,6,0xb2);ref('paint')
    label('playing')
    load(EDGE);emit(0xe6,2);ref('right',0xca)
    load(LANE);emit(0xb7);ref('right',0xca)
    emit(0x3d);save(LANE)
    label('right')
    load(EDGE);emit(0xe6,1);ref('advance',0xca)
    load(LANE);emit(0xfe,2);ref('advance',0xca)
    emit(0x3c);save(LANE)
    label('advance')
    load(SPEED);emit(0x47);load(Y);emit(0x80);save(Y)
    emit(0xfe,80);ref('check',0xc2)
    sound(0x00,5,0x41)
    label('check')
    load(Y);emit(0xfe,120);ref('paint',0xda)
    load(LANE);emit(0x47);load(SAFE);emit(0xb8);ref('win',0xca)
    setv(MODE,2);msg('A RETRY');sound(0x80,2,0xf4);ref('paint')
    label('win')
    setv(Y,40);sound(0xc1,7,0xb2)
    load(SEQ);emit(0x3c,0xe6,31);save(SEQ);emit(0x5f,0x16,0);ref('waves',0x21);emit(0x19,0x7e);save(SAFE)
    load(ONES);emit(0x3c,0xfe,10);ref('carry',0xca)
    save(ONES);emit(0xfe,4);ref('paint',0xc2)
    load(TENS);emit(0xb7);ref('paint',0xc2)
    setv(SPEED,2);ref('paint')
    label('carry');setv(ONES,0);setv(SPEED,3)
    load(TENS);emit(0x3c,0xfe,10);ref('keep',0xc2);emit(0xaf)
    label('keep');save(TENS)
    label('paint')
    hl(0x9831)
    for v in (TENS,ONES):load(v);emit(0xc6,glyph['0'],0x22)
    # Write the eight active objects while the LCD is in VBlank.
    hl(0xfe00)
    for j in range(3):
        load(SAFE);emit(0xfe,j);ref('bad%d'%j,0xc2)
        emit(0x06,gem,0x0e,2);ref('obj%d'%j)
        label('bad%d'%j);emit(0x06,hazard,0x0e,1)
        label('obj%d'%j)
        for half in [0,1]:
            load(Y);emit(0x22);a(40+j*40+8*half);emit(0x22,0x78,0x22,0x79,0xf6,32*half,0x22)
    load(LANE);emit(0x47,0x87,0x87,0x80,0x87,0x87,0x87,0xc6,40,0x47)
    for half in [0,1]:
        a(136);emit(0x22,0x78,0xc6,8*half,0x22);a(ship);emit(0x22);a(32*half);emit(0x22)
    ref('loop')
    label('copy');emit(0x1a,0x13,0x22,0x0b,0x78,0xb1);ref('copy',0xc2);emit(0xc9)
    label('patterns');code.extend(b''.join(tiles))
    label('screen');code.extend(board)
    label('colors');code.extend(palette)
    label('waves');code.extend(course)
    for offset,name in patches:struct.pack_into('<H',code,offset,labels[name])
    rom[0x150:0x150+len(code)]=code
    rom[0x14d]=(-sum(rom[0x134:0x14d])-25)&255
    struct.pack_into('>H',rom,0x14e,sum(rom)&65535)
    return rom

if __name__=='__main__':
    for ext,cgb in [('gb',False),('gbc',True)]:
        Path(__file__).with_name('Pulse.'+ext).write_bytes(build(cgb))
