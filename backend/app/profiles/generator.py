import json
import logging
from typing import Annotated, Protocol

from anthropic import AsyncAnthropic
from pydantic import BaseModel, Field

from app.models import Category

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You write care profiles for a garden app. The owner grows plants in pots outdoors and gives you \
the name of one plant. Answer for that plant grown in a container and kept outside.

- display_name: the plant's common name in title case.
- category: the closest of leafy_herb, fruiting, flowering, succulent or shrub, or generic if none fits.
- water_interval_days: the base number of days between waterings for a medium pot in 70 to 84F weather during \
active growth, from 1 to 30.
- min_temp_f: the temperature in Fahrenheit below which a container plant should be moved to shelter, from -20 to 60.
- max_temp_f: the temperature in Fahrenheit above which a container plant should be moved to shelter, from 70 to 120.
- max_wind_mph: the gust speed in mph above which a container plant should be moved to shelter, from 10 to 60.
- details: one or two short sentences each on light, feeding, stages (how it grows through the season), harvest, \
pests and notes (anything else worth knowing). Use Fahrenheit, inches and feet."""

DETAIL_KEYS = ["light", "feeding", "stages", "harvest", "pests", "notes"]

ANSWER_SCHEMA = {
    "type": "object",
    "properties": {
        "display_name": {"type": "string"},
        "category": {"type": "string", "enum": [category.value for category in Category]},
        "water_interval_days": {"type": "number"},
        "min_temp_f": {"type": "integer"},
        "max_temp_f": {"type": "integer"},
        "max_wind_mph": {"type": "integer"},
        "details": {
            "type": "object",
            "properties": {key: {"type": "string"} for key in DETAIL_KEYS},
            "required": DETAIL_KEYS,
            "additionalProperties": False,
        },
    },
    "required": [
        "display_name",
        "category",
        "water_interval_days",
        "min_temp_f",
        "max_temp_f",
        "max_wind_mph",
        "details",
    ],
    "additionalProperties": False,
}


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


class ProfileClient(Protocol):
    async def complete(self, name: str) -> dict: ...


class ClaudeProfileClient:
    def __init__(self, api_key: str, model: str) -> None:
        self.api_key = api_key
        self.model = model

    async def complete(self, name: str) -> dict:
        # An empty key would be sent as a blank credential; None makes the SDK fail before any request.
        async with AsyncAnthropic(api_key=self.api_key or None, timeout=30.0, max_retries=1) as client:
            response = await client.messages.create(
                model=self.model,
                max_tokens=16000,
                system=SYSTEM_PROMPT,
                messages=[{"role": "user", "content": name}],
                output_config={"format": {"type": "json_schema", "schema": ANSWER_SCHEMA}},
            )
        if response.stop_reason != "end_turn":
            raise RuntimeError(f"stop_reason={response.stop_reason}")
        return json.loads(next(block.text for block in response.content if block.type == "text"))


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


async def generate_profile(name: str, client: ProfileClient) -> tuple[ProfileData, bool]:
    try:
        return ProfileData.model_validate(await client.complete(name)), False
    except Exception as exc:
        logger.warning(
            "[generate_profile] species=%s needs_review=True using the default profile after %s: %s",
            species_key(name),
            type(exc).__name__,
            " ".join(str(exc).split()),
        )
        return default_profile(name), True
