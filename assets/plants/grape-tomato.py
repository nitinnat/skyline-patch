import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.0155, height=1.3, dimple=.04, per_truss=12, trusses=6, size=1.85, hang=1.1, nodes=11, pairs=2,
            leaf_size=.9, girth=.8, reach=.12), fruiting=True)
