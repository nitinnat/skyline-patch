"""Conformance with specs/backup: archives, their verification and its record, replayed against bin/verify-backup.

Docker is a stub on the PATH that plays the stack's Postgres: databases are names in a file, pg_restore loads a dump
that says "good" and refuses one that says "bad", and a drop fails while the spec's Postgres refuses drops. The
archives are written in bin/backup's format, and --keep's pruning is played as bin/backup does it. Needs python3, jq,
perl and shasum, and runs on Linux and macOS without Docker."""

import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from tests.tla import canonical, load, replays  # noqa: E402
from tests.tla_requests import whole_requests  # noqa: E402

PROJECT = "garden-dev"
# Backup.cfg's bounds: archives written, kept, and drops that fail.
MAX_ARCHIVES, KEEP, MAX_LEAKS = 2, 1, 1
STATE = "rev1 2 3"
STUB = r'''#!/usr/bin/env python3
import json, os, subprocess, sys
from pathlib import Path

args, state = sys.argv[1:], Path(os.environ["STUB_STATE"])
dbs = json.loads((state / "dbs.json").read_text())
if args[0] == "ps":
    print("c1")
elif args[0] == "inspect":
    print("garden-dev_postgres_data" if "/var/lib/postgresql/data" in args[2] else "garden-dev_media")
else:
    rest = args[args.index("-f", args.index("-f") + 1) + 2:]
    if rest[0] == "run":
        sys.exit(subprocess.run(["python3", *rest[rest.index("backend") + 2:]]).returncode)
    db = rest[rest.index("-d") + 1]
    if "pg_restore" in rest:
        if sys.stdin.buffer.read() != b"good":
            sys.exit(1)
        dbs[db] = "''' + STATE + r'''"
    else:
        words = rest[-1].split()
        if words[0] == "CREATE":
            dbs[words[2]] = None
        elif words[0] == "DROP":
            if (state / "drop-fails").exists():
                sys.exit(1)
            dbs.pop(words[4], None)
        elif dbs.get(db):
            print(dbs[db])
        else:
            sys.exit(1)
    (state / "dbs.json").write_text(json.dumps(dbs))
'''


def part(data: bytes) -> tarfile.TarInfo:
    info = tarfile.TarInfo()
    info.size = len(data)
    return info


def archive_bytes(good: bool) -> bytes:
    dump = b"good" if good else b"bad"
    media = io.BytesIO()
    tarfile.open(fileobj=media, mode="w").close()
    manifest = {
        "format": 1, "project": PROJECT, "created_at": "now", "alembic_revision": STATE.split()[0],
        "counts": {"plants": 2, "care_logs": 3, "photo_files": 0},
        "sha256": {"garden.dump": sha256(dump).hexdigest(), "media.tar": sha256(media.getvalue()).hexdigest()},
    }
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w") as tar:
        for name, data in (("manifest.json", json.dumps(manifest).encode()), ("garden.dump", dump), ("media.tar", media.getvalue())):
            info = part(data)
            info.name = name
            tar.addfile(info, io.BytesIO(data))
    return out.getvalue()


class Shelf:
    def __init__(self, work: Path, keep: int) -> None:
        self.keep = keep
        self.backups, self.state, self.home, stubs = (work / name for name in ("backups", "state", "home", "bin"))
        for folder in (self.backups, self.state, self.home, stubs):
            folder.mkdir()
        (stubs / "docker").write_text(STUB)
        (stubs / "docker").chmod(0o700)
        self.env = {**os.environ, "PATH": f"{stubs}:{os.environ['PATH']}", "HOME": str(self.home),
                    "GARDEN_BACKUP_DIR": str(self.backups), "STUB_STATE": str(self.state)}

    def archives(self) -> list[Path]:
        return sorted(self.backups.glob(f"{PROJECT}-*Z.tar"))

    def reset(self) -> None:
        for path in self.backups.iterdir():
            path.unlink()
        (self.state / "dbs.json").write_text("{}")
        (self.state / "drop-fails").unlink(missing_ok=True)
        self.written = 0

    def step(self, action: dict) -> None:
        match action["type"]:
            case "backup" if self.written < MAX_ARCHIVES:
                self.written += 1
                (self.backups / f"{PROJECT}-20261201T0000{self.written:02}Z.tar").write_bytes(archive_bytes(action["good"]))
            case "prune":
                for old in self.archives()[: -self.keep]:
                    old.unlink()
                    Path(f"{old}.verified").unlink(missing_ok=True)
            case "postgres":
                flag = self.state / "drop-fails"
                flag.touch() if action["dropFails"] else flag.unlink(missing_ok=True)
            case "verify" if action["archive"] <= len(self.archives()) and not (
                self.view()["dropFails"] and self.view()["dbs"] >= MAX_LEAKS
            ):
                subprocess.run([ROOT / "bin/verify-backup", "--dev", self.archives()[action["archive"] - 1]],
                               env=self.env, capture_output=True)

    def view(self) -> dict:
        def restores(path: Path) -> bool:
            with tarfile.open(path) as tar:
                return tar.extractfile("garden.dump").read() == b"good"

        return {
            "archives": [{"restores": restores(path), "verified": Path(f"{path}.verified").exists()} for path in self.archives()],
            "written": self.written,
            "dbs": len(json.loads((self.state / "dbs.json").read_text())),
            "dropFails": (self.state / "drop-fails").exists(),
        }


def main() -> None:
    graph = whole_requests(load(Path(__file__).parent / "backup.tla.json"))
    played = ignored = 0
    with tempfile.TemporaryDirectory() as work:
        shelf = Shelf(Path(work), keep=KEEP)
        standing = None
        for replay in replays(graph):
            path = canonical(replay.path)
            if standing != path:
                shelf.reset()
                for action in replay.path:
                    shelf.step(action)
            shelf.step(replay.action)
            got = canonical(shelf.view())
            if got not in [canonical(state) for state in replay.allowed]:
                sys.exit(f"FAILED: Backup: after {path} on {canonical(replay.action)} the scripts reached {got}, and the "
                         f"spec allows {canonical(replay.allowed)}")
            standing = path if replay.ignored else None
            played += 1
            ignored += replay.ignored
    print(f"Backup conforms: {len(graph['states'])} states, {played} replays, {ignored} left out")


if __name__ == "__main__":
    main()
