from dataclasses import dataclass


def turned(w: int, h: int, turns: int) -> tuple[int, int]:
    """A footprint turned by quarter turns about its corner: an odd turn swaps its width and depth."""
    return (h, w) if turns % 2 else (w, h)


@dataclass(frozen=True)
class Footprint:
    x: int
    y: int
    w: int
    h: int

    def overlaps(self, other: "Footprint") -> bool:
        return (
            self.x < other.x + other.w and other.x < self.x + self.w
            and self.y < other.y + other.h and other.y < self.y + self.h
        )

    def inside(self, width: int, depth: int) -> bool:
        return 0 <= self.x and self.x + self.w <= width and 0 <= self.y and self.y + self.h <= depth

    def tiles(self) -> list[tuple[int, int]]:
        return [(x, y) for y in range(self.y, self.y + self.h) for x in range(self.x, self.x + self.w)]


def place_all(
    width: int, depth: int, taken: list[Footprint], sizes: list[tuple[int, int]]
) -> list[Footprint] | None:
    """Each size in turn takes the first free spot from the back row (y 0), left to right; None if one does not fit.
    Taking cells never frees an earlier spot, so the search for a size resumes where it last found one."""
    occupied = {tile for footprint in taken for tile in footprint.tiles()}
    resume: dict[tuple[int, int], int] = {}
    placed: list[Footprint] = []
    for w, h in sizes:
        columns = width - w + 1
        starts = range(resume.get((w, h), 0), columns * (depth - h + 1)) if columns > 0 else range(0)
        spots = (Footprint(i % columns, i // columns, w, h) for i in starts)
        spot = next((spot for spot in spots if occupied.isdisjoint(spot.tiles())), None)
        if spot is None:
            return None
        resume[w, h] = spot.y * columns + spot.x
        occupied.update(spot.tiles())
        placed.append(spot)
    return placed
