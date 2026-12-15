"""Slims GeoNames' cities15000.txt to one tab-separated line per town: name, region, country, latitude, longitude.
Region and country codes are spelled out from admin1CodesASCII.txt and countryInfo.txt in the same folder.

    docker exec garden-dev-backend poetry run python scripts/build_towns.py /tmp/geonames
"""

import csv
import gzip
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "towns" / "towns.tsv.gz"


def table(path: Path) -> list[list[str]]:
    with path.open(newline="", encoding="utf-8") as rows:
        return [row for row in csv.reader(rows, delimiter="\t", quoting=csv.QUOTE_NONE) if row and row[0][0] != "#"]


def main(source: Path) -> None:
    regions = {row[0]: row[1] for row in table(source / "admin1CodesASCII.txt")}
    countries = {row[0]: row[4] for row in table(source / "countryInfo.txt")}
    towns = sorted(
        (row[1], regions.get(f"{row[8]}.{row[10]}", ""), countries.get(row[8], ""), row[4], row[5])
        for row in table(source / "cities15000.txt")
    )
    with gzip.GzipFile(OUT, "wb", compresslevel=9, mtime=0) as out:
        out.write("".join("\t".join(town) + "\n" for town in towns).encode())
    print(f"{len(towns)} towns, {OUT.stat().st_size} bytes in {OUT}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
