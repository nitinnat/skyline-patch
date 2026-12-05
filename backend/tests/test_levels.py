import pytest

from app.quests.economy import level_need, level_progress


def test_each_level_needs_a_little_more_until_a_week_of_play():
    assert [level_need(level) for level in range(1, 11)] == [90, 136, 174, 207, 236, 264, 289, 313, 315, 315]


@pytest.mark.parametrize(
    ("xp", "progress"),
    [
        (0, (1, 0, 90)),
        (89, (1, 89, 90)),
        (90, (2, 0, 136)),
        (225, (2, 135, 136)),
        (226, (3, 0, 174)),
        (1396, (8, 0, 313)),
        (2024, (10, 0, 315)),
        (2024 + 315 * 10 + 7, (20, 7, 315)),
    ],
)
def test_progress_is_the_level_the_experience_into_it_and_what_it_needs(xp, progress):
    assert level_progress(xp) == progress
