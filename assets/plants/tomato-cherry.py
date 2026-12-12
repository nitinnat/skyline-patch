import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.045, per_truss=9, trusses=4, size=1.85, hang=1.25, nodes=10, pairs=2, leaf_size=.9, girth=.8,
            reach=.16), fruiting=True)
