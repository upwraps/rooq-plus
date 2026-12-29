#!/bin/bash
# Puts the model files into packages/web/public/models (they are not kept in git). Run .
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=packages/web/public/models
mkdir -p "$OUT"
# Maia-3: from the maia3-js npm package (installed by npm install)
cp node_modules/maia3-js/models/maia3_5m.onnx "$OUT/maia3-5m.onnx"
echo "f7bd01b3e41dceb5e93eb9f4c61e9c4db8b35411effd1d8c984b006cd74bb804  $OUT/maia3-5m.onnx" | sha256sum -c
# Maia-2: fp32 export (MIT) -> int8/fp16 -> two parts under 25 MiB
W=${TMPDIR:-/tmp}/rooq-maia2; mkdir -p "$W"
curl -sSL -o "$W/maia2-rapid.onnx" https://github.com/macimoar/nemesis/releases/download/maia2-onnx-v1/maia2-rapid.onnx
echo "86fe641078862ab764afff32c54a242aab70e683ed89a3f9b492df49fdf917bc  $W/maia2-rapid.onnx" | sha256sum -c
"${PY:-python3}" -I scripts/bots/quantize-maia2.py "$W/maia2-rapid.onnx" "$W/maia2-rapid-q8f16.onnx"
split -b 14000000 -d -a 1 "$W/maia2-rapid-q8f16.onnx" "$W/part"
mv "$W/part0" "$OUT/maia2-rapid-q8f16.part1.bin"; mv "$W/part1" "$OUT/maia2-rapid-q8f16.part2.bin"
rm -rf "$W"
ls -la "$OUT"
