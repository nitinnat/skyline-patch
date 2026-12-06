import pytest

from app.garden.footprints import Footprint, place_all, turned


@pytest.mark.parametrize(
    ("a", "b", "overlap"),
    [
        (Footprint(0, 0, 2, 2), Footprint(1, 1, 1, 1), True),
        (Footprint(0, 0, 2, 2), Footprint(2, 0, 1, 1), False),
        (Footprint(0, 0, 2, 2), Footprint(0, 2, 3, 1), False),
        (Footprint(1, 0, 1, 3), Footprint(0, 1, 3, 1), True),
        (Footprint(3, 3, 1, 1), Footprint(3, 3, 1, 1), True),
    ],
)
def test_overlap(a, b, overlap):
    assert a.overlaps(b) is overlap and b.overlaps(a) is overlap


@pytest.mark.parametrize(
    ("spot", "inside"),
    [
        (Footprint(0, 0, 4, 2), True),
        (Footprint(3, 1, 1, 1), True),
        (Footprint(3, 0, 2, 1), False),
        (Footprint(0, 1, 1, 2), False),
        (Footprint(-1, 0, 1, 1), False),
        (Footprint(0, -1, 1, 1), False),
    ],
)
def test_inside_an_area_4_by_2(spot, inside):
    assert spot.inside(4, 2) is inside


def test_tiles_cover_the_whole_footprint():
    assert Footprint(2, 1, 2, 2).tiles() == [(2, 1), (3, 1), (2, 2), (3, 2)]


def test_place_all_fills_from_the_back_row_left_to_right_around_what_is_there():
    taken = [Footprint(1, 0, 1, 1)]

    assert place_all(4, 3, taken, [(1, 1), (2, 2), (1, 1)]) == [
        Footprint(0, 0, 1, 1), Footprint(2, 0, 2, 2), Footprint(0, 1, 1, 1)
    ]


def test_place_all_needs_room_for_every_one():
    assert place_all(3, 2, [], [(2, 2), (2, 2)]) is None
    assert place_all(3, 2, [Footprint(0, 0, 1, 1)], [(3, 1)]) == [Footprint(0, 1, 3, 1)]
    assert place_all(3, 2, [], [(4, 1)]) is None


@pytest.mark.parametrize(("turns", "size"), [(0, (2, 1)), (1, (1, 2)), (2, (2, 1)), (3, (1, 2))])
def test_a_quarter_turn_swaps_width_and_depth(turns, size):
    assert turned(2, 1, turns) == size
