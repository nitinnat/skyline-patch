import httpx
import pytest
from sqlalchemy import func, select

from app.catalogue import match_scientific_name
from app.catalogue.lookup import estimate, search_online
from app.catalogue.lookup.estimate import Habit, habit
from app.catalogue.lookup.online import fetch_summary
from app.catalogue.schemas import Form, default_look
from app.catalogue.service import Catalogue
from app.models import CareProfile, Category, Plant
from app.profiles.data import default_profile
from tests.fakes import HANDLERS, INATURALIST_ANSWER, INATURALIST_HOST, WIKIPEDIA_ANSWER, WIKIPEDIA_HOST, refuse, validate_entries
from tests.test_setup_api import catalogue_profile

BASIL_NOTES = ("Basil, also called great basil, is a culinary herb of the family Lamiaceae (mints). "
               "It is a tender plant and is used in cuisines worldwide.")
NUMBERS = ["category", "water_interval_days", "min_temp_f", "max_temp_f", "max_wind_mph"]


def fake_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.mark.parametrize(
    ("name", "category", "form", "min_band", "max_band"),
    [
        ("Tradescantia zebrina", Category.generic, Form.trailing_vine, (45, 60), (90, 105)),
        ("Ocimum basilicum", Category.leafy_herb, Form.bushy_herb, (45, 60), (90, 105)),
        ("Solanum lycopersicum", Category.fruiting, Form.low_fruiting_bush, (45, 60), (90, 100)),
        ("Aloe vera", Category.succulent, Form.rosette_succulent, (35, 50), (100, 115)),
        ("Monstera deliciosa", Category.generic, Form.broadleaf_tropical, (50, 60), (90, 100)),
        ("Crassula ovata", Category.succulent, Form.rosette_succulent, (35, 45), (95, 110)),
        ("Acer palmatum", Category.shrub, Form.small_tree, (-20, 32), (85, 95)),
        ("Ficus elastica", Category.shrub, Form.small_tree, (50, 60), (90, 100)),
        ("Bougainvillea glabra", Category.flowering, Form.climber, (45, 60), (90, 105)),
        ("Murraya koenigii", Category.shrub, Form.upright_shrub, (45, 60), (90, 100)),
        ("Nephrolepis exaltata", Category.generic, Form.fern, (35, 60), (90, 105)),
        ("Phalaenopsis amabilis", Category.flowering, Form.flower_spike, (50, 60), (90, 100)),
        ("Citrus limon", Category.fruiting, Form.small_tree, (35, 50), (95, 105)),
        ("Lavandula angustifolia", Category.leafy_herb, Form.bushy_herb, (-20, 32), (85, 95)),
        ("Narcissus pseudonarcissus", Category.flowering, Form.bulb, (-20, 32), (85, 95)),
        ("Opuntia ficus-indica", Category.succulent, Form.column_cactus, (40, 55), (95, 110)),
    ],
)
def test_estimate_lands_each_species_in_its_category_and_temperature_band(name, category, form, min_band, max_band):
    result = estimate(name)

    assert (result.category, result.form) == (category, form)
    assert min_band[0] <= result.min_temp_f <= min_band[1]
    assert max_band[0] <= result.max_temp_f <= max_band[1]


def test_estimate_details_follow_the_rules():
    aloe, basil, monstera, tomato, bougainvillea = map(
        estimate, ["Aloe vera", "Ocimum basilicum", "Monstera deliciosa", "Solanum lycopersicum", "Bougainvillea glabra"]
    )

    assert (aloe.water_interval_days, aloe.max_wind_mph, aloe.light) == (14, 35, "full_sun")
    assert (basil.water_interval_days, basil.max_wind_mph, basil.light) == (3, 25, "full_sun")
    assert (monstera.water_interval_days, monstera.max_wind_mph, monstera.light) == (3, 20, "part_sun")
    assert (tomato.look.fruit_shape, tomato.look.fruit_color, tomato.look.fruit_unripe_color) == ("round", "#d8322a", "#7fae4a")
    assert (bougainvillea.look.flower_shape, bougainvillea.look.fruit_shape) == ("cluster", "none")
    assert (aloe.look.leaf, aloe.look.flower_shape, aloe.look.fruit_shape) == ("succulent", "none", "none")
    assert estimate("Nephrolepis exaltata").light == "shade"


def test_a_missing_species_gets_the_standard_numbers():
    result = estimate("Imaginaria nonexistens")
    standard = default_profile("Imaginaria nonexistens")

    assert result.matched == "none" and result.light is None
    assert [getattr(result, field) for field in NUMBERS] == [getattr(standard, field) for field in NUMBERS]
    assert (result.form, result.look) == default_look(Category.generic)
    assert estimate("").matched == "none"


def test_a_species_missing_from_a_known_genus_takes_the_genus_botany():
    murraya = estimate("Murraya koenigii")
    bergera = estimate("Bergera koenigii")

    assert (murraya.matched, bergera.matched) == ("genus", "species")
    assert murraya.model_dump(exclude={"matched"}) == bergera.model_dump(exclude={"matched"})


def test_hybrid_marks_ranks_and_case_do_not_matter():
    assert estimate("Mentha × piperita").matched == "species"
    assert estimate("mentha x piperita") == estimate("Mentha × piperita")
    assert estimate("Solanum lycopersicum var. cerasiforme") == estimate("solanum  LYCOPERSICUM")


@pytest.mark.parametrize(
    ("lifeform", "family", "expected"),
    [
        ("succulent subshrub or shrub", "Crassulaceae", Habit.succulent),
        ("perennial", "Cactaceae", Habit.succulent),
        ("climbing shrub or liana", "Nyctaginaceae", Habit.climber),
        ("annual, subshrub or shrub", "Solanaceae", Habit.annual),
        ("scrambling subshrub", "Solanaceae", Habit.subshrub),
        ("shrub or tree", "Rutaceae", Habit.shrub),
        ("hydroannual", "Lythraceae", Habit.annual),
        ("bulbous geophyte", "Amaryllidaceae", Habit.geophyte),
        ("pseudobulbous epiphyte", "Orchidaceae", Habit.epiphyte),
        ("bamboo", "Poaceae", Habit.grass),
        ("perennial", "Poaceae", Habit.grass),
        ("biennial", "Apiaceae", Habit.annual),
        ("", "Rosaceae", Habit.perennial),
    ],
)
def test_life_forms_read_as_habits(lifeform, family, expected):
    assert habit(lifeform, family) is expected


async def test_search_online_asks_for_plants_with_a_generic_client_name():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=INATURALIST_ANSWER)

    async with fake_client(handler) as client:
        candidates = await search_online("basil", client)

    [request] = requests
    assert (request.url.host, request.url.params["q"], request.url.params["taxon_id"]) == (INATURALIST_HOST, "basil", "47126")
    assert request.headers["user-agent"] == "garden-game/0.1"
    assert [candidate.model_dump() for candidate in candidates[:2]] == [
        {"common_name": "Sweet basil", "scientific_name": "Ocimum basilicum", "rank": "species", "inat_id": 61398},
        {"common_name": "basil-thyme", "scientific_name": "Clinopodium acinos", "rank": "species", "inat_id": 204272},
    ]
    assert len(candidates) == 7 and all(candidate.rank == "species" for candidate in candidates)


async def test_search_online_keeps_at_most_eight_and_allows_a_missing_common_name():
    species = {"rank": "variety", "rank_level": 5, "name": "Planta exempla var. alta"}
    answer = {"results": [{**species, "id": n} for n in range(12)]}

    async with fake_client(lambda request: httpx.Response(200, json=answer)) as client:
        candidates = await search_online("planta", client)

    assert [candidate.inat_id for candidate in candidates] == list(range(8))
    assert candidates[0].common_name is None


@pytest.mark.parametrize(
    ("handler", "error"),
    [
        (lambda request: httpx.Response(500), httpx.HTTPStatusError),
        (lambda request: httpx.Response(200, text="<html>busy</html>"), ValueError),
        (refuse, httpx.ConnectError),
    ],
)
async def test_search_online_raises_when_inaturalist_fails(handler, error):
    async with fake_client(handler) as client:
        with pytest.raises(error):
            await search_online("basil", client)


async def test_summary_is_the_first_two_sentences():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=WIKIPEDIA_ANSWER)

    async with fake_client(handler) as client:
        assert await fetch_summary("Ocimum basilicum", client) == BASIL_NOTES

    assert requests[0].url.path == "/api/rest_v1/page/summary/Ocimum_basilicum"
    assert requests[0].headers["user-agent"] == "garden-game/0.1"


async def test_summary_sentences_may_end_in_a_year_but_not_an_author_initial():
    extract = ("Bergera koenigii (L.) Spreng. is a tree in the family Rutaceae. It was first described in 1767. "
               "It is native to Asia.")
    answer = {**WIKIPEDIA_ANSWER, "extract": extract}

    async with fake_client(lambda request: httpx.Response(200, json=answer)) as client:
        assert await fetch_summary("Bergera koenigii", client) == (
            "Bergera koenigii (L.) Spreng. is a tree in the family Rutaceae. It was first described in 1767.")


@pytest.mark.parametrize(
    "answer", [{**WIKIPEDIA_ANSWER, "type": "disambiguation"}, {**WIKIPEDIA_ANSWER, "extract": " "}]
)
async def test_a_page_with_no_summary_is_none(answer):
    async with fake_client(lambda request: httpx.Response(200, json=answer)) as client:
        assert await fetch_summary("Ocimum basilicum", client) is None


@pytest.mark.parametrize(
    ("handler", "error"),
    [
        (lambda request: httpx.Response(404, json={"type": "not_found"}), httpx.HTTPStatusError),
        (lambda request: httpx.Response(200, text="not json"), ValueError),
        (refuse, httpx.ConnectError),
    ],
)
async def test_a_failed_summary_raises(handler, error):
    async with fake_client(handler) as client:
        with pytest.raises(error):
            await fetch_summary("Ocimum basilicum", client)


def plain_entry(key: str, name: str, scientific_name: str) -> dict:
    return {"key": key, "name": name, "scientific_name": scientific_name, "category": "fruiting",
            "water_interval_days": 2, "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, "light": "full_sun",
            "form": "staked_vine", "look": {"leaf": "compound", "leaf_color": "#4f8a3c", "leaf_size": 1.0,
                                             "height_in": 36, "spread_in": 18, "density": 0.7,
                                             "flower_shape": "none", "fruit_shape": "none"}}


def test_a_scientific_name_matches_the_entry_its_common_name_names_else_the_first():
    shelf = Catalogue(validate_entries([
        plain_entry("tomato", "Tomato", "Solanum lycopersicum"),
        plain_entry("roma-tomato", "Roma tomato", "Solanum lycopersicum"),
        plain_entry("apple", "Apple", "Malus domestica"),
    ]))

    assert shelf.match_scientific_name("solanum  Lycopersicum", "Roma tomato").key == "roma-tomato"
    assert shelf.match_scientific_name("Solanum lycopersicum", "Garden tomato").key == "tomato"
    assert shelf.match_scientific_name("Solanum lycopersicum", "Apple").key == "tomato"
    assert shelf.match_scientific_name("Solanum lycopersicum", None).key == "tomato"
    assert shelf.match_scientific_name("Solanum melongena", None) is None


async def test_plant_search_returns_online_candidates(client):
    r = await client.get("/api/plant-search", params={"q": " basil "})

    assert r.status_code == 200 and len(r.json()) == 7
    assert r.json()[0] == {"common_name": "Sweet basil", "scientific_name": "Ocimum basilicum", "rank": "species",
                           "inat_id": 61398}


async def test_plant_search_is_502_when_inaturalist_cannot_be_reached(client, monkeypatch):
    monkeypatch.setitem(HANDLERS, INATURALIST_HOST, refuse)

    r = await client.get("/api/plant-search", params={"q": "basil"})

    assert r.status_code == 502 and r.json() == {"detail": "The online plant search cannot be reached right now."}
    assert (await client.get("/api/plant-search", params={"q": "  "})).json() == []


ONLINE_PICK = {"scientific_name": "Clinopodium acinos", "common_name": "basil-thyme", "inat_id": 204272, "stage": "growing"}


async def test_an_online_pick_gets_an_estimated_profile_with_notes(client, session, pot):
    assert match_scientific_name("Clinopodium acinos", "basil-thyme") is None
    expected = estimate("Clinopodium acinos")

    r = await client.post(f"/api/pots/{pot.id}/plants", json={**ONLINE_PICK, "variety": "Wild"})

    assert r.status_code == 201 and (r.json()["name"], r.json()["variety"]) == ("Basil-thyme", "Wild")
    profile = r.json()["profile"]
    assert (profile["display_name"], profile["estimated"]) == ("Basil-thyme", True)
    assert (profile["catalogue_key"], profile["model"], profile["notes"]) == (None, None, BASIL_NOTES)
    assert [profile[field] for field in NUMBERS] == [expected.model_dump(mode="json")[field] for field in NUMBERS]
    assert (profile["light"], profile["form"]) == (expected.light, expected.form)
    assert {key: value for key, value in profile["look"].items() if value is not None} == expected.look.model_dump(
        mode="json", exclude_none=True)
    assert await session.scalar(select(CareProfile.species_key)) == "clinopodium acinos"

    again = await client.post(f"/api/pots/{pot.id}/plants", json={**ONLINE_PICK, "common_name": None})
    assert again.status_code == 201 and again.json()["profile"]["id"] == profile["id"]
    assert again.json()["name"] == "Clinopodium acinos"
    assert await session.scalar(select(func.count()).select_from(CareProfile)) == 1


async def test_an_online_pick_without_a_summary_has_no_notes(client, pot, monkeypatch):
    monkeypatch.setitem(HANDLERS, WIKIPEDIA_HOST, refuse)

    r = await client.post(f"/api/pots/{pot.id}/plants", json=ONLINE_PICK)

    assert r.status_code == 201
    assert (r.json()["profile"]["notes"], r.json()["profile"]["estimated"]) == (None, True)


async def test_an_online_pick_the_catalogue_knows_uses_the_catalogue_entry(client, pot, monkeypatch):
    monkeypatch.setitem(HANDLERS, WIKIPEDIA_HOST, refuse)
    entry = match_scientific_name("Ocimum basilicum", "Sweet basil")

    r = await client.post(
        f"/api/pots/{pot.id}/plants",
        json={"scientific_name": "Ocimum basilicum", "common_name": "Sweet basil", "inat_id": 61398, "stage": "growing"},
    )

    assert r.status_code == 201 and r.json()["name"] == entry.name
    assert {key: value for key, value in r.json()["profile"].items() if key != "id"} == catalogue_profile(entry.key)


@pytest.mark.parametrize(
    "body",
    [
        {"name": "basil", "scientific_name": "Ocimum basilicum", "stage": "growing"},
        {"catalogue_key": "basil", "scientific_name": "Ocimum basilicum", "stage": "growing"},
        {"scientific_name": " ", "stage": "growing"},
        {"common_name": "Sweet basil", "inat_id": 61398, "stage": "growing"},
    ],
)
async def test_an_online_pick_needs_exactly_one_plant(client, session, pot, body):
    assert (await client.post(f"/api/pots/{pot.id}/plants", json=body)).status_code == 422
    assert await session.scalar(select(func.count()).select_from(Plant)) == 0
