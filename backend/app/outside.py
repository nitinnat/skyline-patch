import asyncio

import httpx

HEADERS = {"User-Agent": "garden-game/0.1"}
MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3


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
