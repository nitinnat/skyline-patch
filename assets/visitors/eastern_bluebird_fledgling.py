import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import sculpt

# A eastern bluebird fledgling, sculpted from its parent's own script.
sculpt.young = True
runpy.run_path(str(Path(__file__).parent / "eastern_bluebird.py"))
