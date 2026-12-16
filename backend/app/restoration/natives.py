"""Native wildflowers for a meadow, by broad region of the lower 48 states. The region is worked out from the garden's
coordinates on each request and never stored."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Region:
    key: str
    name: str
    sow: tuple[int, ...]
    summary: str
    source: str


@dataclass(frozen=True)
class Native:
    symbol: str
    name: str
    latin: str
    bloom: tuple[int, ...]
    colours: tuple[str, ...]
    regions: tuple[str, ...]
    source: str


def region_key(latitude: float, longitude: float) -> str | None:
    """Coarse lines: the Sierra Nevada and Cascades crest, the 104th and 97th meridians, the Pennsylvania border
    and the Ohio River's latitude."""
    if not (24.5 <= latitude <= 49.5 and -125 <= longitude <= -66.5):
        return None
    if latitude < 42 and longitude < -120 + (42 - latitude) * 0.35:
        return "california"
    if latitude >= 42 and longitude < -116.5:
        return "pacific_northwest"
    if longitude < -104:
        return "mountain_west" if latitude >= 37 else "southwest"
    if longitude < -97:
        return "great_plains"
    if longitude >= -80.5:
        return "northeast" if latitude >= 39 else "southeast"
    return "midwest" if latitude >= 36.5 else "southeast"


def region_at(latitude: float, longitude: float) -> Region | None:
    key = region_key(latitude, longitude)
    return REGIONS.get(key) if key else None


def mix_for(region: Region | None, pond: bool = False) -> list[Native]:
    """The region's meadow mix, or with `pond` the plants for a pond's edge."""
    return [native for native in (POND_EDGE if pond else NATIVES) if region and region.key in native.regions]


REGIONS = {
    region.key: region
    for region in (
        Region(
            'northeast',
            'Northeast',
            (4, 5, 10, 11),
            'Sow as a fall dormant seeding in late October to early November around the first hard frost, or in spring from mid-April through May if the site is too wet in fall.',
            'https://www.xerces.org/sites/default/files/publications/18-026.pdf',
        ),
        Region(
            'southeast',
            'Southeast',
            (3, 4, 9, 10, 11),
            'Sow in fall from September through November as soils cool, or in spring from March to late April if seedlings can be kept watered.',
            'https://hgic.clemson.edu/factsheet/wildflowers/',
        ),
        Region(
            'midwest',
            'Midwest',
            (10, 11),
            'Most native wildflowers are best sown in late fall after a hard frost so the seed sits dormant over winter.',
            'https://www.xerces.org/sites/default/files/publications/15-042.pdf',
        ),
        Region(
            'great_plains',
            'Great Plains',
            (4, 5),
            'Seed native prairie plants in April and early May, when a long wet spell is most likely; June sowings germinate but often fail to survive winter.',
            'https://bookstore.ksre.ksu.edu/download/establishing-and-managing-native-prairie-plants-in-small-areas_MF3233',
        ),
        Region(
            'mountain_west',
            'Mountain West',
            (10, 11),
            'Most native wildflowers are best sown in late fall, and seed can go in any time during the dormant season.',
            'https://xerces.org/sites/default/files/2018-06/17-055_01_InstallGuideJobSheet_Idaho_PollinatorPlantings_July2017.pdf',
        ),
        Region(
            'southwest',
            'Desert Southwest',
            (10, 11),
            'Sow spring-flowering desert wildflowers such as Mexican poppy and desert marigold in fall, early November at the latest, and keep the soil moist until they sprout.',
            'https://extension.arizona.edu/publication/pima-county-monthly-garden-reminders-november',
        ),
        Region(
            'pacific_northwest',
            'Pacific Northwest',
            (10, 11),
            'Sow most native wildflowers in late fall, just as the winter rains begin west of the Cascades.',
            'https://www.xerces.org/sites/default/files/2018-05/14-017_04_XercesSoc_HabitatInstallGuide_West-OR-WA_ConservationCover327_web.pdf',
        ),
        Region(
            'california',
            'California',
            (10, 11),
            'Sow most native wildflowers in late fall, just as the winter rains begin.',
            'https://www.xerces.org/sites/default/files/2018-05/15-052_02_XercesSoc_HabitatInstallGuide_California_327AConservation-Cover_web.pdf',
        ),
    )
}

# Bloom months and colours as the Lady Bird Johnson Wildflower Center gives them, each native to its regions there.
NATIVES = (
    Native(
        'AQCA',
        'Eastern red columbine',
        'Aquilegia canadensis',
        (2, 3, 4, 5, 6, 7),
        ('red', 'pink', 'yellow'),
        ('northeast',),
        'https://www.wildflower.org/plants/result.php?id_plant=AQCA',
    ),
    Native(
        'ASTU',
        'Butterfly weed',
        'Asclepias tuberosa',
        (5, 6, 7, 8, 9),
        ('orange', 'yellow'),
        ('northeast', 'midwest', 'great_plains', 'southeast'),
        'https://www.wildflower.org/plants/result.php?id_plant=ASTU',
    ),
    Native(
        'RUHI2',
        'Black-eyed Susan',
        'Rudbeckia hirta',
        (6, 7, 8, 9, 10),
        ('yellow',),
        ('northeast', 'midwest', 'southeast'),
        'https://www.wildflower.org/plants/result.php?id_plant=RUHI2',
    ),
    Native(
        'MOFI',
        'Wild bergamot',
        'Monarda fistulosa',
        (5, 6, 7, 8, 9),
        ('white', 'pink', 'purple'),
        ('northeast', 'midwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=MOFI',
    ),
    Native(
        'SYNO2',
        'New England aster',
        'Symphyotrichum novae-angliae',
        (8, 9, 10),
        ('pink', 'purple'),
        ('northeast', 'midwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=SYNO2',
    ),
    Native(
        'ECPU',
        'Eastern purple coneflower',
        'Echinacea purpurea',
        (4, 5, 6, 7, 8, 9),
        ('pink', 'purple'),
        ('midwest', 'southeast'),
        'https://www.wildflower.org/plants/result.php?id_plant=ECPU',
    ),
    Native(
        'LIPY',
        'Prairie blazing star',
        'Liatris pycnostachya',
        (8, 9, 10, 11, 12),
        ('pink', 'purple'),
        ('midwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=LIPY',
    ),
    Native(
        'DAPU5',
        'Purple prairie clover',
        'Dalea purpurea',
        (6, 7, 8, 9),
        ('purple',),
        ('great_plains',),
        'https://www.wildflower.org/plants/result.php?id_plant=DAPU5',
    ),
    Native(
        'GAPU',
        'Indian blanket',
        'Gaillardia pulchella',
        (5, 6, 7, 8),
        ('red', 'yellow', 'brown'),
        ('great_plains', 'southwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=GAPU',
    ),
    Native(
        'RACO3',
        'Mexican hat',
        'Ratibida columnifera',
        (5, 6, 7, 8, 9, 10),
        ('orange', 'yellow', 'brown'),
        ('great_plains', 'southwest', 'mountain_west'),
        'https://www.wildflower.org/plants/result.php?id_plant=RACO3',
    ),
    Native(
        'HEMA2',
        'Maximilian sunflower',
        'Helianthus maximiliani',
        (8, 9, 10, 11),
        ('yellow', 'brown'),
        ('great_plains',),
        'https://www.wildflower.org/plants/result.php?id_plant=HEMA2',
    ),
    Native(
        'LIPU',
        'Dotted blazing star',
        'Liatris punctata',
        (8, 9, 10),
        ('pink', 'purple'),
        ('great_plains',),
        'https://www.wildflower.org/plants/result.php?id_plant=LIPU',
    ),
    Native(
        'COLA5',
        'Lanceleaf coreopsis',
        'Coreopsis lanceolata',
        (4, 5, 6),
        ('yellow',),
        ('southeast',),
        'https://www.wildflower.org/plants/result.php?id_plant=COLA5',
    ),
    Native(
        'MOPU',
        'Spotted beebalm',
        'Monarda punctata',
        (4, 5, 6, 7, 8, 9, 10),
        ('white', 'pink', 'yellow', 'green', 'purple'),
        ('southeast',),
        'https://www.wildflower.org/plants/result.php?id_plant=MOPU',
    ),
    Native(
        'BAMU',
        'Desert marigold',
        'Baileya multiradiata',
        (3, 4, 5, 6, 7, 8, 9, 10, 11),
        ('yellow',),
        ('southwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=BAMU',
    ),
    Native(
        'PEEA',
        'Firecracker penstemon',
        'Penstemon eatonii',
        (5, 6, 7, 8),
        ('red',),
        ('southwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=PEEA',
    ),
    Native(
        'SPAM2',
        'Desert globemallow',
        'Sphaeralcea ambigua',
        (2, 3, 4, 5, 6, 7, 8, 9, 10, 11),
        ('orange',),
        ('southwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=SPAM2',
    ),
    Native(
        'ESCAM',
        'Mexican gold poppy',
        'Eschscholzia californica ssp. mexicana',
        (3, 4, 5),
        ('orange', 'yellow'),
        ('southwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=ESCAM',
    ),
    Native(
        'PEST2',
        'Rocky Mountain penstemon',
        'Penstemon strictus',
        (5, 6),
        ('blue', 'purple'),
        ('mountain_west',),
        'https://www.wildflower.org/plants/result.php?id_plant=PEST2',
    ),
    Native(
        'GAAR',
        'Common gaillardia',
        'Gaillardia aristata',
        (7, 8, 9),
        ('red', 'yellow'),
        ('mountain_west',),
        'https://www.wildflower.org/plants/result.php?id_plant=GAAR',
    ),
    Native(
        'PESE7',
        'Rocky Mountain bee plant',
        'Peritoma serrulata',
        (5, 6, 7, 8, 9),
        ('white', 'purple'),
        ('mountain_west',),
        'https://www.wildflower.org/plants/result.php?id_plant=PESE7',
    ),
    Native(
        'ASSP',
        'Showy milkweed',
        'Asclepias speciosa',
        (5, 6, 7, 8, 9),
        ('pink', 'green', 'purple'),
        ('mountain_west', 'pacific_northwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=ASSP',
    ),
    Native(
        'LILE3',
        'Wild blue flax',
        'Linum lewisii',
        (3, 4, 5, 6, 7, 8, 9),
        ('blue', 'purple'),
        ('mountain_west',),
        'https://www.wildflower.org/plants/result.php?id_plant=LILE3',
    ),
    Native(
        'ERLA6',
        'Common woolly sunflower',
        'Eriophyllum lanatum',
        (6, 7, 8, 9),
        ('yellow',),
        ('pacific_northwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=ERLA6',
    ),
    Native(
        'LUPO2',
        'Bigleaf lupine',
        'Lupinus polyphyllus',
        (5,),
        ('pink', 'blue', 'purple'),
        ('pacific_northwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=LUPO2',
    ),
    Native(
        'CLAM',
        'Farewell to spring',
        'Clarkia amoena',
        (6, 7, 8),
        ('pink', 'purple'),
        ('pacific_northwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=CLAM',
    ),
    Native(
        'ACMI2',
        'Common yarrow',
        'Achillea millefolium',
        (4, 5, 6, 7, 8, 9),
        ('white', 'pink'),
        ('pacific_northwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=ACMI2',
    ),
    Native(
        'SYSU4',
        'Douglas aster',
        'Symphyotrichum subspicatum',
        (7, 8, 9),
        ('yellow', 'purple'),
        ('pacific_northwest',),
        'https://www.wildflower.org/plants/result.php?id_plant=SYSU4',
    ),
    Native(
        'ESCA2',
        'California poppy',
        'Eschscholzia californica',
        (2, 3, 4, 5, 6, 7, 8, 9, 10),
        ('orange', 'yellow'),
        ('california',),
        'https://www.wildflower.org/plants/result.php?id_plant=ESCA2',
    ),
    Native(
        'LUSU3',
        'Hollowleaf annual lupine',
        'Lupinus succulentus',
        (2, 3, 4, 5),
        ('blue', 'purple'),
        ('california',),
        'https://www.wildflower.org/plants/result.php?id_plant=LUSU3',
    ),
    Native(
        'LAPL',
        'Coastal tidytips',
        'Layia platyglossa',
        (3, 4, 5, 6),
        ('yellow',),
        ('california',),
        'https://www.wildflower.org/plants/result.php?id_plant=LAPL',
    ),
    Native(
        'NEME',
        'Baby blue eyes',
        'Nemophila menziesii',
        (2, 3, 4, 5, 6),
        ('blue',),
        ('california',),
        'https://www.wildflower.org/plants/result.php?id_plant=NEME',
    ),
    Native(
        'ASFA',
        'Mexican whorled milkweed',
        'Asclepias fascicularis',
        (6, 7, 8, 9),
        ('white', 'pink', 'green', 'purple'),
        ('california',),
        'https://www.wildflower.org/plants/result.php?id_plant=ASFA',
    ),
)

# Native plants of pond and stream edges, marshes and wet meadows, with bloom months and colours as the Lady Bird
# Johnson Wildflower Center gives them, each native to its regions there.
POND_EDGE = (
    Native(
        'POCO14',
        'Pickerelweed',
        'Pontederia cordata',
        (6, 7, 8, 9),
        ('blue', 'purple'),
        ('northeast', 'southeast', 'midwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=POCO14',
    ),
    Native(
        'IRVE2',
        'Harlequin blueflag',
        'Iris versicolor',
        (5, 6, 7, 8),
        ('blue', 'purple'),
        ('northeast', 'midwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=IRVE2',
    ),
    Native(
        'IRVI',
        'Virginia iris',
        'Iris virginica',
        (5,),
        ('blue', 'white'),
        ('southeast', 'midwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=IRVI',
    ),
    Native(
        'IRMI',
        'Rocky Mountain iris',
        'Iris missouriensis',
        (5, 6),
        ('purple',),
        ('great_plains', 'mountain_west', 'southwest', 'pacific_northwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=IRMI',
    ),
    Native(
        'LOCA2',
        'Cardinal flower',
        'Lobelia cardinalis',
        (5, 6, 7, 8, 9, 10),
        ('red',),
        ('northeast', 'southeast', 'midwest', 'great_plains', 'southwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=LOCA2',
    ),
    Native(
        'LOSI',
        'Great blue lobelia',
        'Lobelia siphilitica',
        (7, 8, 9, 10),
        ('blue', 'purple'),
        ('northeast', 'southeast', 'midwest', 'great_plains'),
        'https://www.wildflower.org/plants/result.php?id_plant=LOSI',
    ),
    Native(
        'SALA2',
        'Broadleaf arrowhead',
        'Sagittaria latifolia',
        (7, 8, 9),
        ('white',),
        ('northeast', 'southeast', 'midwest', 'great_plains', 'mountain_west', 'southwest', 'pacific_northwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=SALA2',
    ),
    Native(
        'CAPA5',
        'Yellow marsh marigold',
        'Caltha palustris',
        (4, 5),
        ('yellow',),
        ('northeast', 'midwest', 'pacific_northwest'),
        'https://www.wildflower.org/plants/result.php?id_plant=CAPA5',
    ),
    Native(
        'ASIN',
        'Swamp milkweed',
        'Asclepias incarnata',
        (6, 7, 8, 9, 10),
        ('pink', 'purple'),
        ('northeast', 'southeast', 'midwest', 'great_plains', 'mountain_west'),
        'https://www.wildflower.org/plants/result.php?id_plant=ASIN',
    ),
    Native(
        'VEHA2',
        'Swamp verbena',
        'Verbena hastata',
        (6, 7, 8, 9),
        ('blue', 'purple'),
        ('northeast', 'southeast', 'midwest', 'great_plains', 'mountain_west', 'southwest', 'pacific_northwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=VEHA2',
    ),
    Native(
        'ANCA10',
        'Yerba mansa',
        'Anemopsis californica',
        (3, 4, 5, 6, 7, 8, 9),
        ('white',),
        ('southwest', 'california'),
        'https://www.wildflower.org/plants/result.php?id_plant=ANCA10',
    ),
)
