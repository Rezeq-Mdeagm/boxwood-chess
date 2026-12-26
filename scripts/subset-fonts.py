"""Trims the two open fonts to the characters and weights the app uses.

Run: pip install fonttools brotli && python3 scripts/subset-fonts.py
"""
import io
import os

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

BASIC = list(range(0x20, 0x7F))
PUNCTUATION = [0xA0, 0xBC, 0xBD, 0xBE, 0xD7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2212]
LATIN = list(range(0xA1, 0x100))
FEATURES = ["kern", "liga", "tnum", "lnum", "ccmp", "locl", "mark", "mkmk"]
# Besley's table figures are drawn too light, so the clock spaces its digits in CSS instead.
HEADING_FEATURES = ["kern", "liga"]
FONTS = "node_modules/@fontsource-variable"


def make(source, target, weights, characters, features=FEATURES):
    font = instancer.instantiateVariableFont(TTFont(source), {"wght": weights})
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    font = TTFont(buffer)
    options = subset.Options()
    options.layout_features = features
    options.name_IDs = ["*"]
    options.notdef_outline = True
    job = subset.Subsetter(options)
    job.populate(unicodes=characters)
    job.subset(font)
    font.flavor = "woff2"
    font.save(target)
    print(target, os.path.getsize(target), "bytes")


make(
    f"{FONTS}/besley/files/besley-latin-wght-normal.woff2",
    "src/fonts/besley.woff2",
    680,
    BASIC + PUNCTUATION,
    HEADING_FEATURES,
)
make(
    f"{FONTS}/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
    "src/fonts/atkinson.woff2",
    (400, 400, 700),
    BASIC + PUNCTUATION + LATIN,
)
