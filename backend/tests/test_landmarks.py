import pytest
from sqlalchemy import select

from app.farm.catalogue import CATALOGUE, LANDMARK_FOR, LANDMARKS
from app.farm.landmarks import grant_landmark
from app.models import Garden
from app.projects.catalogue import PROJECTS
from tests.test_farm_api import FREE, farm, give, place, spots

LANDMARK_PROJECTS = {
    "first_fruits", "herb_shelf", "pollinator_patch", "bird_table", "winter_keeper", "settled_in", "wild_acre",
    "seed_keeper", "tested_first",
}


def test_every_starter_land_seed_and_trial_project_has_its_own_landmark_and_every_landmark_a_project():
    assert set(LANDMARK_FOR) == LANDMARK_PROJECTS <= set(PROJECTS)
    assert len({landmark.key for landmark in LANDMARKS}) == len(LANDMARKS)
    assert not {landmark.key for landmark in LANDMARKS} & {item.key for item in CATALOGUE}


async def test_claiming_puts_the_landmark_in_the_shed_once(session, garden):
    first = await grant_landmark(session, garden, "first_fruits")
    again = await grant_landmark(session, garden, "first_fruits")
    await session.commit()

    assert again.id == first.id
    assert await spots(session) == [("harvest_cairn", None, None)]
    assert await session.scalar(select(Garden.coins)) == 0


@pytest.mark.parametrize("key", [landmark.key for landmark in LANDMARKS])
async def test_a_landmark_cannot_be_bought(client, session, garden, key):
    await give(session, 10_000)

    response = await client.post("/api/farm/buy", json={"item_key": key})

    assert response.status_code == 404 and response.json() == {"detail": "Item not found."}
    assert await spots(session) == []


async def test_the_farm_lists_landmarks_apart_from_the_shop(client, session, garden):
    payload = await farm(client)

    assert [landmark["key"] for landmark in payload["landmarks"]] == [landmark.key for landmark in LANDMARKS]
    assert payload["landmarks"][0] == {
        "key": "harvest_cairn", "name": "Harvest cairn", "price": 0, "level": 0, "walkable": False, "w": 1, "h": 1,
        "season": None, "project": "first_fruits",
    }
    assert not {landmark.key for landmark in LANDMARKS} & {item["key"] for item in payload["catalogue"]}


async def test_an_earned_landmark_is_placed_like_any_piece(client, session, garden, area):
    decoration = await grant_landmark(session, garden, "settled_in")
    await session.commit()

    response = await place(client, decoration, FREE)

    assert response.status_code == 200
    assert await spots(session) == [("milestone", *FREE)]
