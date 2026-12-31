import numpy as np
def carga(g,delta=0):
    # Fluxo sensível e difusivo para esfera em fusão a 0 °C. Valor positivo integrado em altura.
    T=g['t'];z=g['z']
    ev=611.2*np.exp(17.67*T/(243.5+T))*np.clip(g['rh']+delta,0,100)/100
    flux=.025*T+2.5e6*2.2e-5*(ev/(461.5*(T+273.15))-611.2/(461.5*273.15))
    x,y=flux[:-1],flux[1:]
    with np.errstate(divide='ignore',invalid='ignore'):
        pos=np.where(np.minimum(x,y)>=0,(x+y)/2,np.maximum(0,np.maximum(x,y))**2/(2*abs(x-y)))
    return np.nansum(pos*np.diff(z,axis=0),axis=0)
def residual(q,initial,rho=900,cd=.6,step=5001):
    D=np.linspace(0,.1,step*5)
    v=np.sqrt(4*9.81*rho*D/(3*1.1*cd))
    Nu=2+.6*np.sqrt(v*D/1.5e-5)*.71**(1/3)
    # dQ/dD = rho Lf D v/(2 Nu), Q em W, D em m
    integrand=rho*334000*D*v/(2*Nu)
    f=np.r_[0,np.cumsum((integrand[1:]+integrand[:-1])*.5*np.diff(D))]
    return np.interp(np.interp(initial/1000,D,f)-q,f,D)*1000
