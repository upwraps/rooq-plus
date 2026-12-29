
"""Cut, clean, level and encode Rooq's sounds from CC0 recordings. Usage: build.py <srcdir> <outdir>"""
import sys, os, json, subprocess, numpy as np
SR = 48000
src_dir, out_dir = sys.argv[1], sys.argv[2]
_cache = {}
def load(fid, hp=50):
    if fid not in _cache:
        raw = subprocess.run(['ffmpeg','-v','error','-i',f'{src_dir}/{fid}.mp3','-af',f'highpass=f={hp}:poles=2','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
        _cache[fid] = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    return _cache[fid]
def onset(x, t, before=0.03, after=0.09):
    a = max(0, int((t-before)*SR)); b = int((t+after)*SR)
    w = np.abs(x[a:b]); pk = w.max()
    i = int(np.argmax(w > pk*0.08))
    return a + i
def pitch(y, semis):
    if not semis: return y
    r = 2**(semis/12)  # play faster by r (higher), like a tape
    n = int(len(y)/r)
    return np.interp(np.arange(n)*r, np.arange(len(y)), y)
def lowpass(y, fc):
    # one-pole, run twice
    a = np.exp(-2*np.pi*fc/SR)
    for _ in range(2):
        out = np.empty_like(y); s = 0.0
        for i,v in enumerate(y): s = (1-a)*v + a*s; out[i] = s
        y = out
    return y
def cut(spec):
    x = load(spec['src'])
    o = onset(x, spec['t']) - int(0.002*SR)
    L = int(spec.get('len', 0.2)*SR * (2**(spec.get('pitch',0)/12)) ) + int(0.01*SR)
    y = x[max(0,o):o+L].copy()
    y = pitch(y, spec.get('pitch', 0))
    if spec.get('lp'): y = lowpass(y, spec['lp'])
    y = y / (np.abs(y).max()+1e-12)
    fo = min(int(0.08*SR), len(y)//3)  # every layer ends in a fade, so a cut layer never clicks
    y[-fo:] *= 0.5+0.5*np.cos(np.linspace(0,np.pi,fo))
    return y * 10**(spec.get('db',0)/20)
def render(name, layers, length, fade, target, peak_cap=-1.0):
    n = int(length*SR); buf = np.zeros(n)
    for L in layers:
        y = cut(L); at = int(L.get('at',0)/1000*SR)
        m = min(len(y), n-at)
        if m > 0: buf[at:at+m] += y[:m]
    # fade in over the 2 ms pre-roll, fade out (cosine) at the end
    fi = int(0.0015*SR); buf[:fi] *= 0.5-0.5*np.cos(np.linspace(0,np.pi,fi))
    fo = int(fade*SR); buf[-fo:] *= 0.5+0.5*np.cos(np.linspace(0,np.pi,fo))
    # loudness: the loudest 30 ms window (RMS) to the target, then the peak under the cap
    win = int(0.03*SR); c = np.convolve(buf**2, np.ones(win)/win, 'valid'); rms = 10*np.log10(c.max()+1e-12)
    buf *= 10**((target - rms)/20)
    buf = limit(buf, 10**(peak_cap/20))
    return buf
def limit(y, cap):
    # peak limiter: 1 ms lookahead, instant attack, 40 ms release, so the hit keeps its level without clipping
    need = np.minimum(1.0, cap/(np.abs(y)+1e-12))
    la = int(0.001*SR); need = np.array([need[max(0,i-0):i+la].min() for i in range(len(need))])
    g = np.empty_like(need); cur = 1.0; rel = np.exp(-1/(0.04*SR))
    for i,v in enumerate(need):
        cur = v if v < cur else v + (cur - v)*rel
        g[i] = cur
    return y*g
def rms30(y):
    win = int(0.03*SR); c = np.convolve(y**2, np.ones(win)/win, 'valid'); return 10*np.log10(c.max()+1e-12)
def write(path, y):
    pcm = (np.clip(y, -1, 1)*32767).astype('<i2').tobytes()
    wav = path + '.wav'
    subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(SR),'-ac','1','-i','-',wav], input=pcm, check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',wav,'-c:a','libopus','-b:a','48k','-application','audio','-map_metadata','-1','-fflags','+bitexact',path+'.webm'], check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',wav,'-c:a','libmp3lame','-b:a','64k','-map_metadata','-1','-write_xing','1',path+'.mp3'], check=True)
spec = json.load(open(sys.argv[3]))
report = {}
for group, items in spec.items():
    os.makedirs(f'{out_dir}/{group}', exist_ok=True)
    for name, s in items.items():
        y = render(name, s['layers'], s['len'], s['fade'], s['target'])
        p = f'{out_dir}/{group}/{name}'
        write(p, y)
        report[f'{group}/{name}'] = dict(ms=round(len(y)/SR*1000), webm=os.path.getsize(p+'.webm'), mp3=os.path.getsize(p+'.mp3'),
            peak=round(20*np.log10(np.abs(y).max()+1e-12),1), rms30=round(rms30(y),1), edge=[round(float(y[0]),4), round(float(y[-1]),5)], maxstep=round(float(np.abs(np.diff(y)).max()),3))
        os.remove(p+'.wav')
json.dump(report, open(f'{out_dir}/report.json','w'), indent=1)
print(json.dumps(report))
