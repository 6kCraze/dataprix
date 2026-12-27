import fastf1, logging, numpy as np, pandas as pd, time
t0=time.time()
fastf1.Cache.configure(cache_dir='data'); fastf1.set_log_level(logging.ERROR)
s=fastf1.get_session(2021,'Abu Dhabi','R'); s.load(weather=False,messages=False)
print('load',time.time()-t0)
L=s.laps
sec=lambda x:x.total_seconds()
# reference line from fastest VER lap position samples
def pos(d):
    p=s.pos_data[s.get_driver(d).DriverNumber]; p=p[p.Source=='pos'] if 'Source' in p else p
    return p.SessionTime.dt.total_seconds().to_numpy(),p.X.to_numpy()/10,p.Y.to_numpy()/10
P={d:pos(d) for d in('VER','HAM')}
def window(d,a,b):
    t,x,y=P[d]; m=(t>=a-2)&(t<=b+2); return t[m],x[m],y[m]
# build ref: median line from several racing laps of both, binned by integrated progress of one lap
ref=L.pick_drivers('VER').pick_fastest(); a,b=sec(ref.LapStartTime),sec(ref.Time)
t,x,y=window('VER',a,b); print('pos dt',np.median(np.diff(t)),np.diff(t).max())
from scipy.interpolate import CubicSpline
tt=np.linspace(a,b,6000); X=CubicSpline(t,x)(tt); Y=CubicSpline(t,y)(tt)
print('closure m',np.hypot(X[0]-X[-1],Y[0]-Y[-1]))
S=np.r_[0,np.cumsum(np.hypot(np.diff(X),np.diff(Y)))]; print('len',S[-1])
total=S[-1]
def project(d,a,b):
    t,x,y=window(d,a,b); out=[];lat=[]
    prev=None
    for ti,xi,yi in zip(t,x,y):
        D=np.hypot(X-xi,Y-yi); i=D.argmin(); out.append(S[i]); lat.append(D[i])
    out=np.unwrap(np.array(out),period=total); 
    if out[0]>total*.5: out-=total
    return t,out,np.array(lat)
rows=[]
for d in('VER','HAM'):
    for _,l in L.pick_drivers(d).iterrows():
        if l.TrackStatus!='1' or not l.IsAccurate: continue
        a,b=sec(l.LapStartTime),sec(l.Time); t,q,lat=project(d,a,b)
        f=lambda z:np.interp(z,t,q)
        r=dict(d=d,lap=l.LapNumber,start=f(a),end=f(b)-total,lat=np.median(lat))
        if pd.notna(l.Sector1SessionTime): r['s1']=f(sec(l.Sector1SessionTime))
        if pd.notna(l.Sector2SessionTime): r['s2']=f(sec(l.Sector2SessionTime))
        rows.append(r)
R=pd.DataFrame(rows); print(R.groupby('d')[['start','s1','s2','end','lat']].agg(['median','std']).round(1).to_string())
print(R[R.lap==58].round(1).to_string())
for d in('VER','HAM'):
    l=L.pick_drivers(d).pick_laps(58).iloc[0]; print(d,l.Sector1SessionTime,l.Sector2SessionTime,l.Time)
# gap
G={}
for d in('VER','HAM'):
    l=L.pick_drivers(d).pick_laps(58).iloc[0]; G[d]=project(d,sec(l.LapStartTime),sec(l.Time))
g=np.arange(0,total,100); ti={d:np.interp(g,G[d][1],G[d][0]) for d in G}
print(np.c_[g,(ti['HAM']-ti['VER']).round(2)].tolist())
print(s.results[['Abbreviation','Time','Position']].head(3))
