import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

back, ink, white, buff, foot = map(rgb, ("83858b", "29262e", "f6f0e1", "cf9e70", "69656b"))


def paint(p):
    flank = (abs(p.x) - p.y * .27 - .025) * 6
    breast = blend(white, buff, flank * .8)
    body = blend(back, breast, (.103 - p.y) * 6.2)
    cheek = min((p.z - .043) * 42, (-p.y - .066) * 13)
    bib = min((.169 - p.z) * 41, (-p.y - .23 - abs(p.x) * .93) * 45)
    cap = (p.z - .228 - (p.y + .20) * .20) * 57
    return shade(blend(blend(body, white, cheek), ink, max(bib, cap)), p, .016)


def wing(span, sweep, color):
    return blend(color, white, max(1 - abs(span - .38) * 8, (sweep - .29) * 7) * .52)


songbird("Chickadee", [
    (0, .077, -.333, 0, 0), (0, .067, -.276, .116, .154),
    (0, .034, -.188, .183, .216), (0, -.018, -.085, .195, .24),
    (0, -.104, .034, .164, .221), (0, -.165, .13, .153, .191),
    (0, -.182, .223, .156, .164), (0, -.171, .305, .124, .133),
    (0, -.147, .363, 0, 0),
], paint, (-.243, .242), ((-.325, .188), (-.411, .161), .033, .024, ink),
    ((.161, -.22), (.654, -.313), .026, -.019, lambda p, outer: shade(back if outer else foot, p, .02)),
    (.07, -.43, -.043, foot, foot, .65))
bird_wings((.145, -.027, -.032), .55, back, rgb("777c89"), foot, motif=wing, rounded=True)
export()
