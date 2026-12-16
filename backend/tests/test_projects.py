import logging
from collections import Counter
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.beds.rules import Start
from app.catalogue import get
from app.farm.broods import Brood
from app.farm.sketches import Act
from app.farm.visitors import Body
from app.hive.models import Hive
from app.interior.models import OwnedFurniture
from app.models import (
    Category, Garden, LandPlot, Limit, LogAction, OwnedDecoration, Plant, Quest, QuestKind, QuestStatus, Sighting,
    Stage,
)
from app.projects.catalogue import PROJECTS, Step, StepKind
from app.farm.landmarks import raise_pavilion
from app.projects.models import ProjectClaim
from app.projects.progress import Facts, have, last_run, seasons_kept, status
from app.season import Season
from app.trials.growth import finished_on
from app.trials.models import TrialBed, TrialPlanting, TrialRecord
from app.workshop.models import Frame
from app.workshop.rack_models import DriedPiece
from tests.conftest import DEFAULT_NOW
from tests.test_farm_api import spots
from tests.test_journal import at, log
from tests.test_kitchen_book import make
from tests.test_larder import planted
from tests.test_sketches import weather
from tests.test_today import today

NORTH, SOUTH = 40.0, -35.0
TODAY = date(2026, 1, 15)


def facts(**fields) -> Facts:
    return Facts(NORTH, **fields)


def test_harvest_plants_counts_each_plant_once_and_only_its_category():
    picks = ((1, Category.leafy_herb, TODAY), (1, Category.leafy_herb, TODAY), (2, Category.fruiting, TODAY),
             (3, Category.leafy_herb, TODAY))

    assert have(Step(StepKind.harvest_plants, 3, ""), facts(harvests=picks), None) == 3
    assert have(Step(StepKind.harvest_plants, 3, "", category=Category.leafy_herb), facts(harvests=picks), None) == 2


def test_first_flowers_count_within_one_years_spring_and_summer():
    step = Step(StepKind.first_flowers, 4, "", seasons=(Season.spring, Season.summer))
    flowers = ((1, date(2026, 4, 2)), (2, date(2026, 7, 9)), (3, date(2026, 10, 1)), (4, date(2027, 5, 1)),
               (5, date(2027, 6, 3)), (6, date(2027, 8, 30)))

    assert have(step, facts(flowers=flowers), None) == 3
    assert have(Step(StepKind.first_flowers, 4, ""), facts(flowers=flowers), None) == 6


def test_visitors_met_by_body():
    met = ((Body.bird, TODAY), (Body.bee, TODAY), (Body.bird, TODAY))

    assert have(Step(StepKind.visitors_met, 5, "", body=Body.bird), facts(met=met), None) == 2
    assert have(Step(StepKind.visitors_met, 5, ""), facts(met=met), None) == 3


def test_pieces_placed_and_frost_nights_within_the_window():
    nights = frozenset({date(2025, 11, 30), date(2025, 12, 1), date(2026, 2, 28), date(2026, 3, 1)})
    window = (date(2025, 12, 1), date(2026, 3, 1))

    assert have(Step(StepKind.pieces_placed, 6, ""), facts(placed=4), window) == 4
    assert have(Step(StepKind.frost_nights_sheltered, 5, ""), facts(frost_nights=nights), window) == 2


def test_plants_logged_counts_each_plant_once_by_its_actions_and_category():
    logs = ((1, Category.leafy_herb, LogAction.picked, TODAY), (1, Category.leafy_herb, LogAction.picked, TODAY),
            (2, Category.fruiting, LogAction.picked, TODAY), (3, Category.fruiting, LogAction.sown, TODAY),
            (4, Category.fruiting, LogAction.picked, date(2025, 11, 30)))

    assert have(Step(StepKind.plants_logged, 3, "", actions=(LogAction.picked,)), facts(logs=logs), None) == 3
    assert have(
        Step(StepKind.plants_logged, 3, "", actions=(LogAction.picked,)), facts(logs=logs), (TODAY, TODAY + timedelta(1))
    ) == 2
    assert have(
        Step(StepKind.plants_logged, 3, "", category=Category.fruiting, actions=(LogAction.picked, LogAction.sown)),
        facts(logs=logs), None,
    ) == 3


def test_butterflies_raised_and_nest_box_fledglings_count_within_the_window_and_honey_jars_count_whole():
    window = (date(2026, 6, 1), date(2026, 9, 1))
    days = (date(2026, 5, 31), date(2026, 6, 1), date(2026, 8, 31), date(2026, 9, 1))

    assert have(Step(StepKind.butterflies_raised, 2, ""), facts(raised=days), window) == 2
    assert have(Step(StepKind.butterflies_raised, 2, ""), facts(raised=days), None) == 4
    assert have(Step(StepKind.nest_box_fledglings, 2, ""), facts(fledged=days[:3]), window) == 2
    assert have(Step(StepKind.honey_jars, 6, ""), facts(honey_jars=4), window) == 4


def test_meadows_sown_and_trials_finished_count_within_the_window():
    window = (date(2026, 6, 1), date(2026, 9, 1))
    days = (date(2026, 5, 31), date(2026, 6, 1), date(2026, 8, 31), date(2026, 9, 1))

    assert have(Step(StepKind.meadow_sown, 1, ""), facts(meadows=days), window) == 2
    assert have(Step(StepKind.meadow_sown, 1, ""), facts(meadows=days), None) == 4
    assert have(Step(StepKind.trials_finished, 2, ""), facts(trials=days[1:]), window) == 2
    assert have(Step(StepKind.trials_finished, 2, ""), facts(trials=days[1:]), None) == 3


def test_behaviours_sketched_counts_the_named_acts_or_those_kept_on_a_day_of_measurable_rain():
    sketches = ((Act.sing, TODAY, 0.0), (Act.sing, TODAY, None), (Act.preen, TODAY, 0.01), (Act.croak, TODAY, 0.3),
                (Act.dig, TODAY, 0.009), (Act.sing, date(2025, 11, 30), 0.2))

    assert have(Step(StepKind.behaviours_sketched, 5, "", acts=(Act.sing,)), facts(sketches=sketches), None) == 3
    assert have(Step(StepKind.behaviours_sketched, 3, "", wet=True), facts(sketches=sketches), None) == 3
    assert have(
        Step(StepKind.behaviours_sketched, 3, "", wet=True), facts(sketches=sketches), (TODAY, TODAY + timedelta(1))
    ) == 2
    assert status(PROJECTS["morning_person"], facts(sketches=sketches), TODAY).steps == ((3, 5),)
    assert status(PROJECTS["wet_weather"], facts(sketches=sketches), TODAY).complete is True


def test_a_trial_finishes_at_its_plants_harvest_age_or_else_its_first_flowers_from_the_day_it_went_in():
    assert finished_on(get("okra"), Start(TODAY, None)) == TODAY + timedelta(days=62)
    assert finished_on(get("okra"), Start(None, TODAY)) == TODAY + timedelta(days=62)
    assert finished_on(get("chayote"), Start(TODAY, None)) == TODAY + timedelta(days=45)
    assert finished_on(get("ajwain"), Start(TODAY, None)) is None


def test_seed_keeper_counts_each_plant_saved_from_once():
    saved = tuple((plant, Category.flowering, LogAction.seed_saved, TODAY) for plant in (1, 1, 2, 3))
    picked = ((4, Category.flowering, LogAction.picked, TODAY),)

    assert status(PROJECTS["seed_keeper"], facts(logs=saved[:3] + picked), TODAY).steps == ((2, 3),)
    assert status(PROJECTS["seed_keeper"], facts(logs=saved), TODAY).complete is True


def test_jars_made_counts_every_batch_and_methods_made_each_method_once_within_the_window():
    jars = (("pesto", date(2026, 6, 1)), ("pesto", date(2026, 7, 2)), ("dried-herbs", date(2026, 8, 31)),
            ("marmalade", date(2026, 9, 1)))
    summer = (date(2026, 6, 1), date(2026, 9, 1))

    assert have(Step(StepKind.jars_made, 12, ""), facts(jars=jars), None) == 4
    assert have(Step(StepKind.jars_made, 12, ""), facts(jars=jars), summer) == 3
    assert have(Step(StepKind.methods_made, 5, ""), facts(jars=jars), None) == 3
    assert have(Step(StepKind.methods_made, 5, ""), facts(jars=jars), summer) == 2


def test_pieces_made_counts_each_piece_of_its_kind_or_the_seasons_it_was_made_in():
    made = (("frame", date(2026, 5, 1)), ("frame", date(2026, 5, 2)), ("wreath", date(2026, 4, 1)),
            ("wreath", date(2026, 10, 1)), ("wreath", date(2027, 4, 1)), ("bunch", date(2026, 7, 1)))
    spring = (date(2026, 3, 1), date(2026, 6, 1))

    assert have(Step(StepKind.pieces_made, 3, "", piece="frame"), facts(made=made), None) == 2
    assert have(Step(StepKind.pieces_made, 3, "", piece="wreath"), facts(made=made), spring) == 1
    assert have(Step(StepKind.pieces_made, 4, "", piece="wreath", each_season=True), facts(made=made), None) == 2


def test_four_doors_takes_a_wreath_in_each_season_over_any_years_and_a_wall_of_flowers_three_frames():
    wreaths = tuple(("wreath", day) for day in (date(2026, 4, 1), date(2026, 7, 1), date(2026, 10, 1)))
    winter = (*wreaths, ("wreath", date(2028, 1, 10)))
    frames = (("frame", TODAY),) * 3

    assert status(PROJECTS["four_doors"], facts(made=wreaths), TODAY).steps == ((3, 4),)
    assert status(PROJECTS["four_doors"], facts(made=winter), date(2028, 2, 1)).complete is True
    assert status(PROJECTS["four_doors"], Facts(SOUTH, made=winter), date(2028, 2, 1)).complete is True
    assert status(PROJECTS["wall_of_flowers"], facts(made=frames[:2] + wreaths), TODAY).steps == ((2, 3),)
    assert status(PROJECTS["wall_of_flowers"], facts(made=frames), TODAY).complete is True


def test_a_shelf_of_summer_takes_five_methods_in_one_summer_and_comes_back_the_next():
    methods = ("pesto", "dried-herbs", "herb-vinegar", "pickled-peppers", "tomato-sauce")
    jars = tuple((method, date(2026, 7, day)) for day, method in enumerate(methods, 1))
    shelf = PROJECTS["shelf_of_summer"]

    states = [status(shelf, facts(jars=jars), day) for day in (date(2026, 8, 1), date(2027, 1, 5), date(2027, 6, 2))]
    spread = status(shelf, facts(jars=(*jars[:4], ("tomato-sauce", date(2026, 9, 2)))), date(2026, 9, 3))

    assert [(state.complete, state.year, state.in_season, state.steps) for state in states] == [
        (True, 2026, True, ((5, 5),)), (True, 2026, False, ((5, 5),)), (False, 2027, True, ((0, 5),)),
    ]
    assert (spread.complete, spread.steps) == (False, ((4, 5),))


def test_a_seasonal_project_rolls_over_to_a_fresh_run_each_year_and_an_unfinished_one_only_rests():
    basket = PROJECTS["summer_basket"]
    picks = tuple((plant, Category.fruiting, LogAction.picked, date(2026, 7, plant)) for plant in range(1, 5))
    half = picks[:2]

    finished = [status(basket, facts(logs=picks), day) for day in (date(2026, 8, 1), date(2027, 1, 5), date(2027, 6, 2))]
    unfinished = [status(basket, facts(logs=half), day) for day in (date(2026, 9, 1), date(2027, 5, 31), date(2027, 6, 1))]

    assert [(state.complete, state.year, state.in_season, state.steps) for state in finished] == [
        (True, 2026, True, ((4, 4),)), (True, 2026, False, ((4, 4),)), (False, 2027, True, ((0, 4),)),
    ]
    assert [(state.complete, state.year, state.in_season, state.steps) for state in unfinished] == [
        (False, 2026, False, ((2, 4),)), (False, 2026, False, ((2, 4),)), (False, 2027, True, ((0, 4),)),
    ]


def test_a_seasons_last_run_is_the_one_under_way_or_else_the_one_just_past():
    assert last_run(Season.winter, TODAY, NORTH) == (date(2025, 12, 1), date(2026, 3, 1))
    assert last_run(Season.winter, date(2026, 12, 1), NORTH) == (date(2026, 12, 1), date(2027, 3, 1))
    assert last_run(Season.winter, date(2026, 11, 30), NORTH) == (date(2025, 12, 1), date(2026, 3, 1))
    assert last_run(Season.winter, TODAY, SOUTH) == (date(2025, 6, 1), date(2025, 9, 1))
    assert last_run(Season.spring, TODAY, NORTH) == (date(2025, 3, 1), date(2025, 6, 1))


def test_a_seasonal_project_is_keyed_by_its_winter_and_a_finished_one_waits_after_the_season_ends():
    keeper = PROJECTS["winter_keeper"]
    nights = frozenset(date(2025, 12, day) for day in range(10, 15))

    during = status(keeper, facts(frost_nights=nights), TODAY)
    after = status(keeper, facts(frost_nights=nights), date(2026, 4, 1))
    next_winter = status(keeper, facts(frost_nights=nights), date(2026, 12, 2))

    assert (during.complete, during.year, during.in_season, during.steps) == (True, 2025, True, ((5, 5),))
    assert (after.complete, after.year, after.in_season) == (True, 2025, False)
    assert (next_winter.complete, next_winter.year, next_winter.in_season, next_winter.steps) == (
        False, 2026, True, ((0, 5),)
    )


def test_projects_without_a_season_run_once_and_cap_their_count_at_the_target():
    settled = status(PROJECTS["settled_in"], facts(placed=9), TODAY)

    assert (settled.complete, settled.year, settled.in_season, settled.steps) == (True, None, True, ((6, 6),))


def test_the_starter_seasonal_and_kitchen_projects_each_have_a_purse_of_60_to_400():
    seasons = Counter(project.season for project in PROJECTS.values())

    assert seasons == {None: 16, Season.spring: 3, Season.summer: 4, Season.autumn: 3, Season.winter: 3}
    assert all(60 <= project.purse <= 400 and len(key) <= 40 for key, project in PROJECTS.items())


async def herbs(session, pot, plant, picked: int) -> None:
    plants = [plant]
    for n in range(picked - 1):
        plants.append(Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name=f"herb {n}", stage=plant.stage))
        session.add(plants[-1])
    await session.commit()
    for n, herb in enumerate(plants[:picked]):
        await log(session, pot, LogAction.picked, at(TODAY - timedelta(days=n + 1)), plant=herb)


async def projects(client) -> dict[str, dict]:
    response = await client.get("/api/projects")
    assert response.status_code == 200, response.text
    return {project["key"]: project for project in response.json()}


async def test_every_project_starts_at_nothing(client, garden):
    listed = await projects(client)

    assert list(listed) == list(PROJECTS)
    assert listed["bird_table"] == {
        "key": "bird_table", "name": "Bird Table", "blurb": "Meet five kinds of bird on the farm.", "season": None,
        "purse": 250, "steps": [{"label": "Birds met", "have": 0, "need": 5}], "complete": False, "claimed": False,
        "claimed_on": None, "in_season": True,
    }
    assert (listed["winter_keeper"]["season"], listed["winter_keeper"]["in_season"]) == ("winter", True)


async def test_progress_reads_picks_sightings_pieces_and_frost_nights(client, session, garden, pot, plant):
    await herbs(session, pot, plant, 2)
    session.add_all([
        Sighting(garden_id=garden.id, kind="blue_jay", first_seen_at=DEFAULT_NOW),
        Sighting(garden_id=garden.id, kind="honeybee", first_seen_at=DEFAULT_NOW),
        OwnedDecoration(garden_id=garden.id, item_key="bench", x=2, y=3),
        OwnedDecoration(garden_id=garden.id, item_key="lantern"),
        *(
            Quest(garden_id=garden.id, day=TODAY - timedelta(days=n), kind=QuestKind.protect, pot_id=pot.id,
                  plant_id=plant.id, reason="Frost", reward_coins=5, status=QuestStatus.done, answer="done",
                  cause=cause)
            for n, cause in enumerate((Limit.cold, Limit.cold, Limit.wind))
        ),
    ])
    await session.commit()

    listed = await projects(client)

    assert {key: [step["have"] for step in project["steps"]] for key, project in listed.items()} == {
        "first_fruits": [2], "herb_shelf": [2], "pollinator_patch": [0], "bird_table": [1], "winter_keeper": [2],
        "settled_in": [1], "seed_tray": [0, 0], "moving_on": [0], "spring_blossom": [0], "summer_basket": [0],
        "fruit_bowl": [0], "cut_and_come_again": [0], "seed_heads": [0], "first_frost": [0], "last_of_the_harvest": [0],
        "windowsill_herbs": [2], "early_starts": [0], "shelf_of_summer": [0], "well_stocked": [0], "wild_acre": [0],
        "seed_keeper": [0], "tested_first": [0], "wall_of_flowers": [0], "four_doors": [0], "morning_person": [0],
        "wet_weather": [0],
        "raised_here": [0], "full_nest": [0], "honey_shelf": [0],
    }


async def trial(session, garden, key: str, sown_on: date) -> None:
    bed = OwnedDecoration(garden_id=garden.id, item_key="veg_bed_4x4", x=0, y=0)
    session.add(bed)
    await session.flush()
    session.add(TrialBed(decoration_id=bed.id))
    await session.flush()
    session.add(TrialPlanting(decoration_id=bed.id, catalogue_key=key, x=0, y=0, w=1, h=1, count=1, sown_on=sown_on))
    await session.commit()


async def test_progress_reads_meadows_sown_seed_saved_and_trials_at_harvest_age(client, session, garden, pot, plant):
    session.add_all([
        LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW, future="meadow", sown_on=TODAY),
        LandPlot(garden_id=garden.id, plot_key="brook_clearing", bought_at=DEFAULT_NOW, future="meadow"),
    ])
    await log(session, pot, LogAction.seed_saved, at(TODAY - timedelta(days=3)), plant=plant)
    await log(session, pot, LogAction.seed_saved, at(TODAY - timedelta(days=2)), plant=plant)
    for key, days in (("okra", 62), ("okra", 61), ("ajwain", 400)):
        await trial(session, garden, key, TODAY - timedelta(days=days))

    listed = await projects(client)

    assert [listed[key]["steps"][0]["have"] for key in ("wild_acre", "seed_keeper", "tested_first")] == [1, 1, 1]


async def test_an_ended_trial_counts_from_its_record_if_it_reached_harvest_age_before_it_was_ended(
    client, session, garden
):
    sown = TODAY - timedelta(days=100)
    session.add_all([
        TrialRecord(
            garden_id=garden.id, catalogue_key="okra", name="Okra", count=1, sown_on=sown, ended_on=ended,
            verdict="well", reasons=[],
        )
        for ended in (sown + timedelta(days=62), sown + timedelta(days=61), TODAY)
    ])
    await session.commit()

    assert (await projects(client))["tested_first"]["steps"][0]["have"] == 2


async def test_tested_first_pays_its_purse_once_and_puts_the_trial_board_in_the_shed(client, session, garden):
    for days in (70, 90):
        await trial(session, garden, "okra", TODAY - timedelta(days=days))

    first = await client.post("/api/projects/tested_first/claim")
    second = await client.post("/api/projects/tested_first/claim")

    assert first.status_code == 200, first.text
    assert (first.json()["coins_earned"], first.json()["message"]) == (300, "Tested First done. +300 coins.")
    assert second.status_code == 409
    assert await session.scalar(select(Garden.coins)) == 300
    assert "trial_board" in (await session.scalars(select(OwnedDecoration.item_key))).all()


async def test_frames_and_wreaths_made_at_the_bench_count_and_a_wall_of_flowers_pays_once(client, session, garden):
    for day in (TODAY, TODAY - timedelta(days=40)):
        furniture = OwnedFurniture(garden_id=garden.id, item_key="pressed_frame")
        session.add(furniture)
        await session.flush()
        session.add(Frame(garden_id=garden.id, furniture_id=furniture.id, made_on=day))
    session.add_all([
        DriedPiece(garden_id=garden.id, kind="wreath", season="2025-autumn", made_on=date(2025, 10, 3)),
        DriedPiece(garden_id=garden.id, kind="wreath", season="2025-winter", made_on=date(2026, 1, 2)),
        DriedPiece(garden_id=garden.id, kind="bunch", season="2025-summer", made_on=date(2025, 7, 2)),
    ])
    await session.commit()

    listed = await projects(client)

    assert listed["wall_of_flowers"]["steps"] == [{"label": "Frames made", "have": 2, "need": 3}]
    assert listed["four_doors"]["steps"] == [{"label": "Seasons with a wreath", "have": 2, "need": 4}]
    assert (await client.post("/api/projects/wall_of_flowers/claim")).status_code == 409

    furniture = OwnedFurniture(garden_id=garden.id, item_key="pressed_frame")
    session.add(furniture)
    await session.flush()
    session.add(Frame(garden_id=garden.id, furniture_id=furniture.id, made_on=TODAY))
    await session.commit()
    first = await client.post("/api/projects/wall_of_flowers/claim")
    second = await client.post("/api/projects/wall_of_flowers/claim")

    assert first.status_code == 200, first.text
    assert first.json()["message"] == "A Wall of Flowers done. +150 coins."
    assert second.status_code == 409
    assert await session.scalar(select(Garden.coins)) == 150


@pytest.mark.usefixtures(weather.__name__)
async def test_dawn_songs_and_acts_sketched_in_rain_count_and_morning_person_pays_once(client, session, garden):
    for visitor in ("american_robin", "northern_cardinal", "song_sparrow", "house_wren", "eastern_bluebird"):
        response = await client.post("/api/farm/sketches", json={"visitor_key": visitor, "act": "sing"})
        assert response.status_code == 201, response.text

    listed = await projects(client)
    first = await client.post("/api/projects/morning_person/claim")
    second = await client.post("/api/projects/morning_person/claim")

    assert listed["morning_person"]["steps"] == [{"label": "Dawn songs sketched", "have": 5, "need": 5}]
    assert listed["wet_weather"]["steps"][0]["have"] == 3
    assert (first.status_code, first.json()["message"]) == (200, "Morning Person done. +200 coins.")
    assert second.status_code == 409
    assert await session.scalar(select(Garden.coins)) == 200


async def test_acts_sketched_without_stored_rain_do_not_count_as_wet(client, garden):
    for visitor, act in (("american_toad", "croak"), ("gray_squirrel", "dig"), ("monarch", "bask")):
        await client.post("/api/farm/sketches", json={"visitor_key": visitor, "act": act})

    listed = await projects(client)

    assert (listed["wet_weather"]["steps"][0]["have"], listed["wet_weather"]["complete"]) == (0, False)


async def test_batches_made_in_the_kitchen_count_for_the_kitchen_projects(client, session, pot):
    basil = await planted(client, session, pot, "basil")
    await log(session, pot, LogAction.picked, at(TODAY - timedelta(days=1)), basil, amount=3)
    for method in ("dried-herbs", "dried-herbs", "herb-vinegar"):
        assert (await make(client, method, "basil")).status_code == 201

    listed = await projects(client)

    assert listed["well_stocked"]["steps"] == [{"label": "Batches made", "have": 3, "need": 12}]
    assert (listed["shelf_of_summer"]["steps"][0]["have"], listed["shelf_of_summer"]["in_season"]) == (0, False)


async def test_progress_reads_butterflies_raised_fledglings_and_honey_jars(client, session, garden, plant):
    session.add_all([
        Brood(garden_id=garden.id, kind="monarch", plant_id=plant.id, laid_on=TODAY - timedelta(days=40),
              laid_at=at(TODAY - timedelta(days=40)), emerged_on=TODAY - timedelta(days=5)),
        Brood(garden_id=garden.id, kind="cabbage_white", plant_id=plant.id, laid_on=TODAY - timedelta(days=3),
              laid_at=at(TODAY - timedelta(days=3))),
        Sighting(garden_id=garden.id, kind="house_wren_fledgling", first_seen_at=DEFAULT_NOW),
        Sighting(garden_id=garden.id, kind="house_wren", first_seen_at=DEFAULT_NOW),
        Hive(garden_id=garden.id, since=TODAY, honey=0.5, jars=4),
    ])
    await session.commit()

    listed = await projects(client)

    assert [listed[key]["steps"][0]["have"] for key in ("raised_here", "full_nest", "honey_shelf")] == [1, 1, 4]


async def test_claiming_pays_the_purse_once_through_a_project_quest(client, session, garden, pot, plant, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await herbs(session, pot, plant, 3)

    assert (await projects(client))["herb_shelf"]["complete"] is True
    first = await client.post("/api/projects/herb_shelf/claim")
    second = await client.post("/api/projects/herb_shelf/claim")

    assert first.status_code == 200, first.text
    body = first.json()
    assert (body["coins_earned"], body["coins"], body["xp"], body["message"]) == (200, 200, 200, "Herb Shelf done. +200 coins.")
    assert (body["project"]["claimed"], body["project"]["claimed_on"]) == (True, TODAY.isoformat())
    assert (second.status_code, second.json()) == (409, {"detail": "This project is already claimed."})
    assert tuple((await session.execute(select(Garden.coins, Garden.xp))).one()) == (200, 200)
    quest = (await session.scalars(select(Quest))).one()
    assert (quest.kind, quest.pot_id, quest.plant_id, quest.status, quest.paid, quest.reward_coins, quest.day) == (
        QuestKind.project, None, None, QuestStatus.done, True, 200, TODAY,
    )
    assert "[claim_project] garden=1 key=herb_shelf purse=200 year=None quest=1" in caplog.messages
    assert (await projects(client))["herb_shelf"]["claimed_on"] == TODAY.isoformat()
    assert "project" not in {quest["kind"] for quest in (await today(client))["quests"]}
    assert (await session.scalars(select(OwnedDecoration.item_key))).all() == ["herb_drying_frame"]


async def test_an_unfinished_project_cannot_be_claimed(client, session, garden, pot, plant):
    await herbs(session, pot, plant, 2)

    response = await client.post("/api/projects/herb_shelf/claim")

    assert (response.status_code, response.json()) == (409, {"detail": "This project is not finished yet."})
    assert await session.scalar(select(Garden.coins)) == 0


async def test_an_unknown_project_is_not_found_and_never_echoed(client, garden):
    unknown = await client.post("/api/projects/<b>made_up<b>/claim")
    too_long = await client.post(f"/api/projects/{'x' * 41}/claim")

    assert (unknown.status_code, unknown.json()) == (404, {"detail": "Project not found."})
    assert too_long.status_code == 422
    assert "x" * 41 not in too_long.text


async def test_seasonal_progress_reads_this_winters_sowings_and_picks(client, session, garden, pot, plant):
    await herbs(session, pot, plant, 2)
    await log(session, pot, LogAction.sown, at(TODAY), plant=plant)
    await log(session, pot, LogAction.sown, at(date(2025, 11, 20)), plant=plant)
    await log(session, pot, LogAction.grew, at(TODAY), plant=plant, note=Stage.blooming)
    await log(session, pot, LogAction.grew, at(TODAY), plant=plant, note=Stage.growing)

    listed = await projects(client)

    assert {key: [step["have"] for step in listed[key]["steps"]] for key in ("early_starts", "windowsill_herbs")} == {
        "early_starts": [1], "windowsill_herbs": [2],
    }
    assert (listed["spring_blossom"]["in_season"], listed["spring_blossom"]["complete"]) == (False, False)


async def test_a_seasonal_project_pays_its_purse_and_lays_the_pavilions_footings(client, session, garden, pot, plant):
    await herbs(session, pot, plant, 2)

    response = await client.post("/api/projects/windowsill_herbs/claim")

    assert response.status_code == 200, response.text
    assert response.json()["coins_earned"] == 60
    assert response.json()["message"] == "Windowsill Herbs done. +60 coins. The pavilion's footings are down."
    assert await spots(session) == [("pavilion_1", None, None)]


async def test_claiming_a_starter_project_puts_its_landmark_in_the_shed(client, session, garden, pot, plant):
    await herbs(session, pot, plant, 3)

    response = await client.post("/api/projects/herb_shelf/claim")

    assert response.status_code == 200, response.text
    assert (await session.scalars(select(OwnedDecoration.item_key))).all() == ["herb_drying_frame"]


def test_the_garden_year_keeps_each_seasons_first_claim_and_never_loses_one():
    claims = {
        ("seed_tray", 2024): date(2024, 4, 2),
        ("moving_on", 2025): date(2025, 3, 30),
        ("first_fruits", None): date(2024, 3, 1),
        ("windowsill_herbs", 2025): date(2026, 1, 10),
        ("seed_tray", 2025): date(2025, 4, 20),
    }

    assert seasons_kept(claims) == {Season.spring: date(2024, 4, 2), Season.winter: date(2026, 1, 10)}
    assert seasons_kept({}) == {}


async def test_the_garden_year_lists_the_four_seasons_and_the_pavilions_stage(client, session, garden):
    assert (await client.get("/api/projects/year")).json() == {
        "stage": 0, "seasons": [{"season": season, "kept_on": None} for season in Season],
    }
    session.add_all([
        ProjectClaim(garden_id=garden.id, key="seed_tray", year=2025, claimed_on=date(2025, 4, 2)),
        ProjectClaim(garden_id=garden.id, key="last_of_the_harvest", year=2025, claimed_on=date(2025, 10, 9)),
        ProjectClaim(garden_id=garden.id, key="herb_shelf", year=None, claimed_on=date(2025, 6, 1)),
    ])
    await session.commit()

    response = await client.get("/api/projects/year")

    assert response.status_code == 200
    assert response.json() == {
        "stage": 2,
        "seasons": [
            {"season": "spring", "kept_on": "2025-04-02"}, {"season": "summer", "kept_on": None},
            {"season": "autumn", "kept_on": "2025-10-09"}, {"season": "winter", "kept_on": None},
        ],
    }


async def test_a_new_seasons_claim_raises_the_pavilion_and_another_in_a_kept_season_does_not(client, session, garden, pot,
                                                                                           plant):
    session.add(ProjectClaim(garden_id=garden.id, key="summer_basket", year=2025, claimed_on=date(2025, 7, 2)))
    await session.commit()
    await herbs(session, pot, plant, 2)

    raised = await client.post("/api/projects/windowsill_herbs/claim")

    assert raised.json()["message"].endswith(" The pavilion's frame is up.")
    assert await spots(session) == [("pavilion_2", None, None)]
    session.add(ProjectClaim(garden_id=garden.id, key="early_starts", year=2025, claimed_on=date(2026, 1, 2)))
    await session.commit()
    assert not await raise_pavilion(session, garden, 2)


async def test_the_pavilion_rises_in_place_on_the_spot_it_was_set_out_on(session, garden):
    assert await raise_pavilion(session, garden, 1)
    pavilion = await session.scalar(select(OwnedDecoration))
    pavilion.x, pavilion.y = 4, 6
    await session.commit()

    assert await raise_pavilion(session, garden, 4)
    await session.commit()

    assert await spots(session) == [("pavilion_4", 4, 6)]
    assert await session.scalar(select(Garden.coins)) == 0
