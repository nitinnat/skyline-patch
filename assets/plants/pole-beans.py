import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import legume
from crops.shapes import CREAM, run_crop

run_crop(legume(True, .18, .02, CREAM), ("blooming-fruit", "growing-fruit"))
