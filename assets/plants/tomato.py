import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.07, per_truss=4, trusses=4, size=1.67), fruiting=True)
