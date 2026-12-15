"""Slims Kew's World Checklist of Vascular Plants (wcvp_names.csv, pipe-separated) to the accepted species, one
tab-separated line each: family, genus, species, life form, climate. Hybrid marks are dropped from the names.

    docker exec garden-dev-backend poetry run python scripts/build_checklist.py /tmp/wcvp_names.csv
"""

import csv
import gzip
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "catalogue" / "wcvp.tsv.gz"
COLUMNS = ("family", "genus", "species", "lifeform_description", "climate_description")


def main(source: Path) -> None:
    rows = {}
    with source.open(newline="", encoding="utf-8") as names:
        for row in csv.DictReader(names, delimiter="|", quoting=csv.QUOTE_NONE):
            if row["taxon_rank"] == "Species" and row["taxon_status"] == "Accepted":
                rows.setdefault((row["genus"], row["species"]), tuple(row[column].strip() for column in COLUMNS))
    with gzip.GzipFile(OUT, "wb", compresslevel=9, mtime=0) as out:
        for key in sorted(rows):
            out.write(("\t".join(rows[key]) + "\n").encode())
    print(f"{len(rows)} species, {OUT.stat().st_size} bytes in {OUT}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
