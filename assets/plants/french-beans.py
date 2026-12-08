import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import legume
from crops.shapes import grow, palette

grow(legume(None, .85, palette("e6dfe6", "ffffff"), .38, .024), fruiting=True)
