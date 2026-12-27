#!/bin/bash
# Draws every picture in the menus again, from the game's own 3D pieces. This takes about an hour on two processor cores.
# Needs Python 3.13 with: pip install bpy numpy pillow fonttools brotli
set -e
cd "$(dirname "$0")/../.."
export ART_WORK="${ART_WORK:-$PWD/art-work}"
PYTHON="${PYTHON:-python3}"
OUT="$ART_WORK/renders"

node scripts/art/export-pieces.mjs "$ART_WORK"
"$PYTHON" - <<'PY'
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

font = TTFont("node_modules/@fontsource-variable/besley/files/besley-latin-wght-normal.woff2")
font = instancer.instantiateVariableFont(font, {"wght": 900})
font.flavor = None
font.save(os.path.join(os.environ["ART_WORK"], "Besley-900.ttf"))
PY
"$PYTHON" scripts/art/parts.py all --out "$OUT/parts"
"$PYTHON" scripts/art/figures.py all --out "$OUT/figures" --scale 1.2
# This pair is also shown large, on a page of its own.
"$PYTHON" scripts/art/figures.py facing --out "$OUT/figures" --scale 2
"$PYTHON" scripts/art/faces.py all --out "$OUT/faces"
for time in night day; do
  "$PYTHON" scripts/art/scene.py --view tall --time "$time" --scale 1 --samples 110 --out "$OUT/tall-$time.png"
  "$PYTHON" scripts/art/scene.py --view wide --time "$time" --scale 1 --samples 90 --out "$OUT/wide-$time.png"
done
"$PYTHON" scripts/art/pack.py "$OUT" public/menu
