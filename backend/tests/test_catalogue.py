import json
from itertools import pairwise

import pytest

from app.catalogue.schemas import Life, Look, WholePlant, default_look
from app.catalogue import get, match_name, search
from app.catalogue.harvest import Harvest, ends_with_harvest, harvest_of
from app.catalogue.service import PLANTS_DIR, Catalogue, catalogue, load_entries
from app.models import Category
from tests.fakes import OWNERS_PLANTS, validate_entries

TOMATO = {
    "key": "tomato-cherry",
    "name": "Cherry tomato",
    "scientific_name": "Solanum lycopersicum var. cerasiforme",
    "aliases": ["cherry tomatoes", "tamatar"],
    "category": "fruiting",
    "water_interval_days": 2,
    "min_temp_f": 50,
    "max_temp_f": 95,
    "max_wind_mph": 25,
    "light": "full_sun",
    "notes": "Needs a stake or cage; pinch side shoots.",
    "model": "tomato",
    "form": "staked_vine",
    "look": {
        "leaf": "compound", "leaf_color": "#4f8a3c", "leaf_size": 1.0,
        "height_in": 36, "spread_in": 18, "density": 0.7,
        "flower_color": "#f2c230", "flower_shape": "star",
        "fruit_color": "#d8322a", "fruit_unripe_color": "#7fae4a", "fruit_shape": "round", "fruit_size": 0.6,
    },
}
LEAFY = {"leaf": "oval", "leaf_color": "#4f8a3c", "leaf_size": 1.0, "height_in": 12, "spread_in": 10, "density": 0.8,
         "flower_shape": "none", "fruit_shape": "none"}


def entry(key: str, name: str, aliases: list[str] | None = None, scientific_name: str = "Planta exempla") -> dict:
    return {**TOMATO, "key": key, "name": name, "aliases": aliases or [], "scientific_name": scientific_name,
            "model": None, "form": "bushy_herb", "look": LEAFY}


def with_look(**changes) -> dict:
    return {**TOMATO, "look": {key: value for key, value in {**TOMATO["look"], **changes}.items() if value is not None}}


def test_every_catalogue_file_meets_the_contract():
    entries = load_entries(PLANTS_DIR)
    assert len(entries) >= 20
    assert {e.key for e in entries} >= {"basil", "tulsi", "tomato", "tomato-cherry", "mint", "jade-plant"}


def test_the_example_entry_is_valid():
    [tomato] = validate_entries([TOMATO])
    assert tomato.look.fruit_size == 0.6 and tomato.category is Category.fruiting


def test_optional_fields_have_defaults():
    bare = {key: value for key, value in TOMATO.items() if key not in ("aliases", "notes", "model")}
    [tomato] = validate_entries([bare])
    assert (tomato.aliases, tomato.notes, tomato.model) == ([], "", None)


@pytest.mark.parametrize(
    "bad",
    [
        {"key": "Tomato Cherry"},
        {"key": "tomato_cherry"},
        {"key": "-tomato"},
        {"name": " "},
        {"scientific_name": ""},
        {"category": "tree"},
        {"water_interval_days": 0.5},
        {"water_interval_days": 31},
        {"min_temp_f": -21},
        {"min_temp_f": 61},
        {"max_temp_f": 69},
        {"max_temp_f": 121},
        {"max_wind_mph": 9},
        {"max_wind_mph": 61},
        {"light": "bright"},
        {"notes": "x" * 201},
        {"model": "banana"},
        {"form": "blob"},
        {"colour": "red"},
        {"aliases": ["tamatar", "Tamatar"]},
    ],
)
def test_entries_outside_the_contract_are_rejected(bad):
    with pytest.raises(ValueError):
        validate_entries([{**TOMATO, **bad}])


@pytest.mark.parametrize(
    "look",
    [
        with_look(leaf="spiky"),
        with_look(leaf_color="red"),
        with_look(leaf_color="#12345"),
        with_look(leaf_size=0.05),
        with_look(leaf_size=4),
        with_look(height_in=0),
        with_look(density=1.1),
        with_look(flower_shape="bell"),
        with_look(flower_shape="none"),
        with_look(flower_color=None),
        with_look(fruit_shape="none"),
        with_look(fruit_color=None),
        with_look(fruit_shape="squash"),
        {**TOMATO, "look": {**LEAFY, "fruit_size": 1.0}},
        {**TOMATO, "look": {**LEAFY, "fruit_unripe_color": "#7fae4a"}},
        {**TOMATO, "look": {**LEAFY, "fruit_length_in": 2.0}},
        with_look(fruit_length_in=0),
        {**TOMATO, "look": {**LEAFY, "petals": 5}},
    ],
)
def test_looks_outside_the_contract_are_rejected(look):
    with pytest.raises(ValueError):
        validate_entries([look])


def test_a_fruit_needs_only_its_colour():
    [plant] = validate_entries([with_look(fruit_unripe_color=None, fruit_size=None)])
    assert (plant.look.fruit_color, plant.look.fruit_unripe_color, plant.look.fruit_size) == ("#d8322a", None, None)


@pytest.mark.parametrize(
    "entries",
    [
        [entry("basil", "Basil"), entry("basil", "Sweet basil")],
        [entry("basil", "Basil"), entry("basil-2", "basil")],
        [entry("basil", "Basil", ["sabja"]), entry("tulsi", "Tulsi", ["Sabja"])],
        [entry("basil", "Basil"), entry("tulsi", "Tulsi", ["basil"])],
        [entry("basil", "Basil", ["tulsi"]), entry("tulsi", "Tulsi")],
    ],
)
def test_keys_names_and_aliases_are_unique_across_entries(entries):
    with pytest.raises(ValueError):
        validate_entries(entries)


def test_files_are_loaded_together_and_checked_as_one_list(tmp_path):
    (tmp_path / "a.json").write_text(json.dumps([entry("basil", "Basil")]))
    (tmp_path / "b.json").write_text(json.dumps([entry("mint", "Mint")]))
    (tmp_path / "notes.txt").write_text("not a catalogue file")
    assert [e.key for e in load_entries(tmp_path)] == ["basil", "mint"]

    (tmp_path / "c.json").write_text(json.dumps([entry("basil", "Holy basil")]))
    with pytest.raises(ValueError, match="basil"):
        load_entries(tmp_path)


def test_a_bad_file_is_named_in_the_error(tmp_path):
    (tmp_path / "herbs.json").write_text(json.dumps([{**entry("basil", "Basil"), "light": "bright"}]))
    with pytest.raises(ValueError, match="herbs.json"):
        load_entries(tmp_path)


def test_the_catalogue_is_loaded_once():
    assert catalogue() is catalogue()


def test_get_and_match_name_reach_the_loaded_catalogue():
    assert get("tomato-cherry").name == "Cherry tomato" and get("banana-tree") is None
    assert match_name(" PUDINA ").key == "mint" and match_name("pudin") is None


@pytest.mark.parametrize(
    ("query", "key"),
    [
        ("basil", "basil"),
        ("tulsi", "tulsi"),
        ("cherry tomato", "tomato-cherry"),
        ("tomato", "tomato"),
        ("mint", "mint"),
        ("pudina", "mint"),
        ("rosemary", "rosemary"),
        ("aloe", "aloe-vera"),
        ("marigold", "marigold"),
        ("money plant", "money-plant"),
        ("monstera", "monstera"),
        ("snake plant", "snake-plant"),
        ("curry leaf", "curry-leaf"),
        ("chilli", "chilli"),
        ("hibiscus", "hibiscus"),
        ("jasmine", "jasmine"),
        ("lemon", "lemon"),
        ("rose", "rose"),
        ("lavender", "lavender"),
        ("jade", "jade-plant"),
    ],
)
def test_everyday_names_find_their_plant_first(query, key):
    assert search(query)[0].key == key


RANKED = Catalogue(
    validate_entries(
        [
            entry("sweet-pea", "Sweet pea", ["sweetpea"], "Lathyrus odoratus"),
            entry("pea", "Garden pea", ["pea"], "Pisum sativum"),
            entry("peanut", "Peanut", [], "Arachis hypogaea"),
            entry("chickpea", "Chickpea", ["chana"], "Cicer arietinum"),
            entry("peach", "Peach", [], "Prunus persica"),
            entry("mint", "Mint", ["pudina"], "Mentha spicata"),
        ]
    )
)


def test_search_ranks_exact_then_prefix_then_word_prefix_then_substring():
    assert [e.key for e in RANKED.search("pea")] == ["pea", "peach", "peanut", "sweet-pea", "chickpea"]


def test_a_scientific_name_match_ranks_below_a_common_name_match_of_the_same_kind():
    plants = Catalogue(validate_entries([entry("pea", "Garden pea", [], "Pisum sativum"),
                                         entry("pistachio", "Pistachio", [], "Pistacia vera"),
                                         entry("sativa", "Sativa grass", [], "Festuca rubra")]))

    assert [e.key for e in plants.search("pis")] == ["pistachio", "pea"]
    assert [e.key for e in plants.search("sativ")] == ["sativa", "pea"]


def test_a_name_match_ranks_above_an_alias_match_of_the_same_kind():
    plants = Catalogue(validate_entries([entry("brunfelsia", "Kiss me quick", ["tomorrow flower"]),
                                         entry("tomatillo", "Tomatillo"),
                                         entry("husk", "Ground cherry", ["tomato husk"])]))

    assert [e.key for e in plants.search("tom")] == ["tomatillo", "husk", "brunfelsia"]


SEEDED = {"life": "annual", "germinate_days": [5, 12], "sources": ["https://extension.example.edu/tomato"]}


def test_of_equal_matches_the_shorter_name_comes_first():
    plants = Catalogue(validate_entries([entry("tomatillo", "Tomatillo"), entry("tomato", "Tomato")]))

    assert [e.key for e in plants.search("tom")] == ["tomato", "tomatillo"]


def sown(key: str, name: str, growth: dict | None, scientific_name: str = "Planta exempla") -> dict:
    return {**entry(key, name, [], scientific_name), "growth": growth}


SOWABLE = Catalogue(
    validate_entries(
        [
            sown("tomorrow", "Yesterday-today-and-tomorrow", None),
            sown("bears-paw", "Bear's paw", None, "Cotyledon tomentosa"),
            sown("bush-tomato", "Bush tomato", {"life": "annual", "sources": ["https://extension.example.edu/t"]}),
            sown("tomato", "Tomato", SEEDED),
            sown("husk-tomato", "Husk tomato", SEEDED),
        ]
    )
)


def test_searching_for_seeds_puts_what_grows_from_seed_first_then_other_edibles():
    assert [e.key for e in SOWABLE.search("tom")] == ["tomato", "bush-tomato", "husk-tomato", "tomorrow", "bears-paw"]
    assert [e.key for e in SOWABLE.search("tom", seeds=True)] == [
        "tomato", "husk-tomato", "bush-tomato", "tomorrow", "bears-paw"]
    assert [e.key for e in SOWABLE.search("tom", limit=3, seeds=True)] == ["tomato", "husk-tomato", "bush-tomato"]


def test_the_real_catalogue_finds_only_tomatoes_for_tom_when_sowing():
    assert all("tomat" in e.name.lower() for e in search("tom", 8, seeds=True))


async def test_catalogue_search_api_ranks_for_seeds_on_request(client):
    plain = (await client.get("/api/catalogue", params={"q": "tom", "limit": 30})).json()
    seeds = (await client.get("/api/catalogue", params={"q": "tom", "limit": 8, "seeds": "true"})).json()

    assert "Yesterday-today-and-tomorrow" in [hit["name"] for hit in plain]
    assert len(seeds) == 8 and all("tomat" in hit["name"].lower() for hit in seeds)


def test_search_ignores_case_and_spacing_and_matches_scientific_names():
    assert [e.key for e in RANKED.search("  PUDINA ")] == ["mint"]
    assert [e.key for e in RANKED.search("mentha")] == ["mint"]
    assert [e.key for e in RANKED.search("sweet   PEA")] == ["sweet-pea"]


def test_search_with_no_query_finds_nothing_and_respects_the_limit():
    assert RANKED.search("") == [] and RANKED.search("   ") == []
    assert [e.key for e in RANKED.search("pea", limit=2)] == ["pea", "peach"]
    assert RANKED.search("zzz") == []


def test_find_matches_a_name_or_alias_exactly():
    assert RANKED.match_name(" Garden  Pea ").key == "pea"
    assert RANKED.match_name("CHANA").key == "chickpea"
    assert RANKED.match_name("pe") is None


@pytest.mark.parametrize("category", list(Category))
def test_every_category_has_a_default_look(category):
    form, look = default_look(category)
    assert isinstance(look, Look) and form


async def test_catalogue_search_api(client):
    r = await client.get("/api/catalogue", params={"q": "cherry tom"})

    assert r.status_code == 200
    first = r.json()[0]
    assert first == {key: TOMATO[key] for key in ["key", "name", "scientific_name", "category", "light", "model", "form"]} | {
        "look": first["look"]}
    assert first["look"]["fruit_shape"] == "round" and first["look"]["leaf"] == "compound"


async def test_catalogue_search_api_limit_and_empty_query(client):
    assert (await client.get("/api/catalogue", params={"q": ""})).json() == []
    assert (await client.get("/api/catalogue")).json() == []
    assert len((await client.get("/api/catalogue", params={"q": "a", "limit": 3})).json()) == 3
    assert (await client.get("/api/catalogue", params={"q": "a", "limit": 0})).status_code == 422
    assert (await client.get("/api/catalogue", params={"q": "a", "limit": 51})).status_code == 422


EDIBLES = ("fruit.json", "vegetables.json", "herbs.json", "greens.json")
GROWTH = {"life": "annual", "germinate_days": [6, 12], "harvest_days": [55, 65],
          "sources": ["https://extension.example.edu/okra"]}


def edibles():
    return [entry for name in EDIBLES for entry in validate_entries(json.loads((PLANTS_DIR / name).read_text()))]


def test_every_edible_has_growth_data_or_an_explicit_unknown_and_a_source():
    missing = [entry.key for entry in edibles() if entry.growth is None or not entry.growth.sources]
    assert missing == []


def test_growth_milestones_come_in_order():
    for entry in edibles():
        growth = entry.growth
        steps = [growth.germinate_days, growth.transplant_days, growth.flower_days, growth.harvest_days]
        known = [days for days in steps if days is not None]
        assert all(a[0] <= b[1] for a, b in pairwise(known)), entry.key

def test_the_owners_real_plants_have_a_harvest_to_expect():
    growth = {entry.key: entry.growth for entry in edibles()}
    for key in OWNERS_PLANTS:
        assert growth[key].harvest_days or growth[key].harvest_months, key


LIFTED = {
    "radish", "red-radish", "carrot", "parsnip", "turnip", "beetroot", "potato", "sweet-potato", "onion", "garlic", "leek",
    "ginger", "turmeric", "horseradish", "tapioca", "colocasia", "elephant-foot-yam", "shallot", "arrowroot", "yam-bean",
    "vetiver", "ashwagandha",
}
CUT_WHOLE = {
    "cabbage", "red-cabbage", "cauliflower", "chinese-cabbage", "kohlrabi", "florence-fennel", "iceberg-lettuce", "cumin",
}


def test_the_crops_taken_whole_are_the_sourced_ones_and_each_has_a_harvest_time():
    whole = {entry.key: entry.growth for entry in edibles() if entry.growth.whole_plant}

    assert {key for key, growth in whole.items() if growth.whole_plant is WholePlant.lifted} == LIFTED
    assert {key for key, growth in whole.items() if growth.whole_plant is WholePlant.cut} == CUT_WHOLE
    assert all(growth.harvest_days or growth.harvest_months for growth in whole.values())


@pytest.mark.parametrize(
    ("category", "key", "ends"),
    [
        (Category.leafy_herb, "radish", True),
        (Category.leafy_herb, "horseradish", True),
        (Category.leafy_herb, "vetiver", True),
        (Category.leafy_herb, "lettuce", True),
        (Category.fruiting, "tomato", True),
        (Category.leafy_herb, "mint", False),
        (Category.fruiting, "lemon", False),
        (Category.fruiting, None, False),
        (Category.generic, "money-plant", False),
    ],
)
def test_the_lot_ends_a_crop_taken_whole_or_one_that_is_not_a_perennial(category, key, ends):
    assert ends_with_harvest(category, key) is ends


@pytest.mark.parametrize(
    ("category", "key", "kind"),
    [
        (Category.fruiting, "tomato", Harvest.pick),
        (Category.fruiting, None, Harvest.pick),
        (Category.leafy_herb, "lettuce", Harvest.cut),
        (Category.generic, "cardamom", Harvest.cut),
        (Category.leafy_herb, "radish", Harvest.whole),
        (Category.generic, "ginger", Harvest.whole),
        (Category.generic, "money-plant", None),
        (Category.leafy_herb, None, None),
    ],
)
def test_how_a_plant_is_harvested_follows_its_catalogue_entry(category, key, kind):
    assert harvest_of(category, key) is kind


def test_tender_perennials_grown_as_annuals_end_at_harvest():
    grown_yearly = ("Solanum lycopersicum", "Capsicum", "Solanum melongena", "Physalis philadelphica")
    for entry in edibles():
        if entry.scientific_name.startswith(grown_yearly):
            assert entry.growth.life is Life.annual and not entry.growth.harvest_months, entry.key


DECIDUOUS = {
    "apple", "apricot", "blackberry", "blueberry", "boston-ivy", "butterfly-bush", "clematis", "confederate-rose",
    "crepe-myrtle", "dwarf-pomegranate", "goji-berry", "gooseberry", "grapes", "green-grapes", "hardy-hibiscus",
    "hydrangea", "japanese-maple", "jujube", "lilac", "low-chill-apple", "peach", "pear", "persimmon", "plum",
    "pomegranate", "raspberry", "rose-of-sharon", "sweet-cherry", "trumpet-vine", "winter-jasmine", "wisteria",
}


def test_the_plants_that_drop_their_leaves_for_winter_are_the_sourced_ones():
    assert {entry.key for entry in catalogue().entries if entry.deciduous} == DECIDUOUS
    assert get("lemon").deciduous is None


@pytest.mark.parametrize("bad", [{}, {"sources": []}, {"sources": ["a book"]}, {"sources": ["https://a.example"], "when": "autumn"}])
def test_a_deciduous_mark_outside_the_contract_is_rejected(bad):
    with pytest.raises(ValueError):
        validate_entries([{**TOMATO, "deciduous": bad}])


def test_a_valid_growth_entry():
    [plant] = validate_entries([{**TOMATO, "growth": GROWTH}])
    assert plant.growth.harvest_days == (55, 65) and plant.growth.flower_months is None


@pytest.mark.parametrize(
    "bad",
    [
        {"life": "tree"},
        {"germinate_days": [12, 6]},
        {"harvest_days": [-1, 5]},
        {"harvest_days": [5]},
        {"flower_months": [0]},
        {"harvest_months": [13]},
        {"flower_months": []},
        {"sources": []},
        {"sources": ["the internet"]},
        {"note": "x" * 161},
        {"days_to_bloom": [1, 2]},
    ],
)
def test_growth_outside_the_contract_is_rejected(bad):
    with pytest.raises(ValueError):
        validate_entries([{**TOMATO, "growth": {**GROWTH, **bad}}])
