import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.11, height=.72, ribs=8, rib=.13, dimple=.2, per_truss=2, trusses=3, size=1.8, hang=1.2, nodes=9,
            leaf_size=1.3, girth=1.5, reach=.12), fruiting=True)
