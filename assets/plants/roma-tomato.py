import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import tomato
from crops.shapes import run_crop

run_crop(tomato(.02, .034, 5), ("blooming-fruit", "growing-fruit"))
