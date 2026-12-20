"""Build the Cyrillic display subset for the AP monogram. Requires fonttools and brotli."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

# Designed on a 700-unit cap grid. Angled cuts echo the AP monogram.
glyphs = {
    'А': (690, [[(0,0),(276,700),(414,700),(690,0),(518,0),(468,139),(223,139),(174,0)],
                [(272,274),(421,274),(346,487)]]),
    'Г': (510, [[(0,0),(0,700),(510,700),(452,557),(155,557),(155,55),(99,0)]]),
    'Е': (540, [[(0,0),(0,700),(540,700),(485,563),(155,563),(155,417),(464,417),(464,285),
               (155,285),(155,137),(540,137),(540,0)]]),
    'Н': (609, [[(0,0),(0,700),(157,700),(157,428),(452,428),(452,700),(609,700),(609,0),
               (452,0),(452,286),(157,286),(157,0)]]),
    'Т': (594, [[(0,700),(594,700),(594,558),(375,558),(375,0),(219,0),(219,558),(0,558)]]),
    'П': (600, [[(0,0),(0,700),(600,700),(600,0),(503,0),(444,97),(444,556),(156,556),(156,0)]]),
    'Р': (581, [[(0,0),(0,700),(342,700),(469,676),(553,595),(581,486),(581,409),(550,312),
               (465,231),(349,207),(156,207),(156,0)],
               [(156,348),(330,348),(390,362),(424,409),(424,496),(393,544),(330,560),(156,560)]]),
    'О': (676, [[(0,430),(24,554),(103,646),(205,700),(338,712),(470,700),(573,646),(652,554),
               (676,430),(676,270),(652,146),(573,54),(470,0),(338,-12),(205,0),(103,54),(24,146),(0,270)],
               [(159,294),(174,217),(228,158),(338,129),(448,158),(502,217),(517,294),
                (517,406),(502,483),(448,542),(338,571),(228,542),(174,483),(159,406)]]),
    'З': (572, [[(0,594),(100,674),(228,711),(357,705),(477,656),(541,565),(543,467),(501,389),(450,357),
                (524,310),(562,234),(557,142),(510,64),(416,8),(285,-12),(139,6),(15,76),(0,102),(78,212),
                (168,155),(266,124),(354,134),(399,167),(401,228),(362,266),(293,281),(159,281),
                (159,409),(300,409),(362,429),(387,473),(382,519),(347,555),(270,574),(182,564),(93,502)]]),
}

def make_font(target):
    fb = FontBuilder(1000, isTTF=True)
    names = {c: f"uni{ord(c):04X}" for c in glyphs}
    order = ['.notdef', 'space'] + list(names.values())
    fb.setupGlyphOrder(order)
    cmap = {ord(c): name for c, name in names.items()}
    cmap.update({ord(c.lower()): name for c, name in names.items()})
    fb.setupCharacterMap({32: 'space', **cmap})
    outlines = {n: TTGlyphPen(None).glyph() for n in order[:2]}
    metrics = {'.notdef': (650,0), 'space': (305,0)}
    for char, (width, paths) in glyphs.items():
        pen = TTGlyphPen(None)
        for points in paths:
            for i, (x, y) in enumerate(points):
                (pen.lineTo if i else pen.moveTo)((round(x+47+y*.065),y))
            pen.closePath()
        outlines[names[char]] = pen.glyph()
        metrics[names[char]] = (width+94, min(round(x+47+y*.065) for path in paths for x,y in path))
    fb.setupGlyf(outlines)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=855, descent=-145)
    fb.setupNameTable({'familyName':'AP Arena','styleName':'Regular','psName':'APArena-Regular',
                       'fullName':'AP Arena Regular','uniqueFontIdentifier':'AP Arena 1.0'})
    fb.setupOS2(sTypoAscender=855,sTypoDescender=-145,usWinAscent=855,usWinDescent=145,sCapHeight=700)
    fb.setupPost()
    fb.font.flavor='woff2'
    fb.save(target)

if __name__ == '__main__':
    make_font(Path(__file__).resolve().parents[1] / 'public' / 'ap-arena.woff2')

