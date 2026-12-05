from enum import StrEnum


class Condition(StrEnum):
    clear = "clear"
    partly_cloudy = "partly_cloudy"
    cloudy = "cloudy"
    fog = "fog"
    drizzle = "drizzle"
    rain = "rain"
    heavy_rain = "heavy_rain"
    snow = "snow"
    storm = "storm"
    unknown = "unknown"


# WMO weather interpretation codes, as Open-Meteo sends them. Freezing drizzle and freezing rain count as their
# plain kind, showers as rain or snow, and thunderstorms with or without hail as storms.
CONDITIONS = {
    Condition.clear: (0, 1),
    Condition.partly_cloudy: (2,),
    Condition.cloudy: (3,),
    Condition.fog: (45, 48),
    Condition.drizzle: (51, 53, 55, 56, 57),
    Condition.rain: (61, 63, 66, 80, 81),
    Condition.heavy_rain: (65, 67, 82),
    Condition.snow: (71, 73, 75, 77, 85, 86),
    Condition.storm: (95, 96, 99),
}
BY_CODE = {code: condition for condition, codes in CONDITIONS.items() for code in codes}


def condition_for(code: int) -> Condition:
    return BY_CODE.get(code, Condition.unknown)
