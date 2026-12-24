import sys; _a=sys.argv; sys.argv=['x','none']
src=open('bg.py').read().replace("globals()['v'+sys.argv[1]]()","")
exec(src); sys.argv=_a
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter as gf, zoom
INK,OCH,DEEP='#3d566d','#a98146','#2b3a48'
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def path(pts,n=900):
    from scipy.interpolate import CubicSpline
    p=np.array(pts,float);t=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];c=CubicSpline(t/t[-1],p);return c(np.linspace(0,1,n))
def brush(P,wf,dry=(.1,.9),seed=1,bl=42,rough=.12):
    """dry-brush stroke along P; wf(t) half width; dry = threshold at start/end"""
    n=len(P);q=np.stack([X[::2,::2].ravel(),Y[::2,::2].ravel()],1);D,I=cKDTree(P).query(q,workers=2)
    T=np.gradient(P,axis=0);T/=np.hypot(*T.T)[:,None];v=q-P[I];side=T[I,0]*v[:,1]-T[I,1]*v[:,0]
    end=np.abs((v*T[I]).sum(1))
    t=I/(n-1);w=np.maximum(wf(t),.01);u=side/w;L=np.hypot(*np.diff(P,axis=0).T).sum()
    r=np.random.RandomState(seed);k=r.rand(3,400);g1=lambda a,x:np.interp(x,np.arange(400),a)
    # bristles: fine noise across, slowly drifting along
    fine=noise(seed+5,1.0) if False else None
    A=r.rand(260,60).astype(np.float32);A=gf(A,(.7,1.1));A=(A-A.mean())/A.std()*.22+.5
    from scipy.ndimage import map_coordinates as mc
    tex=mc(A,[(u+1.2)*bl*2+4,t*L/70+2],order=1,mode='wrap')
    B=gf(r.rand(60,60).astype(np.float32),1.2);B=(B-B.mean())/B.std()*.2+.5
    big=mc(B,[(u+1.2)*6+3,t*L/160+2],order=1,mode='wrap')
    d=dry[0]+(dry[1]-dry[0])*t**1.4
    edge=1-ss(.86-rough,1.0,np.abs(u)+(tex-.5)*rough*2.2)
    m=edge*ss(d-.16,d+.16,tex*.65+big*.35+.12)*(.72+.4*big)*(end<np.maximum(5,w*.12*(tex*2)))
    m=m.reshape(H//2,W//2).astype(np.float32);m=np.clip(zoom(m,2,order=1),0,1);return gf(m,.6)
def splat(drops,seed=1):
    i,d=canvas();r=random.Random(seed)
    for x,y,q,ang,el in drops:
        ph=[r.uniform(0,6.28) for _ in range(3)]
        C,Z=math.cos(ang),math.sin(ang);F=lambda u,v:((x+u*C-v*Z)*S,(y+u*Z+v*C)*S)
        p=[]
        for k in range(60):
            a=k*math.pi/30;z=q*(1+.05*math.sin(2*a+ph[0])+.04*math.sin(3*a+ph[1])+.03*math.sin(7*a+ph[2]));p.append(F(z*1.12*math.cos(a),z*math.sin(a)))
        d.polygon(p,fill=255)
        if el>1.5 or q>13: # thin tail left by the flick, and a bead or two ahead
            l=q*(el+1.2);c=r.uniform(-.12,.12)*l;t=[k/20 for k in range(21)]
            w=lambda t:q*.62*(1-t)**2.2+.5
            d.polygon([F(-q*.5-l*k,c*k*k+w(k)) for k in t]+[F(-q*.5-l*k,c*k*k-w(k)) for k in t[::-1]],fill=255)
            for _ in range(2 if q>13 else 1):
                u=q*r.uniform(1.7,3.4);b=q*r.uniform(.1,.24);v=r.uniform(-.5,.5)*q;(a1,b1)=F(u,v);d.ellipse([a1-b*S,b1-b*S,a1+b*S,b1+b*S],fill=255)
    return gf(mask(i),.6)
def fling(x,y,ang,L,n,seed,spread=.16,big=20):
    r=random.Random(seed);o=[]
    for k in range(n):
        t=r.random()**.75;a=ang+r.gauss(0,spread);q=max(1.6,big*(r.random()**3.2)*(1.15-t*.7))
        o.append((x+math.cos(a)*L*t,y+math.sin(a)*L*t,q,a,1+r.random()*2.4*(q<big*.55)))
    return o
def wash(seed,cx,cy,rx,ry,am=.5):
    f=fbm(seed,300,5);g=fbm(seed+9,120,4);dx=(f(X,Y)-.5)*2;d=np.hypot((X-cx)/rx,(Y-cy)/ry)+dx*am*1.6+(g(X,Y)-.5)*.14
    body=1-ss(.93,1.0,d);rim=np.exp(-((d-.93)/.035)**2);p=g(X,Y);return body*(.42+.5*p+.25*ss(.3,1,d))+rim*.22*body
def paper(im,k=5): return im+(gf(np.random.RandomState(1).randn(H,W),.8)[...,None]*k).astype(np.float32)
def v21():
    im=base();a=np.linspace(-2.2,-2.2+2*math.pi*.93,1200)
    P=np.stack([1590+470*np.cos(a)*(1+.03*np.sin(a)),560+455*np.sin(a)],1)
    m=brush(P,lambda t:20+62*np.sin(np.clip(t*1.15+.12,0,1)*math.pi)**.7,(.12,.78),3,40);im=ink(im,m,INK,.5)
    im=ink(im,splat(fling(1330,150,-2.5,330,16,4,.3,13)+fling(1750,1010,.5,300,12,8,.3,11)),INK,.42)
    a=np.linspace(.4,.4+2*math.pi*.8,900);P=np.stack([90+190*np.cos(a),860+185*np.sin(a)],1)
    im=ink(im,brush(P,lambda t:10+26*np.sin(np.clip(t+.1,0,1)*math.pi)**.7,(.15,.8),9,26),OCH,.42);save(21,paper(im))
def v22():
    im=base()
    im=ink(im,brush(path([(-60,1000),(60,820),(190,560),(330,250)],500),lambda t:52*(1-t)**.8+3,(.2,.95),41,30,.25),INK,.42)
    im=ink(im,brush(path([(1990,120),(1840,330),(1730,600),(1650,900)],500),lambda t:58*(1-t)**.8+3,(.2,.95),43,30,.25),OCH,.46)
    im=ink(im,splat(fling(20,900,-1.1,1000,46,5,.15,24),1),INK,.44)
    im=ink(im,splat(fling(1920,180,2.05,950,46,12,.15,24),2),OCH,.5)
    im=ink(im,splat(fling(1980,1100,-2.3,460,14,21,.2,13),3),INK,.36);save(22,paper(im))
def v23():
    im=base()
    S1=[(-80,330),(300,190),(800,330),(1300,250),(2010,60)];S2=[(-60,1010),(500,860),(1100,980),(1600,800),(2000,880)]
    im=ink(im,brush(path(S1),lambda t:115-35*t,(.18,.72),7,60,.2),'#7f9db3',.55)
    im=ink(im,brush(path(S2[::-1]),lambda t:135-45*t,(.18,.75),13,64,.2),'#c69f62',.5)
    im=ink(im,brush(path([(1500,560),(1700,470),(1990,520)]),lambda t:46-20*t,(.2,.75),17,34,.2),INK,.34);save(23,paper(im))
def v24():
    im=base('#dcdad2','#d3dadd','#e4d9c4','#d8dad4')
    for s,cx,cy,rx,ry,c,o in((3,120,190,430,360,'#7fa0b8',.62),(14,1800,860,460,400,'#cfa564',.6),(25,1720,120,360,250,'#8fb0b5',.5),(36,150,980,380,260,'#d3b27c',.5),(47,960,620,520,330,'#a9bccb',.4)): im=ink(im,wash(s,cx,cy,rx,ry),c,o)
    im=ink(im,splat(fling(330,420,.8,300,9,3,.4,12)+fling(1500,700,-2.4,260,8,6,.4,12)),'#6f90a8',.35);save(24,paper(im))
def v25():
    im=base('#d9dad6','#c3d0d9','#e6d9c0','#cfd4d3');d=np.hypot(X-1700,Y-270)+(fbm(5,60,3)(X,Y)-.5)*16
    sun=1-ss(150,158,d);im=ink(im,sun*(.75+.5*(fbm(8,150,3)(X,Y)-.5)),'#c8763f',.5)
    for k,(yb,c,o) in enumerate(((430,'#93a9b9',.4),(610,'#74909f',.42),(800,'#556f82',.44))):
        n=noise(50+k,330)(X,Y*0+50)*.62+noise(60+k,120)(X,Y*0+50)*.28+noise(70+k,34)(X,Y*0+20)*.1
        top=yb-(n-.45)*430;z=(Y-top);m=ss(-2,5,z)*np.exp(-np.clip(z,0,None)/150);m*=.7+.6*fbm(80+k,200,4)(X,Y);im=ink(im,m,c,o+.12)
    mist=fbm(91,500,3)(X,Y*2.4);im=ink(im,ss(.46,.66,mist),'#e3e3dd',.6)
    save(25,paper(im))
def v26():
    im=base('#d9dad6','#c3d0d9','#e6d9c0','#cfd4d3')
    a=np.linspace(0,2*math.pi*3.1,2200);q=np.linspace(8,150,2200);P=np.stack([1725+q*np.cos(a),300+q*np.sin(a)],1)
    im=ink(im,np.maximum(brush(P,lambda t:34+0*t,(.02,.5),51,20,.2),0),'#c06a38',.55)
    im=ink(im,brush(path([(-90,900),(260,985),(760,900),(1350,985),(2010,820)]),lambda t:20+70*np.sin(np.clip(t*.9+.08,0,1)*math.pi),(.16,.74),53,56,.2),INK,.46)
    im=ink(im,brush(path([(-60,300),(80,210),(190,330),(150,520)],500),lambda t:34*(1-t)+4,(.2,.85),57,26,.2),'#7f9db3',.55)
    im=ink(im,splat(fling(60,860,-.8,420,18,61,.35,14)+fling(1720,820,-.5,300,10,63,.35,11)),INK,.42);save(26,paper(im))
def v27():
    im=base()
    m=brush(path([(-90,1130),(330,800),(820,520),(1380,260),(2020,-60)]),lambda t:8+88*np.sin(np.clip(t*.92+.05,0,1)*math.pi)**1.1,(.2,.7),23,54,.2)
    im=ink(im,m,INK,.46)
    im=ink(im,brush(path([(1360,1130),(1600,900),(1800,640),(1990,300)]),lambda t:6+42*np.sin(np.clip(t*.95+.04,0,1)*math.pi),(.2,.72),29,34,.2),OCH,.46)
    im=ink(im,splat(fling(150,720,-1.1,520,20,31,.3,17)+fling(1500,240,.75,420,14,35,.3,14)),INK,.4)
    im=ink(im,splat(fling(1830,640,-.6,330,12,37,.4,13)),OCH,.42);save(27,paper(im))
def v28():
    im=base()
    def bam(x,w,sd,c,o,lean):
        nonlocal im
        y=1120;k=0;r=random.Random(sd)
        while y>-60:
            h=r.uniform(190,250);x2=x+lean*h
            im=ink(im,brush(np.stack([np.linspace(x,x2,200),np.linspace(y-7,y-h+7,200)],1),lambda t:w*(1+.16*np.abs(2*t-1)**4),(.1,.55),sd+k,24,.1),c,o)
            x,y=x2,y-h;k+=1
            if k in(2,3,4):
                for q in range(3):
                    s=r.choice([-1,1]) if x>200 and x<1750 else (1 if x<900 else -1);a=r.uniform(.15,.95);l=r.uniform(130,210)
                    e=[(x,y),(x+s*l*.5*math.cos(a),y+l*.42*math.sin(a)),(x+s*l*math.cos(a),y+l*math.sin(a)*1.1)]
                    im=ink(im,brush(path(e,200),lambda t:1+17*np.sin(np.clip(t**.7,0,1)*math.pi),(.05,.5),sd+30+q+k*4,14,.08),c,o)
    bam(95,24,3,INK,.42,.03);bam(1800,30,9,INK,.4,-.03);bam(1895,17,15,'#6f8b7a',.38,-.01);bam(205,13,21,'#6f8b7a',.34,.02);save(28,paper(im))
globals()['v'+sys.argv[1]]()
