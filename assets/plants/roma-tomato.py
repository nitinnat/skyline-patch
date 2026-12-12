import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.055, height=1.45, dimple=.04, taper=-.18, per_truss=3, trusses=5, size=1.3, hang=1.3, leaders=3,
            nodes=12, pairs=2, reach=.1), fruiting=True)
