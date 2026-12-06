from dataclasses import dataclass
from typing import Literal

# Where an indoor piece goes: furniture stands on the floor, a rug lies under it, art hangs on a wall and curtains
# over a window.
Spot = Literal["floor", "rug", "wall", "window"]


@dataclass(frozen=True)
class Piece:
    key: str
    name: str
    price: int
    level: int
    spot: Spot
    w: int = 1
    h: int = 1

    def tiles(self, x: int, y: int, turn: int) -> list[tuple[int, int]]:
        """Turned a quarter, a piece swaps its width and depth about its north-west tile."""
        w, h = (self.h, self.w) if turn % 2 else (self.w, self.h)
        return [(x + dx, y + dy) for dy in range(h) for dx in range(w)]


# Cheap at first, so the cottage gets its first pieces in the first week, then rising with the level that unlocks them.
FURNITURE = (
    Piece("plant_stand", "Plant stand", 35, 1, "floor"),
    Piece("side_table", "Side table", 45, 1, "floor"),
    Piece("landscape", "Framed landscape", 55, 2, "wall"),
    Piece("braided_rug", "Braided rug", 70, 2, "rug", 2, 2),
    Piece("armchair", "Reading armchair", 90, 2, "floor"),
    Piece("floor_lamp", "Floor lamp", 110, 3, "floor"),
    Piece("dining_chair", "Dining chair", 80, 4, "floor"),
    Piece("linen_curtains", "Linen curtains", 100, 4, "window"),
    Piece("bookshelf", "Bookshelf", 200, 5, "floor", 2, 1),
    Piece("coffee_table", "Coffee table", 140, 6, "floor", 2, 1),
    Piece("dining_table", "Dining table", 240, 7, "floor", 2, 1),
    Piece("round_mirror", "Round mirror", 160, 8, "wall"),
    Piece("sofa", "Sofa", 320, 9, "floor", 2, 1),
    Piece("kitchen_dresser", "Kitchen dresser", 300, 11, "floor", 2, 1),
    Piece("striped_runner", "Striped runner", 120, 12, "rug", 2, 1),
    Piece("wall_clock", "Wall clock", 150, 13, "wall"),
    Piece("blanket_chest", "Blanket chest", 180, 14, "floor"),
    Piece("butcher_block", "Butcher block", 220, 15, "floor"),
    Piece("kitchen_stool", "Kitchen stool", 75, 15, "floor"),
    Piece("wall_shelf", "Wall shelf", 130, 17, "wall"),
    Piece("writing_desk", "Writing desk", 280, 18, "floor", 2, 1),
    Piece("velvet_curtains", "Velvet curtains", 240, 20, "window"),
    Piece("wool_rug", "Wool rug", 300, 22, "rug", 3, 2),
    Piece("wood_stove", "Wood stove", 460, 24, "floor"),
    Piece("botanical_prints", "Botanical prints", 180, 26, "wall"),
    Piece("tall_clock", "Tall clock", 380, 28, "floor"),
    Piece("daybed", "Daybed", 400, 30, "floor", 2, 1),
    Piece("upright_piano", "Upright piano", 520, 34, "floor", 2, 1),
    Piece("quilted_bed", "Quilted bed", 560, 38, "floor", 2, 2),
)
PIECES = {piece.key: piece for piece in FURNITURE}
