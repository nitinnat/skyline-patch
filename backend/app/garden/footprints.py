from dataclasses import dataclass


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


def first_free(width: int, depth: int, w: int, h: int, taken: list[Footprint]) -> Footprint | None:
    spots = (Footprint(x, y, w, h) for y in range(depth - h + 1) for x in range(width - w + 1))
    return next((spot for spot in spots if not any(spot.overlaps(other) for other in taken)), None)


def place_all(
    width: int, depth: int, taken: list[Footprint], sizes: list[tuple[int, int]]
) -> list[Footprint] | None:
    """Each size in turn takes the first free spot from the back row (y 0), left to right; None if one does not fit."""
    placed: list[Footprint] = []
    for w, h in sizes:
        spot = first_free(width, depth, w, h, [*taken, *placed])
        if spot is None:
            return None
        placed.append(spot)
    return placed
