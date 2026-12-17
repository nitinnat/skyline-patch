from dataclasses import dataclass


# A kind of farm animal he can have. Every farm starts with `home` of them (the cat that came with the cottage), and
# never has more than `cap`, so their benefit stays small and bounded however many coins he has.
@dataclass(frozen=True)
class Animal:
    key: str
    name: str
    price: int
    level: int
    cap: int
    home: int = 0
    plenty: str = ""


ANIMALS = (Animal("cat", "Cat", 700, 8, 2, home=1, plenty="Two cats have the farm covered."),)
ANIMAL = {animal.key: animal for animal in ANIMALS}
