from app.catalogue import get
from app.garden.schemas import ProfileSummary
from app.models import Category
from app.profiles.data import ProfileData, default_profile, species_key
from app.profiles.service import get_or_create_profile


def test_species_key():
    assert species_key("  Cherry   Tomato ") == "cherry tomato"


def test_default_profile():
    assert default_profile("  basil ") == ProfileData(
        display_name="Basil",
        category=Category.generic,
        water_interval_days=3.0,
        min_temp_f=40,
        max_temp_f=95,
        max_wind_mph=30,
        details={},
    )
    assert default_profile("cherry Tomato").display_name == "Cherry Tomato"


async def test_profile_reused_by_species_key(session):
    a = await get_or_create_profile(session, " Mystery cutting ")
    b = await get_or_create_profile(session, "mystery cutting")
    assert a.id == b.id


async def test_a_name_outside_the_catalogue_gets_the_default_profile_for_review(session):
    profile = await get_or_create_profile(session, " mystery  cutting ")
    assert profile.id is not None and profile.species_key == "mystery cutting" and profile.needs_review is True
    assert profile.category is Category.generic and profile.display_name == "Mystery  cutting"
    assert (profile.catalogue_key, profile.form, profile.look) == (None, None, None)


async def test_a_catalogue_name_or_alias_gets_the_catalogue_profile(session):
    mint = get("mint")
    profile = await get_or_create_profile(session, "PUDINA")
    assert (profile.species_key, profile.display_name, profile.catalogue_key, profile.needs_review) == ("mint", "Mint", "mint", False)
    assert (profile.water_interval_days, profile.min_temp_f) == (mint.water_interval_days, mint.min_temp_f)
    assert ProfileSummary.model_validate(profile).look == mint.look and (profile.form, profile.look) == (None, None)
    assert (await get_or_create_profile(session, "mint")).id == profile.id
