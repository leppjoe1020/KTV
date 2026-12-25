import numpy as np, json, sys, os
from scipy.signal import stft, correlate, hilbert
sr=48000; meta=json.load(open('sh/meta.json'))
rd=lambda n:np.fromfile('sh/'+n,dtype=np.float32)
def mel(x):
    f,t,Z=stft(x,sr,nperseg=4096,noverlap=3072); P=np.abs(Z)**2
    e=np.geomspace(60,12000,61); M=np.stack([P[(f>=a)&(f<max(b,a+12))].sum(0) for a,b in zip(e[:-1],e[1:])]); return 10*np.log10(M+1e-12)
def lsd(a,b):
    A,B=mel(a),mel(b); n=min(A.shape[1],B.shape[1]); A,B=A[:,8:n-8],B[:,8:n-8]; m=np.maximum(A,B)>max(A.max(),B.max())-50; return np.abs(A-B)[m].mean()
def f0(x,g):
    n=len(x); X=np.abs(np.fft.rfft(x*np.hanning(n),n*8)); f=np.fft.rfftfreq(n*8,1/sr); m=(f>g*.9)&(f<g*1.1); i=np.argmax(X*m); y=np.log(X[i-1:i+2]+1e-12); d=.5*(y[0]-y[2])/(y[0]-2*y[1]+y[2]); return (i+d)*sr/(n*8)
fs=[110,220,330.6,440,660,987.77,1318.5,196]
cfgs=[]; [cfgs.append(k.rsplit('_',1)[0]) for k in meta if k.rsplit('_',1)[0] not in cfgs]
ks=[-6,-3,-1,0,2,4,6]
print('baseline truth-vs-truth(other phases) dB', [round(lsd(rd(f'truth_{k}_music.f32'),rd(f'truth2_{k}_music.f32')),2) for k in ks])
def attack(x):
    # 每個點擊的能量包絡：10%-90% 能量寬度(ms) 與 主峰前 10ms 以前的能量比(dB)
    e=x**2; out=[]; pre=[]
    return e
for c in cfgs:
    row=[]
    for k in ks:
        key=f'{c}_{k}'
        if key not in meta: continue
        L=meta[key]['lat']; d=int(round(L*sr))
        mu=rd(f'{key}_music.f32'); tr=rd(f'truth_{k}_music.f32'); mu=mu[d:d+len(tr)]
        D=lsd(mu,tr)
        dr=rd(f'{key}_drums.f32'); td=rd(f'truth_{k}_drums.f32'); D2=lsd(dr[d:d+len(td)],td)
        tn=rd(f'{key}_tone.f32'); cents=[]; warb=[]; hnr=[]
        for i,f in enumerate(fs):
            seg=tn[d+i*sr+int(.2*sr):d+i*sr+int(.8*sr)]; g=f*2**(k/12); cents.append(1200*np.log2(f0(seg,g)/g))
            env=np.abs(hilbert(seg)); w=np.convolve(seg**2,np.ones(1440)/1440,'valid'); warb.append(10*np.log10(w.max()/w.min()))
            X=np.abs(np.fft.rfft(seg*np.blackman(len(seg))))**2; fr=np.fft.rfftfreq(len(seg),1/sr); m=np.zeros_like(X,bool)
            for h in range(1,5): m|=np.abs(fr-g*h)<12
            hnr.append(10*np.log10(X[m].sum()/X[(~m)&(fr>40)].sum()))
        ck=rd(f'{key}_click.f32'); e=ck**2; lat=[];wid=[]
        for i in range(8):
            c0=int(sr*(.25+i*.45))+120; a=max(0,c0-int(.05*sr)); s=e[a:c0+int(.3*sr)]; cs=np.cumsum(s)/s.sum(); t=(np.arange(len(s))+a-c0)/sr*1000
            lat.append(t[np.searchsorted(cs,.5)]); wid.append(t[np.searchsorted(cs,.95)]-t[np.searchsorted(cs,.05)])
        row.append((k,D,D2,max(abs(np.array(cents))),max(warb),min(hnr),np.mean(lat),np.std(lat),np.mean(wid),L*1000,meta[key]['rt']*100))
    print('\n##',c); print('  k  LSDmusic LSDdrums  maxcent warble(dB) minHNR  lat_ms  sd  clickwidth declared cpu%')
    for r in row: print('%4d %7.2f %8.2f %8.2f %8.2f %8.1f %8.1f %5.1f %7.1f %8.1f %6.2f'%r)
