import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import sculpt

# A black-capped chickadee fledgling, sculpted from its parent's own script.
sculpt.young = True
runpy.run_path(str(Path(__file__).parent / "black_capped_chickadee.py"))
