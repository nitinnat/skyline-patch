import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import legume
from crops.shapes import grow, palette

grow(legume("teepee", 1.55, palette("e8e4ec", "ffffff"), .22, .03, bumps=5, paired=True, seed=2), fruiting=True)
