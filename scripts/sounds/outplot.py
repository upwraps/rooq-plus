
import sys, glob, numpy as np, matplotlib, subprocess
matplotlib.use('Agg'); import matplotlib.pyplot as plt
SR=48000
files = sorted(glob.glob(sys.argv[1]+'/*/*.webm')); out=sys.argv[2]
def load(p):
    raw = subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)
fig, axs = plt.subplots(len(files), 2, figsize=(14, 1.3*len(files)))
for row, p in zip(axs, files):
    y = load(p); t=np.arange(len(y))/SR*1000
    lead = int(np.argmax(np.abs(y) > 0.01))
    row[0].plot(t, y, lw=.4); row[0].set_ylim(-1,1); row[0].set_xlim(0, 1900 if len(y)>SR//2 else 500)
    row[0].set_title(f"{'/'.join(p.split('/')[-2:])} lead={lead/SR*1000:.1f}ms", fontsize=8, loc='left'); row[0].tick_params(labelsize=6)
    row[1].specgram(y+1e-7, NFFT=512, Fs=SR, noverlap=448, cmap='magma', vmin=-150); row[1].set_ylim(0,12000); row[1].tick_params(labelsize=6)
plt.tight_layout(); plt.savefig(out, dpi=55)
