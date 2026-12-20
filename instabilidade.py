"""Experimental non-frontal rain bands, IFS 0.25 degree grid."""
import numpy as np
from scipy.ndimage import gaussian_filter, label
from scipy.spatial import cKDTree


def earth(x,y):
    a,b=np.radians(x),np.radians(y)
    return 6371*np.stack([np.cos(b)*np.cos(a),np.cos(b)*np.sin(a),np.sin(b)],axis=-1)


def bands(x,y,surface,rain,features):
    # Use a buffer around the final axes, including their added connectors.
    xx,yy=np.meshgrid(x,y)
    axes=[np.asarray(f["geometry"]["coordinates"]) for f in features
          if f["properties"]["kind"]=="front"]
    tree=cKDTree(earth(*np.vstack(axes).T)) if axes else None
    u,v=[gaussian_filter(surface[k],1) for k in ("10u","10v")]
    conv=-(np.gradient(u,x,axis=1)/np.cos(np.radians(yy))+np.gradient(v,y,axis=0))/1.112
    mask=(gaussian_filter(rain,.65)>=7)&(conv>.2)
    if tree:
        mask &= tree.query(earth(xx,yy))[0]>165
    groups,n=label(mask,np.ones((3,3)))
    for k in range(1,n+1):
        m=groups==k
        if m.sum()<8 or rain[m].max()<15 or conv[m].max()<2:
            continue
        pts=np.column_stack([xx[m],yy[m]])
        metric=111.2*np.array([np.cos(np.radians(yy[m].mean())),1])
        local=(pts-pts.mean(0))*metric
        _,s,basis=np.linalg.svd(local,full_matrices=False)
        if s[0]<1.7*s[1]:
            continue
        along=local@basis[0]
        bins=np.floor((along-along.min())/45)
        weights=rain[m]*np.sqrt(conv[m])
        path=np.array([np.average(pts[bins==b],axis=0,weights=weights[bins==b])
                       for b in np.unique(bins)]).round(3)
        if len(path)<3 or np.linalg.norm((path[-1]-path[0])*metric)<100:
            continue
        samples=np.linspace(path[:-1],path[1:],12).reshape(-1,2)
        if tree and tree.query(earth(*samples.T))[0].min()<160:
            continue
        if cKDTree(local).query((samples-pts.mean(0))*metric)[0].max()>35:
            continue
        yield {"type":"Feature","properties":{"kind":"instability_line",
               "experimental":True,"peak_mm_6h":round(float(rain[m].max()),1)},
               "geometry":{"type":"LineString","coordinates":path.tolist()}}
