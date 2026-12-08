import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow

grow(tomato(.055, height=1.45, dimple=.04, taper=-.18, per_truss=4, trusses=4, size=1.4, hang=1.3), fruiting=True)
