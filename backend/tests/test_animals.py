import asyncio
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.animals.catalogue import ANIMAL
from app.animals.models import AdoptedAnimal
from app.animals.service import MOUSE_NIGHTS, WEEK, catch_chance, mouse_watch, night_out
from app.models import Garden
from tests.test_home import give

CAT = ANIMAL["cat"]


async def adopt(client, species: str = "cat", request_id=None):
    return await client.post("/api/farm/animals/adopt", json={"species": species, "request_id": str(request_id or uuid4())})


async def coins(session) -> int:
    return await session.scalar(select(Garden.coins))


async def test_the_farm_starts_with_its_cat_and_lists_what_can_be_adopted(client, garden):
    read = (await client.get("/api/farm/animals")).json()

    assert read["animals"] == [
        {"key": "cat", "name": "Cat", "price": CAT.price, "level": CAT.level, "cap": 2, "home": 1,
         "plenty": CAT.plenty, "owned": 1}
    ]
    assert (await client.get("/api/farm")).json()["animals"] == {"cat": 1}


async def test_a_second_cat_costs_its_price_and_joins_the_farm(client, session, garden):
    await give(session, CAT.price + 5)

    response = await adopt(client)

    assert response.status_code == 200
    assert response.json()["animals"][0]["owned"] == 2
    assert response.json()["mice"]["cats"] == 2
    assert await coins(session) == 5
    assert (await client.get("/api/farm")).json()["animals"] == {"cat": 2}


async def test_the_cap_holds_however_many_coins_he_has(client, session, garden):
    await give(session, CAT.price * 10)
    await adopt(client)

    refused = await adopt(client)

    assert refused.status_code == 409
    assert refused.json() == {"detail": "Two cats have the farm covered."}
    assert await coins(session) == CAT.price * 9


async def test_two_adoptions_at_once_never_pass_the_cap(client, session, garden):
    await give(session, CAT.price * 10)

    answers = await asyncio.gather(adopt(client), adopt(client))

    assert sorted(answer.status_code for answer in answers) == [200, 409]
    assert await session.scalar(select(func.count(AdoptedAnimal.id))) == 1
    assert await coins(session) == CAT.price * 9


async def test_the_same_adoption_sent_twice_pays_once(client, session, garden):
    await give(session, CAT.price * 3)
    request_id = uuid4()

    first, second = await adopt(client, request_id=request_id), await adopt(client, request_id=request_id)

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert await coins(session) == CAT.price * 2


async def test_an_adoption_waits_for_the_level_and_the_coins(client, session, garden):
    await give(session, CAT.price, level=CAT.level - 1)
    assert (await adopt(client)).json() == {"detail": f"Unlocks at level {CAT.level}."}

    await give(session, CAT.price - 1)
    assert (await adopt(client)).json() == {"detail": "Not enough coins."}
    assert await session.scalar(select(func.count(AdoptedAnimal.id))) == 0


@pytest.mark.parametrize("body", [{"species": "dragon"}, {"species": "x" * 41}, {"species": 3}, {}, {"species": "cat", "request_id": "no"}])
async def test_a_bad_adoption_is_refused_with_a_4xx(client, session, garden, body):
    await give(session, CAT.price)

    response = await client.post("/api/farm/animals/adopt", json=body)

    assert 400 <= response.status_code < 500
    assert await coins(session) == CAT.price


def test_a_second_cat_adds_less_than_the_first_and_a_cat_always_keeps_watch():
    assert catch_chance(1) == pytest.approx(0.6)
    assert catch_chance(2) == pytest.approx(0.84)
    assert catch_chance(2) - catch_chance(1) < catch_chance(1)


def test_mice_come_on_about_one_night_in_three_and_a_second_cat_only_turns_misses_into_catches():
    nights = [date(2026, 1, 1).fromordinal(date(2026, 1, 1).toordinal() + day) for day in range(3000)]
    one, two = ([night_out(1, night, cats) for night in nights] for cats in (1, 2))

    assert sum(night["mouse"] for night in one) / len(nights) == pytest.approx(MOUSE_NIGHTS, abs=0.03)
    assert [night["mouse"] for night in one] == [night["mouse"] for night in two]
    assert all(b["caught"] for a, b in zip(one, two, strict=True) if a["caught"])
    assert sum(b["caught"] for b in two) > sum(a["caught"] for a in one)


async def test_the_mouse_watch_reads_the_last_week_the_same_every_time(client, garden):
    first, again = [(await client.get("/api/farm/animals")).json()["mice"] for _ in range(2)]

    assert first == again
    assert len(first["nights"]) == WEEK
    assert first["caught"] == sum(night["caught"] for night in first["nights"])
    assert all(night["mouse"] or not night["caught"] for night in first["nights"])


def test_tonight_says_whether_a_mouse_comes_and_the_morning_after_agrees():
    days = [date(2026, 3, 1).fromordinal(date(2026, 3, 1).toordinal() + day) for day in range(60)]
    for today in days:
        tomorrow = date.fromordinal(today.toordinal() + 1)
        assert mouse_watch(1, today, 1)["tonight"] == mouse_watch(1, tomorrow, 1)["nights"][0]["mouse"]
    assert any(mouse_watch(1, today, 1)["tonight"] for today in days)
    assert not all(mouse_watch(1, today, 1)["tonight"] for today in days)
