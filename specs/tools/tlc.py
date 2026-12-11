"""Runs TLC over every config of the named specs and exports the state graphs their conformance tests replay.

A config opts into an export with a comment line `\\* GRAPH <path from the repo root>`; `\\* HIDE <variables>` leaves
spec-only history variables out of it. The spec records each step in a variable `act`, which becomes the label of the
transition instead of part of the state.
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

SPECS = Path(__file__).resolve().parent.parent
OUT = SPECS / ".out"
JAR = "/opt/tla2tools.jar"
TOKEN = re.compile(r'\s*(<<|>>|\|->|:>|@@|[{}\[\](),]|"(?:[^"\\]|\\.)*"|-?\d+|\w+)')


class Value:
    """One TLC value in TLA+ syntax, read into JSON: sets are sorted arrays, records and functions are objects."""

    def __init__(self, text: str):
        self.tokens = TOKEN.findall(text)
        self.at = 0

    def take(self) -> str:
        self.at += 1
        return self.tokens[self.at - 1]

    def items(self, close: str) -> list:
        found = []
        while self.tokens[self.at] != close:
            found.append(self.read())
            if self.tokens[self.at] == ",":
                self.at += 1
        self.at += 1
        return found

    def pairs(self, arrow: str, between: str, close: str) -> dict:
        found = {}
        while self.tokens[self.at] != close:
            key = self.read()
            assert self.take() == arrow
            found[key if isinstance(key, str) else json.dumps(key)] = self.read()
            if self.tokens[self.at] == between:
                self.at += 1
        self.at += 1
        return found

    def read(self):
        token = self.take()
        if token == "{":
            return sorted(self.items("}"), key=canonical)
        if token == "<<":
            return self.items(">>")
        if token == "[":
            return self.pairs("|->", ",", "]")
        if token == "(":
            return self.pairs(":>", "@@", ")")
        if token[0] == '"':
            return json.loads(token)
        if token in ("TRUE", "FALSE"):
            return token == "TRUE"
        return int(token) if re.fullmatch(r"-?\d+", token) else token


def canonical(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def state(label: str) -> dict:
    text = re.sub(r"\\(.)", lambda escaped: "\n" if escaped[1] == "n" else escaped[1], label)
    parts = re.split(r"^(?:/\\ )?(\w+) = ", text, flags=re.MULTILINE)[1:]
    return {name: Value(value).read() for name, value in zip(parts[::2], parts[1::2])}


def graph(dot: str, spec: str, hidden: set[str]) -> dict:
    nodes, start, edges = {}, set(), []
    for line in dot.splitlines():
        if node := re.fullmatch(r'(-?\d+) \[label="(.*)"(,style = filled)?\];?', line):
            nodes[node[1]] = state(node[2])
            if node[3]:
                start.add(node[1])
        elif (edge := re.match(r"(-?\d+) -> (-?\d+) ", line)) and edge[1] != edge[2]:
            edges.append((edge[1], edge[2]))
    seen = {key: canonical({name: value for name, value in node.items() if name not in hidden}) for key, node in nodes.items()}
    order = sorted(set(seen.values()))
    index = {text: at for at, text in enumerate(order)}
    transitions = sorted(
        {(index[seen[source]], canonical(nodes[target]["act"]), index[seen[target]]) for source, target in edges}
    )
    return {
        "spec": spec,
        "states": [json.loads(text) for text in order],
        "init": sorted({index[seen[key]] for key in start}),
        "transitions": [[source, json.loads(action), target] for source, action, target in transitions],
    }


def write(found: dict, path: Path):
    lines = lambda rows: ",\n".join("    " + canonical(row) for row in rows)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f'{{\n  "spec": {json.dumps(found["spec"])},\n  "init": {json.dumps(found["init"])},\n'
        f'  "states": [\n{lines(found["states"])}\n  ],\n  "transitions": [\n{lines(found["transitions"])}\n  ]\n}}\n'
    )


def directive(config: str, name: str) -> str | None:
    found = re.search(rf"^\\\* {name} (.+)$", config, flags=re.MULTILINE)
    return found[1].strip() if found else None


def check(config: Path) -> bool:
    spec = config.name.split(".")[0]
    text = config.read_text()
    target = directive(text, "GRAPH")
    if target and (target.startswith("/") or ".." in Path(target).parts):
        print(f"FAIL {config.relative_to(SPECS)}: GRAPH must be a path inside the repo")
        return False
    with tempfile.TemporaryDirectory() as work:
        command = ["java", "-XX:+UseParallelGC", "-cp", JAR, "tlc2.TLC", "-workers", "auto", "-metadir", f"{work}/meta"]
        command += ["-dump", "dot", f"{work}/graph"] if target else []
        ran = subprocess.run([*command, "-config", config.name, f"{spec}.tla"], cwd=config.parent, capture_output=True, text=True)
        # TLC's last progress line has the same words with thousands separators; the summary line starts with the count.
        counts = re.search(r"^(\d+) states generated, (\d+) distinct states found", ran.stdout, flags=re.MULTILINE)
        if ran.returncode or not counts:
            print(ran.stdout + ran.stderr)
            print(f"FAIL {config.relative_to(SPECS)}: TLC exited with {ran.returncode}")
            return False
        line = f"ok   {config.relative_to(SPECS)}: {counts[2]} distinct states, {counts[1]} generated"
        if target:
            found = graph(Path(f"{work}/graph.dot").read_text(), spec, {"act", *(directive(text, "HIDE") or "").split()})
            write(found, OUT / target)
            line += f"; graph of {len(found['states'])} states and {len(found['transitions'])} transitions for {target}"
        print(line)
        return True


def main(machines: list[str]) -> int:
    folders = [SPECS / name for name in machines] or sorted(path.parent for path in SPECS.glob("*/*.tla"))
    configs = sorted(config for folder in dict.fromkeys(folders) for config in folder.glob("*.cfg"))
    if not configs or not all(folder.is_dir() for folder in folders):
        print(f"no spec found for {' '.join(machines) or 'specs/'}")
        return 2
    return 0 if all([check(config) for config in configs]) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
