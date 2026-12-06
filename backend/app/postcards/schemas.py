from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, computed_field

from app.garden.schemas import Out
from app.models import PostcardKind, SeasonName
from app.quests.photos import photo_url

Year = Annotated[int, Field(ge=2000, le=2999)]
Caption = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class SeasonSeenIn(BaseModel):
    season: Annotated[str, StringConstraints(pattern=r"^2\d{3}-(spring|summer|autumn|winter)$")]


class PostcardOut(Out):
    id: int
    season: SeasonName
    year: int
    kind: PostcardKind
    caption: str | None
    created_at: datetime
    photo_path: str = Field(exclude=True)

    @computed_field
    @property
    def photo_url(self) -> str:
        return photo_url(self.photo_path)
