import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import legume
from crops.shapes import grow, palette

grow(legume("pole", 2.05, palette("c28ac8", "f4d4f2"), .34, .022, seed=1), fruiting=True)
