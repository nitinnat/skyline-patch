import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import grow, palette

grow(tomato(.024, height=1.55, dimple=.02, taper=-.45, per_truss=8, trusses=6, size=1.85, hang=1.2, nodes=11,
            pairs=2, leaf_size=.9, girth=.8, reach=.14, ripe=palette("c8961a", "ffe066"),
            turning=palette("b8a032", "eedc6a")), fruiting=True)
