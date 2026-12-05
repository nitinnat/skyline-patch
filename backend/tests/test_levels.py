import pytest

from app.quests.economy import level_need, level_progress


def test_each_level_needs_a_little_more_until_a_week_of_play():
    assert [level_need(level) for level in range(1, 11)] == [160, 243, 309, 315, 315, 315, 315, 315, 315, 315]


@pytest.mark.parametrize(
    ("xp", "progress"),
    [
        (0, (1, 0, 160)),
        (159, (1, 159, 160)),
        (160, (2, 0, 243)),
        (402, (2, 242, 243)),
        (403, (3, 0, 309)),
        (712, (4, 0, 315)),
        (2602, (10, 0, 315)),
        (2602 + 315 * 10 + 7, (20, 7, 315)),
    ],
)
def test_progress_is_the_level_the_experience_into_it_and_what_it_needs(xp, progress):
    assert level_progress(xp) == progress
