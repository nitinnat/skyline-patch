"""Strips the metadata from photos stored before uploads were cleaned. Without --write it only counts. With --write
each photo that changes is written beside itself, read back and checked, then renamed over the original, so a photo is
either the old file or the whole cleaned one. It prints counts only, never a file name or anything a photo held."""

import argparse
import os
import re
from collections import Counter
from pathlib import Path

from app.config import settings
from app.quests.metadata import Unreadable, clean
from app.quests.photos import STORED_NAME, sniff


def replace(path: Path, kind: str, cleaned: bytes) -> None:
    partial = path.with_name(f".{path.name}.cleaning")
    with partial.open("wb") as out:
        out.write(cleaned)
        out.flush()
        os.fsync(out.fileno())
    partial.chmod(path.stat().st_mode)
    if partial.read_bytes() != cleaned or clean(kind, cleaned) != cleaned:
        partial.unlink()
        raise SystemExit("A cleaned photo did not read back the same. It was left as it was; nothing else was changed.")
    os.replace(partial, path)
    folder = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(folder)
    finally:
        os.close(folder)


def clean_photos(media_dir: Path, write: bool) -> Counter[str]:
    counts: Counter[str] = Counter()
    for path in sorted(media_dir.iterdir()):
        if not re.fullmatch(STORED_NAME, path.name) or path.is_symlink() or not path.is_file():
            continue
        counts["checked"] += 1
        data = path.read_bytes()
        kind = sniff(data[:12])
        try:
            cleaned = clean(kind, data) if kind else None
        except Unreadable:
            cleaned = None
        if cleaned is None:
            counts["unreadable"] += 1
        elif cleaned == data:
            counts["clean"] += 1
        else:
            counts["changed"] += 1
            if write:
                replace(path, kind, cleaned)
    return counts


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="clean-photos")
    parser.add_argument("--write", action="store_true", help="clean the photos; without it nothing is changed")
    write = parser.parse_args(argv).write
    counts = clean_photos(settings.media_dir, write)
    print(f"Photos checked: {counts['checked']}")
    print(f"Already clean: {counts['clean']}")
    print(f"{'Cleaned' if write else 'Would clean'}: {counts['changed']}")
    print(f"Could not be read, left as they are: {counts['unreadable']}")
    if not write:
        print("Nothing was changed. Run again with --write to clean them.")


if __name__ == "__main__":
    main()
