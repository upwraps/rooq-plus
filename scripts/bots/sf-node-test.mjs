import { spawn } from 'node:child_process';
const sf = spawn('node', [new URL('../../packages/web/public/engine/stockfish-19-lite-single.js', import.meta.url).pathname]);
let buf = '';
const t0 = Date.now();
sf.stdout.on('data', (d) => { buf += d; const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) { if (l.startsWith('bestmove')) { console.log('done', Date.now() - t0, 'ms'); console.log(last.slice(-3).join('\n')); sf.kill(); } else if (l.startsWith('info depth')) last.push(l.slice(0, 160)); } });
const last = [];
sf.stdin.write('uci\nsetoption name MultiPV value 256\nisready\nposition fen r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3\ngo depth 9\n');
