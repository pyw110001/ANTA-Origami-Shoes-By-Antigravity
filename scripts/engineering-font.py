"""Rebuild the offline PDF typeface from npm pack @fontsource/noto-sans-sc@6.0.1.
Usage: python scripts/engineering-font.py <extracted package directory>
Requires fonttools and brotli. The redistributed subset is covered by OFL.txt.
"""
from pathlib import Path
from sys import argv
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

src = Path(argv[1])
out = Path(__file__).resolve().parent.parent / 'src' / 'engineering' / 'fonts'
out.mkdir(parents=True, exist_ok=True)
license_text = (src / 'LICENSE').read_text(encoding='utf8')
(out / 'OFL.txt').write_text(
    '\n'.join(line.rstrip() for line in license_text.splitlines()) + '\n',
    encoding='utf8', newline='\n',
)
cmap = {}
glyphs = {'.notdef': TTGlyphPen(None).glyph()}
metrics = {'.notdef': (1000, 0)}
for group in ['latin', 'latin-ext', 'chinese-simplified', 'extra']:
    face = TTFont(src / 'files' / ('noto-sans-sc-' + group + '-400-normal.woff2'))
    assert face['head'].unitsPerEm == 1000
    gs = face.getGlyphSet()
    for cp, ident in sorted(face.getBestCmap().items()):
        if cp in cmap or (group == 'extra' and cp >= 0x3400 and not 0xff00 <= cp < 0xffef):
            continue
        name = f'uni{cp:04X}'
        cmap[cp] = name
        pen = DecomposingRecordingPen(gs)
        gs[ident].draw(pen)
        target = TTGlyphPen(None)
        pen.replay(target)
        glyphs[name] = target.glyph()
        metrics[name] = face['hmtx'][ident]

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(list(glyphs))
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
# The compact loca table used by PDF subsets addresses glyphs in 2-byte
# units. Pad individual outlines before fontkit copies their raw byte spans.
fb.font['glyf'].padding = 4
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=1160, descent=-288)
fb.setupNameTable(dict(familyName="Review SC", styleName="Regular", fullName="Review SC Regular",
                       psName="ReviewSC-Regular", uniqueFontIdentifier="ReviewSC-Regular-7.1",
                       copyright="Copyright 2014-2021 Adobe. Modified subset, SIL OFL 1.1",
                       licenseDescription=license_text))
fb.setupOS2(sTypoAscender=880, sTypoDescender=-120, usWinAscent=1160, usWinDescent=288)
fb.setupPost()
fb.setupMaxp()
fb.font['head'].created = fb.font['head'].modified = 3800000000
fb.font.recalcTimestamp = False
fb.font.flavor = 'woff'
fb.save(out / 'ReviewSC.woff')
print(len(cmap), 'characters')
