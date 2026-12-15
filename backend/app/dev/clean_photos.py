"""Strips the metadata from photos stored before uploads were cleaned. Without --write it only counts. With --write
each photo that changes is written beside itself, read back and checked, then renamed over the original, so a photo is
either the old file or the whole cleaned one. It prints counts only, never a file name or anything a photo held."""

import argparse
import os
import re
import stat
from collections import Counter
from pathlib import Path

from app.config import settings
from app.quests.metadata import Unreadable, clean
from app.quests.photos import STORED_NAME, sniff


def is_regular(path: Path) -> bool:
    return not path.is_symlink() and path.is_file()


def is_leftover(path: Path) -> bool:
    found = re.fullmatch(r"\.(.+)\.cleaning", path.name)
    return bool(found and re.fullmatch(STORED_NAME, found[1])) and is_regular(path)


def create_new(name: str, flags: int) -> int:
    return os.open(name, flags | os.O_EXCL | os.O_NOFOLLOW, 0o600)


def replace(path: Path, kind: str, cleaned: bytes, read: os.stat_result) -> bool:
    """Writes the cleaned photo beside the one that was read and renames it over that one. False, with nothing
    changed, when the photo was deleted or swapped for something else in the meantime."""
    partial = path.with_name(f".{path.name}.cleaning")
    try:
        out = open(partial, "w+b", opener=create_new)
    except FileExistsError:
        raise SystemExit("Something this command did not make holds a photo's temporary name. That photo was left as it "
                         "was; photos already cleaned are whole.") from None
    with out:
        out.write(cleaned)
        out.flush()
        os.fsync(out.fileno())
        os.fchmod(out.fileno(), stat.S_IMODE(read.st_mode))
        out.seek(0)
        if out.read() != cleaned or clean(kind, cleaned) != cleaned:
            partial.unlink()
            raise SystemExit("A cleaned photo did not read back the same. It was left as it was; nothing else was "
                             "changed.")
    try:
        current = os.lstat(path)
    except FileNotFoundError:
        current = None
    if current is None or (current.st_dev, current.st_ino) != (read.st_dev, read.st_ino):
        partial.unlink()
        return False
    os.replace(partial, path)
    folder = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(folder)
    finally:
        os.close(folder)
    return True


def read_photo(path: Path) -> tuple[bytes, os.stat_result]:
    with open(path, "rb", opener=lambda name, flags: os.open(name, flags | os.O_NOFOLLOW)) as photo:
        return photo.read(), os.fstat(photo.fileno())


def clean_photos(media_dir: Path, write: bool) -> Counter[str]:
    counts: Counter[str] = Counter()
    for path in sorted(media_dir.iterdir()):
        if is_leftover(path):
            counts["leftover"] += 1
            if write:
                path.unlink()
        if not re.fullmatch(STORED_NAME, path.name) or not is_regular(path):
            continue
        counts["checked"] += 1
        try:
            data, read = read_photo(path)
        except FileNotFoundError:
            counts["gone"] += 1
            continue
        kind = sniff(data[:12])
        try:
            cleaned = clean(kind, data) if kind else None
        except Unreadable:
            cleaned = None
        if cleaned is None:
            counts["unreadable"] += 1
        elif cleaned == data:
            counts["clean"] += 1
        elif not write or replace(path, kind, cleaned, read):
            counts["changed"] += 1
        else:
            counts["gone"] += 1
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
    print(f"Deleted while this ran, skipped: {counts['gone']}")
    print(f"{'Removed' if write else 'Would remove'} temporary files an earlier run left: {counts['leftover']}")
    if not write:
        print("Nothing was changed. Run again with --write to clean them.")


if __name__ == "__main__":
    main()
