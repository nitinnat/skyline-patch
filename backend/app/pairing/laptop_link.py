"""Prints the token of a new one-time link for the laptop's browser, and nothing else. bin/open-game runs it inside
the backend's container, which takes control of Docker on the laptop; reaching the game's port does not."""

import asyncio

from app.db import SessionLocal, engine
from app.deps import get_now
from app.pairing.access import new_link


async def main() -> None:
    async with SessionLocal() as session:
        print(await new_link(session, get_now()))
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
