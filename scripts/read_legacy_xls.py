"""Minimal reader for the one legacy .xls the Office of Economic Adviser publishes (BIFF8 in an OLE2 container)."""
import struct
def ole_stream(b,name='Workbook'):
    ss=1<<struct.unpack_from('<H',b,30)[0]; nfat=struct.unpack_from('<I',b,44)[0]; dirs=struct.unpack_from('<I',b,48)[0]
    dif=list(struct.unpack_from('<109I',b,76)); nx,nd=struct.unpack_from('<II',b,68)
    sec=lambda i:b[(i+1)*ss:(i+2)*ss]
    while nd and nx<0xFFFFFFFC:
        x=struct.unpack(f'<{ss//4}I',sec(nx)); dif+=x[:-1]; nx=x[-1]; nd-=1
    fat=[]
    for i in [d for d in dif if d<0xFFFFFFFC][:nfat]: fat+=struct.unpack(f'<{ss//4}I',sec(i))
    def chain(i):
        o=[]
        while i<0xFFFFFFFC: o.append(sec(i)); i=fat[i]
        return b''.join(o)
    d=chain(dirs)
    for k in range(0,len(d),128):
        n=struct.unpack_from('<H',d,k+64)[0]; nm=d[k:k+max(0,n-2)].decode('utf-16le','ignore')
        if nm in(name,'Book'): return chain(struct.unpack_from('<I',d,k+116)[0])[:struct.unpack_from('<I',d,k+120)[0]]
def rk(v):
    x=struct.unpack('<d',b'\0\0\0\0'+struct.pack('<I',v&0xFFFFFFFC))[0] if not v&2 else float(struct.unpack('<i',struct.pack('<I',v))[0]>>2)
    return x/100 if v&1 else x
def sst(chunks):
    out=[]; ci=0; p=8; total=struct.unpack_from('<I',chunks[0],4)[0]
    def need():
        nonlocal ci,p
        if p>=len(chunks[ci]): ci+=1; p=0
    for _ in range(total):
        need(); c=chunks[ci]; n,f=struct.unpack_from('<HB',c,p); p+=3; rt=ext=0
        if f&8: rt=struct.unpack_from('<H',c,p)[0]; p+=2
        if f&4: ext=struct.unpack_from('<I',c,p)[0]; p+=4
        s='';wide=f&1
        while n:
            c=chunks[ci]; w=2 if wide else 1; k=min(n,(len(c)-p)//w)
            s+=c[p:p+k*w].decode('utf-16le' if wide else 'latin1'); p+=k*w; n-=k
            if n: ci+=1; wide=chunks[ci][0]&1; p=1
        skip=rt*4+ext
        while skip:
            k=min(skip,len(chunks[ci])-p); p+=k; skip-=k
            if skip: ci+=1; p=0
        out.append(s)
    return out
def rows(path):
    w=ole_stream(open(path,'rb').read()); p=0; S=[]; cells={}; sheet=-1; buf=None
    while p+4<=len(w):
        t,n=struct.unpack_from('<HH',w,p); d=w[p+4:p+4+n]; p+=4+n
        if t==0xFC: buf=[d]; continue
        if t==0x3C and buf is not None: buf.append(d); continue
        if buf is not None: S=sst(buf); buf=None
        if t==0x809: sheet+=1
        if sheet!=1: continue
        if t==0xFD: r,c,_,i=struct.unpack('<HHHI',d); cells[r,c]=S[i]
        elif t==0x203: r,c,_,v=struct.unpack('<HHHd',d); cells[r,c]=v
        elif t==0x27E: r,c,_,v=struct.unpack('<HHHI',d); cells[r,c]=rk(v)
        elif t==0xBD:
            r,c0=struct.unpack_from('<HH',d)
            for j in range((n-6)//6): cells[r,c0+j]=rk(struct.unpack_from('<I',d,4+6*j+2)[0])
        elif t==0x6 and len(d)>=14: r,c,_=struct.unpack_from('<HHH',d); cells[r,c]=struct.unpack_from('<d',d,6)[0]
    R=max(k[0] for k in cells)+1; C=max(k[1] for k in cells)+1
    return [[cells.get((r,c),'') for c in range(C)] for r in range(R)]
