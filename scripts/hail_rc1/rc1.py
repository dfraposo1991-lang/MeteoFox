"""Ensaio local, NumPy. Sem pedidos de rede."""
import numpy as np,json,base64,csv,os,sys
from pathlib import Path
from datetime import datetime,timedelta
def load(f): return json.loads(Path(f).read_text())
def crossing(z,t,q):
    # níveis já compactados, sem buracos internos
    above=t>q
    a=above[:-1]&~above[1:]&np.isfinite(t[1:])
    j=a.argmax(axis=0); i=np.arange(t.shape[1])
    with np.errstate(invalid='ignore',divide='ignore'):
        v=z[j,i]+(z[j+1,i]-z[j,i])*(t[j,i]-q)/(t[j,i]-t[j+1,i])
    return np.where(~above.any(0)&np.isfinite(t[0]),0,np.where((a.sum(0)==1)&above[0]&~(~above[:-1]&above[1:]).any(0),v,np.nan))
def wet(t,rh,p):
    def es(t):return 6.112*np.exp(17.67*t/(243.5+t))
    e=es(t)*rh/100
    l=t-60; h=t.copy()
    for _ in range(19):
        w=(l+h)/2
        positive=es(w)-0.00066*(1+.00115*w)*p*(t-w)>e
        h=np.where(positive,w,h);l=np.where(positive,l,w)
    return np.where(rh==100,t,(h+l)/2)
def grid(a,b,ids):
    n=a["frame"]["step"]
    f,r=a['frame'],b['frame']
    if not (a['run_utc']==b['run_utc'] and all(f[k]==r[k] for k in ('x','y','step','valid_utc'))): raise ValueError("Perfil ou validade incompatível")
    if not (f['step']==n and f['levels']==13 and f['profile_format']==1 and datetime.fromisoformat(f['valid_utc'])==datetime.fromisoformat(a['run_utc'])+timedelta(hours=n)): raise ValueError("Perfil ou validade incompatível")
    x,y=np.meshgrid(f['x'],f['y']);x=x.ravel();y=y.ravel()
    rain=np.array(r['rain'],float).ravel()
    code=np.frombuffer(base64.b64decode(f['profile']),'<u2').reshape(13,-1)&2047
    th=np.frombuffer(base64.b64decode(f['thermodynamics']),dtype=[('t','<i2'),('rh','u1')]).reshape(13,-1)
    require(code.shape==th.shape==(13,61181))
    code=code[:,ids];th=th[:,ids];rain=rain[ids]
    z=(code.astype(float)-1)*32*.3048;t=th['t']/10;rh=th['rh'].astype(float)
    ok=code>0
    if not (ok[0].all() and (np.diff(ok[1:].astype(int),axis=0)>=0).all() and ok[-1].all()): raise ValueError("Perfil ou validade incompatível")
    p=np.broadcast_to(np.array([0.,1000,925,850,700,600,500,400,300,250,200,150,100])[:,None],t.shape).copy()
    with np.errstate(divide='ignore',invalid='ignore'): lr=np.where(ok[4]&ok[6],(t[4]-t[6])*1000/(z[6]-z[4]),np.nan)
    order=np.argsort(~ok,axis=0,kind='stable')
    z,t,rh,p=[np.take_along_axis(np.where(ok,u,np.nan),order,0) for u in (z,t,rh,p)]
    p[0]=p[1]*np.exp(z[1]*9.80665/(287.05*(273.15+t[:2].mean(0))))
    if not (np.nanmin(np.diff(z,axis=0))>=0): raise ValueError("Perfil ou validade incompatível")
    tw=wet(t,rh,p);wb=crossing(z,tw,0)
    zero,lo,hi=[crossing(z,t,q) for q in (0,-10,-30)]
    if not (not np.any(wb>zero+1)): raise ValueError("Perfil ou validade incompatível")
    # Humidade média ponderada pela espessura na faixa térmica
    dz=np.maximum(0,np.minimum(z[1:],hi)-np.maximum(z[:-1],lo))
    humid=np.nansum(dz*(rh[1:]+rh[:-1])/2,axis=0)/np.where(hi>lo,hi-lo,np.nan)
    if not (np.nanmin(humid)>=0 and np.nanmax(humid)<100.01): raise ValueError("Perfil ou validade incompatível")
    return locals()

from fusao import carga
def theta(t,p,h):
 e=6.112*np.exp(17.67*t/(243.5+t))*np.clip(h,.01,100)/100
 r=.622*e/(p-e)
 T=t+273.15
 L=2840/(3.5*np.log(T)-np.log(e)-4.805)+55
 return T*(1000/p)**(.2854*(1-.28*r))*np.exp((3376/L-2.54)*r*(1+.81*r))
def calculate(g,K,R):
 T,P,H,Z=[g[x] for x in ('t','p','rh','z')]
 # Proxy de instabilidade potencial, sem estimar CAPE ou velocidade real
 source=np.max(np.where((P>=P[0]-300)&(Z<g['lo']),theta(T,P,H),-np.inf),axis=0)
 sat=theta(T,P,100)
 def at(q):
  j=((T[:-1]>q)&(T[1:]<=q)).argmax(0)
  i=np.arange(len(K))
  with np.errstate(invalid='ignore',divide='ignore'):
   return sat[j,i]+(sat[j+1,i]-sat[j,i])*(q-T[j,i])/(T[j+1,i]-T[j,i])
 delta=source-np.maximum(at(-10),at(-20))
 ok=np.isfinite(delta+g['lr']+g['humid'])&(g['hi']>g['lo'])&(g['lo']>0)
 def hr(temp):
  j=((T[:-1]>temp)&(T[1:]<=temp)).argmax(0)
  i=np.arange(len(K))
  with np.errstate(all='ignore'):return H[j,i]+(H[j+1,i]-H[j,i])*(T[j,i]-temp)/(T[j,i]-T[j+1,i])
 active=np.max([np.mean([hr(x) for x in range(a-4,a+1)],axis=0) for a in range(-10,-26,-1)],axis=0)
 j=np.flatnonzero(ok&(g["lr"]>=5.5)&(g["tw"][0]>1)&np.isfinite(g["wb"]))
 result=np.zeros(len(K))
 if not len(j):return result
 T,P,H,Z=[g[x][:,j] for x in ('t','p','rh','z')]
 src=np.max(np.where((P>=P[0]-300)&(Z<g['lo'][j]),theta(T,P,H),-np.inf),axis=0)
 z=np.linspace(g['lo'][j],g['hi'][j],61)
 def interp(x):return np.array([np.interp(zz,zz0[np.isfinite(xx)],xx[np.isfinite(xx)]) for zz,zz0,xx in zip(z.T,Z.T,x.T)]).T
 t,p=interp(T),interp(P)
 # Parcela saturada idealizada, sem arrastamento, sem correção virtual
 l=np.full_like(t,-80);h=np.full_like(t,15)
 for _ in range(22):
  m=(l+h)/2; low=theta(m,p,100)<src
  l=np.where(low,m,l);h=np.where(low,h,m)
 B=np.maximum(0,9.81*(m-t)/(273.15+t))
 E=np.sum((B[1:]+B[:-1])*.5*np.diff(z,axis=0),axis=0)
 def mix(T,P,H):
  e=6.112*np.exp(17.67*T/(243.5+T))*H/100
  return .622*e/(P-e)
 ix=np.argmax(np.where((P>=P[0]-300)&(Z<g['lo'][j]),theta(T,P,H),-np.inf),axis=0)
 r=mix(T,P,H)[ix,np.arange(len(j))]
 rho=p*100/(287*(t+273.15))
 cloud=np.maximum(0,r-mix(m,p,100))*rho
 cum=np.vstack([np.zeros(len(j)),np.cumsum((B[1:]+B[:-1])*.5*np.diff(z,axis=0),axis=0)])
 Q=carga({x:g[x][:,j] for x in ['t','z','rh']})
 # LFC aproximado: primeira flutuabilidade positiva saturada acima do LCL
 col=np.arange(len(j))
 start=Z[ix,col]
 ze=np.linspace(start,z[0],121)
 def below(v):return np.array([np.interp(zz,zz0[np.isfinite(xx)],xx[np.isfinite(xx)]) for zz,zz0,xx in zip(ze.T,Z.T,v.T)]).T
 pe,te,he=map(below,[P,T,H])
 dry=(T[ix,col]+273.15)*(pe/P[ix,col])**.2854-273.15
 sat=mix(dry,pe,100)<=r
 left=te-70;right=te+40
 for _ in range(22):
  mid=(left+right)/2
  mask=theta(mid,pe,100)<src
  left=np.where(mask,mid,left);right=np.where(mask,right,mid)
 def virtual(tc,q):return (tc+273.15)*(1+q/.622)/(1+q)
 env=virtual(te,mix(te,pe,he))
 be=9.81*(virtual(mid,mix(mid,pe,100))/env-1)
 pos=sat&(be>0)
 lfc=np.where(pos.any(0),ze[pos.argmax(0),col],np.nan)
 en=np.zeros(len(j))
 for ii in range(1,len(ze)):
  en=np.maximum(0,en+np.where(sat[ii-1]&sat[ii],(be[ii-1]+be[ii])*.5*(ze[ii]-ze[ii-1]),0))
 # Energetica com travagem em camadas de flutuabilidade negativa
 acc=9.81*(virtual(m,mix(m,p,100))/virtual(t,mix(t,p,interp(H)))-1)
 energy=en+np.vstack([np.zeros(len(j)),np.cumsum(.5*(acc[1:]+acc[:-1])*np.diff(z,axis=0),axis=0)])
 wb=g['wb'][j]-Z[0]
 vt=np.sqrt(4*9.81*700*np.where(wb<600,.002,.003)/(3*rho*.6))
 w=np.sqrt(2*np.maximum(energy,0))
 def depth(f):
  v=f*w-vt
  dz=np.diff(z,axis=0)
  dt=dz/np.maximum(.01,(v[1:]+v[:-1])/2)
  return (dz*(np.logical_and.accumulate(v>0,axis=0)[1:]&(dt.cumsum(0)<=900))).sum(0)
 sel=np.where(wb<1000,depth(.75)>=1000,(depth(.5)>=1500)&(.75*w[0]>=15))
 if not sel.any():return result
 i=j[sel]
 score=growth((z[-1]-z[0])[sel],en[sel],cum[:,sel],rho[:,sel],cloud[:,sel],m[:,sel],Q[sel])
 result[i]=score*(70+.2*K[i]+.1*R[i])*np.clip(active[i]/75,0,1)*(.8+.2*np.clip(delta[i]/2,0,1))
 if not np.isfinite(result).all():raise ValueError("Índice inválido")
 return result

def growth(height,en,cum,rho,cloud,temp,Q):
 # Amostragem determinística estratificada, 48 trajetórias por combinação
 k=np.arange(48)[:,None]
 seed=(1+.5*(k%4))*.001
 den=np.array([300,400,600,900])[(k//12)%4]
 f=.5+.25*(k%3)
 u=.1+.05*((k%4*2+k//12*3+k%3*5)%8)
 col=np.arange(len(Q))
 samples=[]
 critical=melt_limit(Q)
 for ice in (600,900):
  for limit in (30,40):
   water=cloud*np.where(temp<0,np.clip(1+temp/limit,0,1),0)
   x=np.zeros((48,len(Q)))
   D=x+seed
   values=[]
   for step in range(1,91):
    pos=x/height*60
    i=np.minimum(59,pos.astype(int))
    def val(a):return a[i,col]+(pos-i)*(a[i+1,col]-a[i,col])
    bulk=ice+(den-ice)*(seed/D)**3
    vt=np.sqrt(4*9.81*bulk*D/(3*val(rho)*.6))
    v=f*np.sqrt(2*(en+val(cum)))-vt
    moving=(v>0)&(x<height)
    D+=np.where(moving,10*.8*u*val(water)*vt/(2*ice),0)
    x=np.minimum(height,x+np.where(moving,10*v,0))
    if step%30==0:
     bulk=ice+(den-ice)*(seed/D)**3
     # Inversão da carga de fusão por classes de densidade
     density=np.rint(bulk/10)*10
     values.append((D>seed+1e-11)&(D>critical[(density/10).astype(int)-30,col]))
   samples.append(np.vstack(values))
 return .7*np.sqrt(np.mean(samples,axis=(0,1)))+.3*np.sqrt(np.all(samples,axis=0).mean(0))

def melt_limit(q):
 d=np.linspace(0,.1,5001)
 rho=np.arange(300,901,10)[:,None]
 v=np.sqrt(4*9.81*rho*d/(3*1.1*.6))
 nu=2+.6*np.sqrt(v*d/1.5e-5)*.71**(1/3)
 a=rho*334000*d*v/(2*nu)
 heat=np.cumsum((a[:,1:]+a[:,:-1])*.5*np.diff(d),axis=1)
 return np.array([np.interp(q,np.r_[0,h],d,right=np.inf) for h in heat])

def require(cond):
 if not cond: raise ValueError("Dados incompatíveis ou incompletos")

def generate(c,t,pairs):
 meta={k:c[k] for k in ('bounds','run_utc','runs','models','base_version')}
 require(all(t[k]==v for k,v in meta.items()) and c['bounds']==[-49,30,17,65])
 require(set(c['models'])=={'ifs','gfs','icon'} and t['icon_eu_run']==c['runs']['icon'] and t['icon_eu_run'])
 def index(obj):
  d={f['step']:f for f in obj['frames']}
  require(len(d)==len(obj['frames']))
  return d
 C,T=index(c),index(t)
 frames=[]
 for a,b in pairs:
  f,r=a['frame'],b['frame']
  require(a['run_utc']==b['run_utc']==c['runs']['ifs'] and all(f[k]==r[k] for k in ('x','y','step','valid_utc')))
  require(np.array_equal(f['x'],np.arange(-49,30.1,.25)) and np.array_equal(f['y'],np.arange(17,65.1,.25)))
  valid=datetime.fromisoformat(f['valid_utc'])
  require(valid==datetime.fromisoformat(a['run_utc'])+timedelta(hours=f['step']))
  step=(valid-datetime.fromisoformat(c['run_utc'])).total_seconds()/3600
  require(step in C and step in T and T[step]['source'].endswith('+ ICON-EU') and (not frames or step>frames[-1]['step']))
  def decode(v):
   x=np.frombuffer(base64.b64decode(v,validate=True),'u1')
   require(x.size==61181 and x.max()<=100)
   return x
  K,R=decode(C[step]['k_index']),decode(T[step]['tcucb'])
  rain=np.array(r['rain'],float).ravel()
  require(rain.size==len(K) and np.isfinite(rain).all())
  ids=np.flatnonzero((K>=20)&(rain>=.1))
  out=np.zeros_like(K)
  if len(ids):
   g=grid(a,b,ids)
   score=calculate(g,K[ids],R[ids])
   out[ids]=np.where(score>=20,np.rint(score),0)
  require(not out[K<20].any())
  frames.append(dict(step=int(step),valid_utc=f['valid_utc'],hail=base64.b64encode(out).decode()))
 require(frames)
 return dict(**meta,version='RC1',experimental=True,auto_alerts=False,icon_eu_run=t['icon_eu_run'],frames=frames)

if __name__=='__main__':
 import argparse,tempfile
 parser=argparse.ArgumentParser()
 for key in ('c8','thunder','output'):parser.add_argument(key,type=Path)
 parser.add_argument('--pair',nargs=2,action='append',required=True)
 args=parser.parse_args()
 product=generate(load(args.c8),load(args.thunder),((load(a),load(b)) for a,b in args.pair))
 with tempfile.NamedTemporaryFile(dir=args.output.parent,mode='w',delete=False) as tmp:
  json.dump(product,tmp)
 try:os.link(tmp.name,args.output)
 finally:os.unlink(tmp.name)
