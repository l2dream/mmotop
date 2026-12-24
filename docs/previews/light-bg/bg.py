import numpy as np, math, random, sys
from PIL import Image, ImageDraw
W,H=1920,1080
Y,X=np.mgrid[0:H,0:W].astype(np.float32)
def hx(h): return np.array([int(h[i:i+2],16) for i in(1,3,5)],np.float32)
def base(b='#d5d9d9',a='#bccddb',c='#e6d6bb',d='#cbd3d4'):
    im=np.ones((H,W,3),np.float32)*hx(b)
    for col,cx,cy,rx,ry in((d,.45,1.05,.8,.6),(c,.95,.35,.6,.8),(a,.08,.1,.6,.75)):
        r=np.sqrt(((X/W-cx)/rx)**2+((Y/H-cy)/ry)**2);t=np.clip(1-r/.8,0,1)[...,None];t=t*t*(3-2*t);im=im*(1-t)+hx(col)*t
    return im
def noise(seed,s):
    g=np.random.RandomState(seed).rand(int(H/s)+4,int(W/s)+4).astype(np.float32)
    def f(x,y):
        x=np.clip(x/s+1,0,g.shape[1]-2.001);y=np.clip(y/s+1,0,g.shape[0]-2.001);i=x.astype(int);j=y.astype(int);u=x-i;v=y-j;u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10)
        return (g[j,i]*(1-u)+g[j,i+1]*u)*(1-v)+(g[j+1,i]*(1-u)+g[j+1,i+1]*u)*v
    return f
def fbm(seed,s,n=4):
    fs=[(noise(seed+k,s/2**k),.5**k) for k in range(n)];t=sum(w for _,w in fs)
    return lambda x,y:sum(f(x,y)*w for f,w in fs)/t
def line(f,L,w):
    gy,gx=np.gradient(f);return np.clip(w-np.abs(f-L)/(np.hypot(gx,gy)+1e-6),0,1)
def ink(im,m,col,o): m=(np.clip(m,0,1)*o)[...,None];return im*(1-m)+hx(col)*m
def save(n,im): Image.fromarray(np.clip(im,0,255).astype(np.uint8)).save(f'bgs/{n}.png')
S=2
def canvas(): i=Image.new('L',(W*S,H*S));return i,ImageDraw.Draw(i)
def mask(i): return np.asarray(i.resize((W,H),Image.LANCZOS),np.float32)/255
BL,SA='#4f6a82','#8f6f40'
def astro(d,cx,cy,R,seed):
    r=random.Random(seed);P=lambda a,q:((cx+math.cos(a)*q)*S,(cy+math.sin(a)*q)*S)
    def ring(q,w=1): d.ellipse([(cx-q)*S,(cy-q)*S,(cx+q)*S,(cy+q)*S],outline=255,width=int(w*S))
    for q,w in((1,2),(.965,1),(.86,1),(.84,1.6),(.62,1),(.6,1),(.34,1.6),(.32,1)): ring(R*q,w)
    for k in range(180):
        a=k*math.pi/90;d.line([P(a,R*(.965)),P(a,R*(.93 if k%5 else .90))],fill=255,width=S)
    for k in range(24):  # runes
        a=(k+.5)*math.pi/12;c=R*.73;h=R*.05
        def Q(u,v): return ((cx+math.cos(a)*(c+v*h)-math.sin(a)*u*h)*S,(cy+math.sin(a)*(c+v*h)+math.cos(a)*u*h)*S)
        d.line([Q(-.3,-1),Q(-.3,1)],fill=255,width=int(1.6*S))
        for _ in range(2):
            y=r.choice([-1,-.4,.2,1]);d.line([Q(-.3,y),Q(.5,y+r.choice([-.6,.6]))],fill=255,width=int(1.6*S))
    for n,st,q in((12,5,.6),(8,3,.32)):
        p=[P(2*math.pi*k*st/n-.3,R*q) for k in range(n+1)];d.line(p,fill=255,width=S)
    for off in(.3,1.5): # eccentric orbit
        q=R*.42;ox,oy=cx+math.cos(off)*R*.2,cy+math.sin(off)*R*.2;d.ellipse([(ox-q)*S,(oy-q)*S,(ox+q)*S,(oy+q)*S],outline=255,width=S)
def v15():
    im=base()
    for cx,cy,R,c,s in((1640,230,640,SA,1),(170,930,560,BL,2)):
        i,d=canvas();astro(d,cx,cy,R,s);im=ink(im,mask(i),c,.34)
    save(15,im)
def star(d,x,y,r):
    p=[]
    for k in range(8):
        q=r if k%2==0 else r*.2;a=k*math.pi/4;p.append(((x+math.cos(a)*q)*S,(y+math.sin(a)*q)*S))
    d.polygon(p,fill=255)
def v16():
    im=base('#d3d8dc','#b3c5d8','#e4d5bd','#c4ced6');r=random.Random(12);i,d=canvas()
    for q in range(200,2300,190): d.arc([(960-q)*S,(1500-q)*S,(960+q)*S,(1500+q)*S],180,360,fill=110,width=S)
    for k in range(0,181,12):
        a=math.pi+math.radians(k);d.line([(960*S,1500*S),((960+2300*math.cos(a))*S,(1500+2300*math.sin(a))*S)],fill=80,width=S)
    # constellations: weapon shapes, large
    C=[[(0,0),(60,70),(120,140),(180,210),(240,280)],[(150,250),(210,190)],[(180,210),(215,262)]]
    def shape(ps,ox,oy,s,rot):
        f=lambda p:(ox+s*(p[0]*math.cos(rot)-p[1]*math.sin(rot)),oy+s*(p[0]*math.sin(rot)+p[1]*math.cos(rot)))
        for l in ps:
            q=[f(p) for p in l]
            d.line([(a*S,b*S) for a,b in q],fill=190,width=int(1.3*S))
            for n,(a,b) in enumerate(q): star(d,a,b,13 if n%3==0 else 8)
    sword=[[(0,0),(8,120),(14,240),(18,310)],[(-50,300),(18,310),(86,300)],[(18,310),(20,390)]]
    bow=[[(0,0),(90,60),(130,160),(90,260),(0,320)],[(0,0),(0,320)],[(-70,160),(0,160),(130,160),(190,160)]]
    drag=[[(0,120),(70,60),(150,90),(220,40),(300,70),(360,20)],[(150,90),(120,-40),(230,-90),(220,40)],[(300,70),(330,140),(400,170)]]
    crown=[[(0,0),(30,110),(210,110),(240,0),(170,60),(120,-30),(70,60),(0,0)]]
    shape(sword,60,240,1.2,.12);shape(bow,1690,180,1,.1);shape(drag,1500,840,1,-.1);shape(crown,60,890,1,-.12);shape(drag,760,60,.8,.1);shape(sword,980,520,1,.5)
    for _ in range(70): star(d,r.uniform(0,W),r.uniform(0,H),r.uniform(3,7))
    save(16,ink(im,mask(i),'#3f5974',.42))
def v17():
    im=base();
    for cc,off,sd in((BL,250,0),(SA,760,2.2)):
        i,d=canvas()
        for k in range(64):
            t=k/63;p=[]
            for x in range(-20,W+40,12):
                u=x/W*math.pi*2
                y=off+190*math.sin(u*.8+sd)+(t-.5)*(300*math.sin(u*.9+sd+1.1)+70)+55*math.sin(u*1.7+t*2.2+sd)
                p.append((x*S,y*S))
            d.line(p,fill=int(120+135*abs(math.sin(t*math.pi))),width=S)
        im=ink(im,mask(i),cc,.42)
    save(17,im)
def v18():
    r=random.Random(5);im=base();s=230;pts={}
    for j in range(-1,8):
        for i in range(-1,11): pts[i,j]=(i*s+(j%2)*s/2+r.uniform(-75,75),j*s*.87+r.uniform(-65,65))
    sh=Image.new('L',(W*S,H*S),128);d=ImageDraw.Draw(sh);ln,e=canvas()
    for j in range(-1,7):
        for i in range(-1,10):
            o=j%2;a,b=pts[i,j],pts[i+1,j];c,q=pts[i,j+1],pts[i+1,j+1]
            for t in(((a,b,q),(a,q,c)) if o else ((a,b,c),(b,q,c))):
                t=[(x*S,y*S) for x,y in t];d.polygon(t,fill=int(r.gauss(128,34)));e.line(t+[t[0]],fill=255,width=int(1.2*S))
    m=(np.asarray(sh.resize((W,H),Image.LANCZOS),np.float32)-128)[...,None]
    save(18,ink(im+m*.42,mask(ln),'#ffffff',.55))
def v19():
    a=fbm(3,760,1)(X,Y);b=fbm(20,680,1)(X,Y)
    u=X*.55+Y*.85+(a-.5)*1500;v=u+(b-.5)*700;n=.5+.5*np.sin(v/250)
    im=np.zeros((H,W,3),np.float32);st=[(0,'#b9cad7'),(.35,'#cbd4d8'),(.6,'#dad9d0'),(1,'#e4d7bf')]
    for c in range(3): im[...,c]=np.interp(n,[q for q,_ in st],[hx(h)[c] for _,h in st])
    for k in range(-6,16):
        im=ink(im,line(v/250,k*1.25+.2,1.7),'#a07f45',.55);im=ink(im,line(v/250,k*1.25+.34,1.1),'#a07f45',.28)
    save(19,im)
def v20():
    im=base('#ddd5c2','#cfd6d2','#e6d6b6','#d6cbb2');f=fbm(77,430,6);n=f(X,Y);n=(n-n.min())/(n.max()-n.min());c=.54
    land=np.clip((n-c)*60,0,1);im=ink(im,1-land,'#a9bfc6',.42);im=ink(im,line(n,c,2.2),'#5b4526',.75)
    sm=fbm(77,430,3)(X,Y);sm=(sm-sm.min())/(sm.max()-sm.min())
    for k in range(1,5): im=ink(im,line(n,c-.012*k,1.2)*(n<c),'#5b7480',.42/k**.5)
    i,d=canvas();r=random.Random(3)
    for cx,cy in((1660,860),):
        for k in range(32):
            a=k*math.pi/16;d.line([(cx*S,cy*S),((cx+2400*math.cos(a))*S,(cy+2400*math.sin(a))*S)],fill=70,width=S)
        for q in(120,112,70): d.ellipse([(cx-q)*S,(cy-q)*S,(cx+q)*S,(cy+q)*S],outline=255,width=int(1.4*S))
        for k in range(16):
            a=k*math.pi/8;q=165 if k%4==0 else 112 if k%2==0 else 70;w=.2
            t=(cx+q*math.cos(a),cy+q*math.sin(a));l=(cx+26*math.cos(a+w*2),cy+26*math.sin(a+w*2));m=(cx+26*math.cos(a-w*2),cy+26*math.sin(a-w*2))
            d.polygon([(x*S,y*S) for x,y in((cx,cy),l,t)],fill=255);d.line([(x*S,y*S) for x,y in((cx,cy),m,t)],fill=255,width=S)
    p=[(90,980),(210,820),(150,600),(330,430),(700,350),(1050,120),(1500,90),(1800,330)]
    for (a,b),(e,g) in zip(p,p[1:]):
        L=math.hypot(e-a,g-b)
        for t in np.arange(0,L,26): d.line([((a+(e-a)*t/L)*S,(b+(g-b)*t/L)*S),((a+(e-a)*(t+14)/L)*S,(b+(g-b)*(t+14)/L)*S)],fill=220,width=2*S)
    x,y=p[-1];[d.line([((x-14*s)*S,(y-14)*S),((x+14*s)*S,(y+14)*S)],fill=255,width=4*S) for s in(1,-1)]
    save(20,ink(im,mask(i),'#5b4526',.5))
def v21():
    im=base()
    for cx,cy,R,cc,k,n in((1690,300,560,SA,9,34),(200,860,520,BL,7,34)):
        i,d=canvas()
        for m in range(n):
            t=m/n;p=[]
            for a in np.linspace(0,2*math.pi,721):
                q=R*(.62+.30*math.sin(k*a+t*2*math.pi)*(.55+.45*math.sin(2*k*a)))*(1 if m%2 else .92)
                p.append(((cx+q*math.cos(a))*S,(cy+q*math.sin(a))*S))
            d.line(p,fill=200,width=S)
        im=ink(im,mask(i),cc,.36)
    save(21,im)
def v22():
    im=base();f=fbm(9,620,2)(X,Y);A=f*math.pi*4.2;r=random.Random(8);occ=np.zeros((H//9+2,W//9+2),bool)
    ia,da=canvas();ib,db=canvas()
    for _ in range(5200):
        x,y=r.uniform(0,W),r.uniform(0,H);p=[];own=set()
        for _ in range(r.randint(40,110)):
            if not(0<=x<W and 0<=y<H):break
            c=(int(y//9),int(x//9))
            if occ[c] and c not in own:break
            own.add(c);p.append((x*S,y*S));a=A[int(y),int(x)];x+=math.cos(a)*5;y+=math.sin(a)*5
        if len(p)>12:
            for c in own:occ[c]=True
            (da if r.random()<.62 else db).line(p,fill=255,width=int(r.choice([1.4,2.2,3.2])*S),joint='curve')
    im=ink(im,mask(ia),'#7c97ab',.42);im=ink(im,mask(ib),'#b8924f',.42);save(22,im)
globals()['v'+sys.argv[1]]()
