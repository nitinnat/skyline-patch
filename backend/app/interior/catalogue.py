from dataclasses import dataclass
from typing import Literal

from app.garden.footprints import turned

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
    made: bool = False

    def tiles(self, x: int, y: int, turns: int) -> list[tuple[int, int]]:
        w, h = turned(self.w, self.h, turns)
        return [(x + dx, y + dy) for dy in range(h) for dx in range(w)]


# Cheap at first, so the cottage gets its first pieces in the first fortnight, then rising with the level that unlocks
# them.
FURNITURE = (
    Piece("plant_stand", "Plant stand", 35, 1, "floor"),
    Piece("side_table", "Side table", 45, 1, "floor"),
    Piece("landscape", "Framed landscape", 55, 2, "wall"),
    Piece("braided_rug", "Braided rug", 70, 2, "rug", 2, 2),
    Piece("armchair", "Reading armchair", 90, 2, "floor"),
    Piece("floor_lamp", "Floor lamp", 110, 3, "floor"),
    Piece("dining_chair", "Dining chair", 80, 4, "floor"),
    Piece("linen_curtains", "Linen curtains", 100, 4, "window"),
    Piece("bookshelf", "Bookshelf", 160, 5, "floor", 2, 1),
    Piece("coffee_table", "Coffee table", 120, 6, "floor", 2, 1),
    Piece("dining_table", "Dining table", 180, 7, "floor", 2, 1),
    Piece("round_mirror", "Round mirror", 120, 8, "wall"),
    Piece("sofa", "Sofa", 240, 9, "floor", 2, 1),
    Piece("kitchen_dresser", "Kitchen dresser", 220, 11, "floor", 2, 1),
    Piece("striped_runner", "Striped runner", 120, 12, "rug", 2, 1),
    Piece("wall_clock", "Wall clock", 120, 13, "wall"),
    Piece("blanket_chest", "Blanket chest", 140, 14, "floor"),
    Piece("butcher_block", "Butcher block", 160, 15, "floor"),
    Piece("kitchen_stool", "Kitchen stool", 75, 15, "floor"),
    Piece("pantry_shelf", "Pantry shelves", 150, 15, "floor", 2, 1),
    Piece("wall_shelf", "Wall shelf", 120, 17, "wall"),
    Piece("writing_desk", "Writing desk", 200, 18, "floor", 2, 1),
    Piece("velvet_curtains", "Velvet curtains", 180, 20, "window"),
    Piece("wool_rug", "Wool rug", 220, 22, "rug", 3, 2),
    Piece("wood_stove", "Enamel stove", 340, 24, "floor"),
    Piece("botanical_prints", "Botanical prints", 140, 26, "wall"),
    Piece("tall_clock", "Tall clock", 280, 28, "floor"),
    Piece("daybed", "Daybed", 300, 30, "floor", 2, 1),
    Piece("upright_piano", "Upright piano", 380, 34, "floor", 2, 1),
    Piece("quilted_bed", "Quilted bed", 420, 38, "floor", 2, 2),
)
# What he makes at the workshop bench rather than buys: never sold, so free of coins and of levels.
PRESSED_FRAME = Piece("pressed_frame", "Pressed-flower frame", 0, 0, "wall", made=True)
MADE = (PRESSED_FRAME,)
SOLD = {piece.key: piece for piece in FURNITURE}
PIECES = {piece.key: piece for piece in (*FURNITURE, *MADE)}
