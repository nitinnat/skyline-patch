from typing import Annotated

from pydantic import BaseModel, Field

from app.models import Category

WaterIntervalDays = Annotated[float, Field(ge=1, le=30)]
MinTempF = Annotated[int, Field(ge=-20, le=60)]
MaxTempF = Annotated[int, Field(ge=70, le=120)]
MaxWindMph = Annotated[int, Field(ge=10, le=60)]


class ProfileData(BaseModel):
    display_name: str
    category: Category
    water_interval_days: WaterIntervalDays
    min_temp_f: MinTempF
    max_temp_f: MaxTempF
    max_wind_mph: MaxWindMph
    details: dict


def species_key(name: str) -> str:
    return " ".join(name.lower().split())


def default_profile(name: str) -> ProfileData:
    trimmed = name.strip()
    return ProfileData(
        display_name=trimmed[:1].upper() + trimmed[1:],
        category=Category.generic,
        water_interval_days=3.0,
        min_temp_f=40,
        max_temp_f=95,
        max_wind_mph=30,
        details={},
    )
