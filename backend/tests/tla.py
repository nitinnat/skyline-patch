"""Conformance helpers: replay a spec's state graph, as `specs/check.sh` exports it from TLC, against the code."""

import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class Replay:
    """One step to try from a fresh start: play `path` from the initial state `start`, then `action`. The code must
    land on one of `allowed`; when the spec leaves the action out of that state, `allowed` is the state itself."""

    start: Any
    path: list
    action: Any
    allowed: list
    ignored: bool


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def load(path: str | Path) -> dict:
    return json.loads(Path(path).read_text())


def _edges(graph: dict) -> tuple[dict[str, Any], list[dict[str, list[int]]]]:
    actions = {canonical(action): action for _, action, _ in graph["transitions"]}
    allowed: list[dict[str, list[int]]] = [{} for _ in graph["states"]]
    for source, action, target in graph["transitions"]:
        allowed[source].setdefault(canonical(action), []).append(target)
    return actions, allowed


def replays(graph: dict) -> Iterator[Replay]:
    """Every transition of the spec, and every action it has anywhere at each state where it leaves that action out.
    For code whose state lives in a database: reset, replay and compare one `Replay` at a time."""
    actions, allowed = _edges(graph)
    paths = {index: (graph["states"][index], []) for index in graph["init"]}
    queue = list(paths)
    for source in queue:
        for key, targets in allowed[source].items():
            for target in targets:
                if target not in paths:
                    paths[target] = (paths[source][0], [*paths[source][1], actions[key]])
                    queue.append(target)
    for source, (start, path) in paths.items():
        for key, action in actions.items():
            targets = allowed[source].get(key)
            yield Replay(start, path, action, [graph["states"][at] for at in targets or [source]], targets is None)


def conform(graph: dict, start: Callable[[Any], Any], step: Callable[[Any, Any], Any], view: Callable[[Any], Any]) -> dict:
    """Replays the whole graph against code whose state is a value. `view` gives the spec's state for a state of the
    code, with sets as sorted lists. Raises on the first step where the code leaves what the spec allows."""
    states = [canonical(state) for state in graph["states"]]
    actions, allowed = _edges(graph)
    reached = {index: start(graph["states"][index]) for index in graph["init"]}
    for index, at in reached.items():
        if canonical(view(at)) != states[index]:
            raise AssertionError(f"{graph['spec']}: the start is {canonical(view(at))}, and the spec starts at {states[index]}")
    queue = list(reached)
    ignored = 0
    for source in queue:
        for key, action in actions.items():
            after = step(reached[source], action)
            got = canonical(view(after))
            targets = allowed[source].get(key)
            target = next((at for at in targets or [source] if states[at] == got), None)
            if target is None:
                wanted = " or ".join(states[at] for at in targets) if targets else "ignores that action there"
                raise AssertionError(
                    f"{graph['spec']}: from {states[source]} on {key} the code reached {got}, and the spec "
                    + (f"allows {wanted}" if targets else wanted)
                )
            ignored += targets is None
            if target not in reached:
                reached[target] = after
                queue.append(target)
    if len(reached) != len(states):
        raise AssertionError(f"{graph['spec']}: the replay reached {len(reached)} of {len(states)} states")
    return {"states": len(states), "transitions": len(graph["transitions"]), "ignored": ignored}
