from app.farm.catalogue import Upgrade

# Built once, from the Home tab, like the home upgrades; the controller moves it into the farm catalogue.
GREENHOUSE = Upgrade("greenhouse", "Glass greenhouse", 6, 900)
# A standard tray of cells, in rows of `TRAY_COLUMNS`, and how many trays the benches hold.
TRAY_CELLS, TRAY_COLUMNS = 24, 6
BENCH_TRAYS = 8
