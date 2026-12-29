#!/bin/bash
# Runs the calibration fit in 6 parallel band groups, waits, then merges into ~/scratch/calib/calib.json
cd ~/dev/rooq
npx esbuild scripts/bots/calibrate.ts --bundle --platform=node --format=esm --outfile=scripts/bots/.out/calibrate.mjs --external:onnxruntime-web --external:maia3-js --log-level=warning || exit 1
G=("400,1000,1600,2200" "500,1100,1700" "600,1200,1800" "700,1300,1900" "800,1400,2000" "900,1500,2100")
for i in "${!G[@]}"; do
  TAG=g$i ONLY=${G[$i]} node scripts/bots/.out/calibrate.mjs ~/scratch/lichess-out ~/scratch/calib fit 500 > ~/scratch/calib/log-g$i.txt 2>&1 &
done
wait
node -e '
const fs=require("fs"); const d=process.env.HOME+"/scratch/calib/"; const out={maia3:{},maia2:{}};
for (const f of fs.readdirSync(d)) if (/^calib-g\d+\.json$/.test(f)) { const j=JSON.parse(fs.readFileSync(d+f)); for (const m of ["maia3","maia2"]) Object.assign(out[m], j[m]); }
fs.writeFileSync(d+"calib.json", JSON.stringify(out,null,1)); console.log("bands", Object.keys(out.maia3).length, Object.keys(out.maia2).length);'
