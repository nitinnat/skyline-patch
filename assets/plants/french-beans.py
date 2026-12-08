import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import legume
from crops.shapes import CREAM, run_crop

run_crop(legume(False, .14, .022, CREAM), ("blooming-fruit", "growing-fruit"))
