import asyncio
from collections import OrderedDict, deque
from collections.abc import Awaitable, Callable, Hashable
from datetime import datetime, timedelta
from math import ceil
from typing import Annotated

import httpx
from fastapi import HTTPException, Query

HEADERS = {"User-Agent": "garden-game/0.1"}
MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
CALLS_A_MINUTE = 30
MINUTE = timedelta(minutes=1)
KEEP_FOR = timedelta(minutes=15)
KEPT = 128

# What a person types into a search box: up to 100 characters, with no control characters.
SearchText = Annotated[str, Query(max_length=100, pattern=r"^[^\x00-\x1f\x7f]*$")]


class Budget:
    """The calls a minute one outside service gets from this server, shared by every device, so a search stuck in a
    loop cannot get the home address throttled. Process memory only."""

    def __init__(self) -> None:
        self.calls: deque[datetime] = deque()

    def forget_before(self, now: datetime) -> None:
        while self.calls and self.calls[0] <= now - MINUTE:
            self.calls.popleft()

    def draw(self, now: datetime) -> None:
        """Counts a call that is never refused, such as the forecast's, so searches cannot spend what it needs."""
        self.forget_before(now)
        self.calls.append(now)

    def spend(self, now: datetime) -> None:
        self.forget_before(now)
        if len(self.calls) >= CALLS_A_MINUTE:
            wait = self.calls[0] + MINUTE - now
            raise HTTPException(429, "Too many searches just now. Try again in a minute.",
                                headers={"Retry-After": str(max(1, ceil(wait.total_seconds())))})
        self.calls.append(now)


OPEN_METEO, INATURALIST, WIKIPEDIA = Budget(), Budget(), Budget()


class Lookups[T]:
    """One kind of search's answers, kept for KEEP_FOR by their normalised query, the least recently used dropped
    past KEPT. A search not kept spends from its service's budget."""

    def __init__(self, budget: Budget) -> None:
        self.budget = budget
        self.kept: OrderedDict[Hashable, tuple[T, datetime]] = OrderedDict()

    async def answer(self, key: Hashable, now: datetime, ask: Callable[[], Awaitable[T]]) -> T:
        kept = self.kept.get(key)
        if kept is not None and now < kept[1]:
            self.kept.move_to_end(key)
            return kept[0]
        self.budget.spend(now)
        answer = await ask()
        self.kept[key] = (answer, now + KEEP_FOR)
        self.kept.move_to_end(key)
        if len(self.kept) > KEPT:
            self.kept.popitem(last=False)
        return answer


async def fetch(http: httpx.AsyncClient, url: str, seconds: float, params: dict | None = None) -> bytes:
    """An outside service's answer, read a chunk at a time. Raises httpx.HTTPError when the request fails or is sent
    to another host, TimeoutError when it takes longer than `seconds` in all (httpx only bounds each phase) and
    ValueError when the answer is larger than MAX_BYTES."""
    async with asyncio.timeout(seconds):
        request = http.build_request("GET", url, params=params, headers=HEADERS, timeout=seconds)
        for _ in range(MAX_REDIRECTS + 1):
            response = await http.send(request, stream=True)
            try:
                following = response.next_request
                if following is None or following.url.host != request.url.host:
                    response.raise_for_status()
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            raise ValueError("The answer is too large.")
                    return bytes(body)
            finally:
                await response.aclose()
            request = following
        raise httpx.TooManyRedirects("Too many redirects.", request=request)
