
import csv, sys, json, os, random, hashlib, collections
out = sys.argv[1]
MIX_CAP, THEME_CAP, CHUNK = 6000, 400, 500
LO, HI = 400, 3000
def band(r):
    b = (r // 100) * 100
    return max(LO, min(HI, b))
rd = csv.reader(sys.stdin)
head = next(rd)
total = kept = 0
themes = collections.Counter()
by_band = collections.defaultdict(list)
for row in rd:
    total += 1
    pid, fen, moves, rating, rdv, pop, plays, th = row[0], row[1], row[2], int(row[3]), int(row[4]), int(row[5]), int(row[6]), row[7]
    if pop < 70 or plays < 300 or rdv > 100: continue
    kept += 1
    ts = th.split()
    for t in ts: themes[t] += 1
    h = int(hashlib.blake2b(pid.encode(), digest_size=6).hexdigest(), 16)
    by_band[band(rating)].append((h, pid, fen, moves, rating, rdv, ts, plays, pop))
tlist = sorted(themes, key=lambda t: -themes[t])
tix = {t: i for i, t in enumerate(tlist)}
def line(p):
    h, pid, fen, moves, rating, rdv, ts, plays, pop = p
    return '\t'.join([pid, fen, moves, str(rating), str(rdv), ','.join(str(tix[t]) for t in ts), str(plays)])
os.makedirs(out + '/mix', exist_ok=True); os.makedirs(out + '/t', exist_ok=True)
idx = {'v': 1, 'themes': tlist, 'chunk': CHUNK, 'bands': {}, 'theme': {}, 'kept': kept, 'total': total}
tb = collections.defaultdict(lambda: collections.defaultdict(list))
for b in sorted(by_band):
    ps = sorted(by_band[b])
    mix = ps[:MIX_CAP]
    n = 0
    for k in range(0, len(mix), CHUNK):
        with open(f'{out}/mix/{b}-{k // CHUNK}.txt', 'w') as f: f.write('\n'.join(line(p) for p in mix[k:k + CHUNK]) + '\n')
        n += 1
    idx['bands'][b] = {'chunks': n, 'n': len(mix), 'all': len(ps)}
    for p in ps:
        for t in p[6]:
            l = tb[t][b]
            if len(l) < THEME_CAP: l.append(p)
for t in tlist:
    os.makedirs(f'{out}/t/{t}', exist_ok=True)
    idx['theme'][t] = {}
    for b, ps in tb[t].items():
        with open(f'{out}/t/{t}/{b}.txt', 'w') as f: f.write('\n'.join(line(p) for p in ps) + '\n')
        idx['theme'][t][b] = len(ps)
# daily: popular, well-played, mid-rated, at least 4 plies
pool = [p for b in by_band for p in by_band[b] if 1300 <= p[4] <= 2100 and p[8] >= 90 and p[7] >= 3000 and len(p[3].split()) >= 4]
random.Random(20261119).shuffle(pool)
pool = pool[:1500]
with open(out + '/daily.txt', 'w') as f: f.write('\n'.join(line(p) for p in pool) + '\n')
idx['daily'] = len(pool)
# woodpecker sets: 200 per level, fixed
wp = {}
for lvl in (1000, 1400, 1800, 2200):
    s = [p for b in by_band for p in by_band[b] if abs(p[4] - lvl) <= 150 and p[8] >= 85 and p[7] >= 2000]
    s.sort()
    s = s[:200]
    with open(f'{out}/wp-{lvl}.txt', 'w') as f: f.write('\n'.join(line(p) for p in s) + '\n')
    wp[lvl] = len(s)
idx['woodpecker'] = wp
with open(out + '/index.json', 'w') as f: json.dump(idx, f, separators=(',', ':'))
print(json.dumps({'total': total, 'kept': kept, 'themes': len(tlist), 'bands': {b: idx['bands'][b] for b in sorted(idx['bands'])}, 'daily': len(pool), 'wp': wp, 'top': themes.most_common(80)}))
