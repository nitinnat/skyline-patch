from typing import Literal, get_args

from app.models import CareProfile, Category

Symptom = Literal["yellow_leaves", "drooping", "spots", "pests", "crispy_edges", "not_growing"]
SYMPTOMS: tuple[Symptom, ...] = get_args(Symptom)
SEEN: dict[Symptom, str] = {
    "yellow_leaves": "yellow leaves",
    "drooping": "it drooping",
    "spots": "spots",
    "pests": "pests",
    "crispy_edges": "crispy edges",
    "not_growing": "it not growing much",
}
EDIBLE = (Category.leafy_herb, Category.fruiting)
SLOW_DRINKER_DAYS = 7
QUICK_DRINKER_DAYS = 3
COOL_SLOWDOWN = "Growth naturally slows in cool weather"


def every(days: float) -> str:
    return "every day" if round(days) <= 1 else f"every {round(days)} days"


def ago(days: int) -> str:
    if days < 2:
        return ("today", "yesterday")[days]
    if days < 14:
        return f"{days} days ago"
    return f"{days // 7} weeks ago" if days < 60 else f"{days // 30} months ago"


def care_tip(symptom: Symptom, name: str, profile: CareProfile, fed_days_ago: int | None = None) -> str:
    """Hedged on purpose: a symptom has several possible causes, and the tip names the likeliest for this species."""
    days = profile.water_interval_days
    match symptom:
        case "yellow_leaves" if profile.category is Category.succulent or days >= SLOW_DRINKER_DAYS:
            return (
                f"Yellow leaves on the {name} often mean the soil is staying wet too long. It likes to dry out between "
                f"drinks, roughly {every(days)}, so let the soil dry before the next watering."
            )
        case "yellow_leaves":
            return (
                "Yellowing, especially on lower leaves, can come from soggy soil or a plant that is getting hungry. "
                f"Feel the soil an inch down before watering; the {name} usually wants water about {every(days)}. "
                "A light feed can help if it has been a while"
                + ("." if fed_days_ago is None else f"; it was last fed {ago(fed_days_ago)}.")
            )
        case "drooping" if days <= QUICK_DRINKER_DAYS:
            return (
                f"The {name} often droops when its soil dries out. Feel the soil, and if it is dry, give it a good "
                "drink. It usually perks up within a few hours."
            )
        case "drooping":
            return (
                "If the soil is still damp, drooping can mean too much water rather than too little. "
                f"The {name} likes a drink about {every(days)}, so let it dry a little before watering again."
            )
        case "spots" if profile.category is Category.succulent:
            return (
                f"Soft, dark spots on the {name} can be a sign of too much water. Let the soil dry out fully, "
                "and snip off any mushy leaves."
            )
        case "spots":
            return (
                "Spots can come from water sitting on the leaves. Water the soil rather than the leaves, pick off "
                f"the worst spotted ones, and give the {name} room for air to move around it."
            )
        case "pests" if profile.category in EDIBLE:
            return (
                "Check under the leaves for tiny bugs. A firm spray of plain water knocks most of them off; repeat "
                f"every couple of days. Since you eat the {name}, stick to water and picking them off by hand."
            )
        case "pests":
            return (
                "Check under the leaves for tiny bugs. A firm spray of water knocks most of them off; repeat every "
                "couple of days. For stubborn ones, wiping the leaves with mild soapy water usually helps."
            )
        case "crispy_edges" if profile.light in ("part_sun", "shade"):
            return (
                f"The {name} prefers softer light, so crispy edges may mean too much direct sun. A spot with some "
                "afternoon shade can help, along with steady watering."
            )
        case "crispy_edges":
            return (
                "Crispy edges often mean the soil dried out too far between drinks, or it caught a hot spell. "
                f"The {name} can struggle above {profile.max_temp_f}°F, so water deeply once the top inch is dry."
            )
        case "not_growing" if profile.light == "full_sun":
            return (
                f"The {name} likes full sun, around six hours a day, and more light is often what gets it going "
                f"again. {COOL_SLOWDOWN}, too."
            )
        case "not_growing" if profile.light == "part_sun":
            return (
                f"The {name} grows best in bright light without harsh afternoon sun. A brighter spot and a little "
                f"patience usually help. {COOL_SLOWDOWN}, too."
            )
        case "not_growing":
            return (
                f"The {name} tends to grow slowly and steadily. {COOL_SLOWDOWN}, so a little patience is often all "
                "it needs."
            )
