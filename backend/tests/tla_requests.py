"""Conformance for specs that split a request into the steps of its database transaction (`tx`, one entry a request).

The exported graph has one request, so its steps never interleave: `whole_requests` folds them into one transition a
request, which the test plays as one call of the real service. The interleavings are the race tests' part.
"""

from collections.abc import Awaitable, Callable
from typing import Any

from tests.tla import canonical, replays


def whole_requests(graph: dict, locks: tuple[str, ...] = ()) -> dict:
    """The graph between the states where no request is under way, without `tx` and the `locks` variables. A request
    that ends where it began, refused, is left out, so the code must leave the state unchanged there. One the spec
    refuses everywhere would then never be tried, so it stays, as a step from each state to itself."""
    states = graph["states"]
    steps: list[list[tuple[dict, int]]] = [[] for _ in states]
    for source, action, target in graph["transitions"]:
        steps[source].append((action, target))

    def at_rest(index: int) -> bool:
        return all(request["pc"] == "idle" for request in states[index]["tx"].values())

    def settled(index: int, tx: str | None) -> int:
        while not at_rest(index):
            (index,) = [target for action, target in steps[index] if action.get("tx") == tx]
        return index

    resting = [index for index in range(len(states)) if at_rest(index)]
    number = {index: at for at, index in enumerate(resting)}
    requests = [
        (number[source], {name: value for name, value in action.items() if name != "tx"}, number[settled(target, action.get("tx"))])
        for source in resting
        for action, target in steps[source]
    ]
    accepted = {canonical(action) for source, action, end in requests if end != source}
    transitions = [
        [source, action, end] for source, action, end in requests if end != source or canonical(action) not in accepted
    ]
    return {
        "spec": graph["spec"],
        "init": [number[index] for index in graph["init"]],
        "states": [{name: value for name, value in states[index].items() if name not in ("tx", *locks)} for index in resting],
        "transitions": transitions,
    }


async def follow(
    graph: dict,
    reset: Callable[[Any], Awaitable[None]],
    step: Callable[[Any], Awaitable[None]],
    view: Callable[[], Awaitable[Any]],
) -> dict:
    """Plays every `Replay` of the graph against code whose state is in the database. A replay the spec leaves out
    must end where it began, which the comparison has just shown, so the next replay from that state goes on from
    there instead of starting over."""
    standing = None
    played = ignored = 0
    for replay in replays(graph):
        path = canonical(replay.path)
        if standing != path:
            await reset(replay.start)
            for action in replay.path:
                await step(action)
        await step(replay.action)
        got = canonical(await view())
        if got not in [canonical(state) for state in replay.allowed]:
            wanted = "leaves that out there" if replay.ignored else f"allows {canonical(replay.allowed)}"
            raise AssertionError(
                f"{graph['spec']}: after {path} on {canonical(replay.action)} the code reached {got}, and the spec {wanted}"
            )
        standing = path if replay.ignored else None
        played += 1
        ignored += replay.ignored
    return {"states": len(graph["states"]), "transitions": len(graph["transitions"]), "replays": played, "ignored": ignored}
