import { TIMED_ACTS } from './actConditions'
import type { Creature, Mode, WildAct } from './flock'
import type { Body } from './visitors'

// What a visitor can be sketched doing: the ways it holds still on the farm and the habits it does there.
export type SketchAct = Extract<Mode, 'perched' | 'ground' | 'hover' | 'settled' | 'laying'> | Exclude<WildAct, 'still' | 'dart' | 'drift' | 'turn'>

export interface Sketchable {
  act: SketchAct
  caption: string
  source: string
  // When to look, for an act that keeps a real hour or weather.
  hint?: string
}

const HOLDS = new Set<Mode>(['perched', 'ground', 'hover', 'settled', 'laying'])
const HABITS = new Set<WildAct>(['preen', 'stretch', 'dust', 'bathe', 'sing', 'cache', 'bask', 'flick', 'dip', 'rest', 'sitUp', 'groom', 'dig', 'binky', 'croak', 'snap'])
const holds = (mode: Mode): mode is Extract<SketchAct, Mode> => HOLDS.has(mode)
const habit = (act: WildAct): act is Extract<SketchAct, WildAct> => HABITS.has(act)

// What it is doing now if it is still enough to draw: its habit if that is one worth a sketch, otherwise how it holds.
export function actOf({ mode, habit: { act } }: Creature): SketchAct | null {
  if (!holds(mode)) return null
  return habit(act) ? act : mode
}

export const ACT_LABELS: Record<SketchAct, string> = {
  perched: 'perched',
  ground: 'feeding on the ground',
  hover: 'hovering',
  settled: 'sipping nectar',
  laying: 'laying eggs',
  preen: 'preening',
  stretch: 'stretching a wing',
  dust: 'dust bathing',
  bathe: 'bathing',
  sing: 'singing at dawn',
  cache: 'caching food',
  bask: 'basking',
  flick: 'flicking its wings',
  dip: 'dipping into a flower',
  rest: 'resting',
  sitUp: 'sitting up',
  groom: 'grooming',
  dig: 'digging',
  binky: 'leaping',
  croak: 'calling',
  snap: 'snapping up an insect',
}

export interface PlatePose {
  flap: number
  spread: number
  throat: number
  tilt: number
  twist: number
}

// Each act drawn at its fullest, from the same numbers the farm poses it with.
const ACT_POSES: Partial<Record<SketchAct, Partial<PlatePose>>> = {
  preen: { tilt: 0.3, twist: 0.6, spread: 0.57, flap: -0.15 },
  stretch: { tilt: -0.15, spread: 1, flap: 0.5 },
  dust: { tilt: 0.3, twist: 0.25, spread: 0.85, flap: 0.25 },
  bathe: { tilt: 0.4, spread: 0.75, flap: 0.5 },
  sing: { tilt: -0.35 },
  cache: { tilt: 0.5, twist: 0.35 },
  settled: { flap: 1.25 },
  bask: { flap: 0.06 },
  flick: { flap: 0.75 },
  laying: { flap: 1.2, tilt: 0.3 },
  dip: { tilt: 0.3 },
  rest: { flap: 0.05 },
  sitUp: { tilt: -0.6 },
  groom: { tilt: -0.45 },
  dig: { tilt: 0.6 },
  binky: { tilt: -0.25, twist: 0.9 },
  croak: { throat: 1, tilt: -0.12 },
  snap: { tilt: 0.3 },
}

export const platePose = (base: { flap: number; spread: number }, body: Body, act: SketchAct): PlatePose => ({
  ...base,
  throat: body === 'amphibian' ? 0.12 : 0,
  tilt: 0,
  twist: 0,
  ...(act === 'ground' && body === 'bird' ? { tilt: 0.55 } : ACT_POSES[act]),
})

// Every act each visitor can be sketched doing, with what it is and where that is recorded. Only acts the farm shows
// that visitor doing are here, and only where a source records that species doing it.
export const SKETCHES: Record<string, Sketchable[]> = {
  american_robin: [
    { act: 'perched', caption: 'Robins most often sing from a perch high in a tree.', source: 'https://animaldiversity.org/accounts/Turdus_migratorius/' },
    { act: 'ground', caption: 'Robins run a few steps across the lawn, stop with head cocked, and stare down for earthworms.', source: 'https://www.allaboutbirds.org/guide/American_Robin/lifehistory' },
  ],
  american_goldfinch: [
    { act: 'perched', caption: 'Goldfinches balance on thistle and dandelion seedheads to pluck out the seeds.', source: 'https://www.allaboutbirds.org/guide/American_Goldfinch/lifehistory' },
    { act: 'ground', caption: 'Goldfinches happily feed on the ground under feeders, picking up spilled seed.', source: 'https://www.allaboutbirds.org/guide/American_Goldfinch/overview' },
  ],
  black_capped_chickadee: [
    { act: 'perched', caption: 'Chickadees hop about in trees and cling to branches upside down while feeding.', source: 'https://www.pa.gov/agencies/pgc/wildlife/discover-pa-wildlife/chickadees' },
    { act: 'ground', caption: 'Chickadees hop rather than walk, and now and then forage down on the ground.', source: 'https://animaldiversity.org/accounts/Parus_atricapillus/' },
  ],
  house_wren: [
    { act: 'perched', caption: 'House wrens perch with their tails cocked straight up.', source: 'https://animaldiversity.org/accounts/Troglodytes_aedon/' },
    { act: 'ground', caption: 'House wrens investigate the ground with quick hops, hunting insects and spiders.', source: 'https://www.allaboutbirds.org/guide/House_Wren/lifehistory' },
  ],
  song_sparrow: [
    { act: 'perched', caption: 'Male song sparrows sing from exposed perches such as low shrubs and small tree limbs.', source: 'https://www.allaboutbirds.org/guide/Song_Sparrow/lifehistory' },
    { act: 'ground', caption: 'Song sparrows walk or hop on the ground, foraging low and out of sight.', source: 'https://www.allaboutbirds.org/guide/Song_Sparrow/lifehistory' },
  ],
  northern_cardinal: [
    { act: 'perched', caption: 'Cardinals pick conspicuous, fairly high perches to sing from.', source: 'https://www.allaboutbirds.org/guide/Northern_Cardinal/lifehistory' },
    { act: 'ground', caption: 'Cardinals hop through low branches and forage on or near the ground.', source: 'https://www.allaboutbirds.org/guide/Northern_Cardinal/lifehistory' },
    { act: 'preen', caption: 'Cardinals often preen from a high branch of a shrub.', source: 'https://www.allaboutbirds.org/guide/Northern_Cardinal/lifehistory' },
    { act: 'bathe', caption: 'Cardinals like to nest near streams, which give them water to drink and bathe in.', source: 'https://dnr.maryland.gov/wildlife/Pages/habitat/wacardinal.aspx' },
  ],
  dark_eyed_junco: [
    { act: 'perched', caption: 'Juncos spend their daylight hours either perching or foraging for food.', source: 'https://animaldiversity.org/accounts/Junco_hyemalis/' },
    { act: 'ground', caption: 'Juncos hop along the ground, pecking and scratching at leaf litter for seeds.', source: 'https://www.allaboutbirds.org/guide/Dark-eyed_Junco/lifehistory' },
  ],
  eastern_bluebird: [
    { act: 'perched', caption: 'Bluebirds perch on wires and fence posts, watching open fields for insects.', source: 'https://www.allaboutbirds.org/guide/Eastern_Bluebird/lifehistory' },
    { act: 'ground', caption: 'Bluebirds flutter down from a perch to grab insects on the ground.', source: 'https://www.allaboutbirds.org/guide/Eastern_Bluebird/lifehistory' },
    { act: 'bathe', caption: 'Bluebirds come to shallow water to bathe, especially with a perch nearby.', source: 'https://extension.psu.edu/managing-habitat-for-eastern-bluebirds' },
  ],
  blue_jay: [
    { act: 'ground', caption: 'Blue jays pick up nuts and seeds on the ground as well as in trees and shrubs.', source: 'https://www.allaboutbirds.org/guide/Blue_Jay/lifehistory' },
  ],
  eastern_screech_owl: [
    { act: 'perched', caption: 'Screech-owls sit and wait in trees, then pounce on prey passing below.', source: 'https://www.allaboutbirds.org/guide/Eastern_Screech-Owl/lifehistory' },
    { act: 'ground', caption: 'Screech-owls will hop and walk on the ground when chasing prey.', source: 'https://animaldiversity.org/accounts/Otus_asio/' },
  ],
  great_horned_owl: [
    { act: 'perched', caption: 'Great horned owls hunt from a perch, watching for prey before swooping down.', source: 'https://animaldiversity.org/accounts/Bubo_virginianus/' },
  ],
  black_capped_chickadee_fledgling: [
    { act: 'perched', caption: 'Young chickadees flutter from the nest to nearby branches, where parents keep feeding them.', source: 'https://arboretum.harvard.edu/stories/black-capped-chickadees-from-egg-to-airborne' },
  ],
  monarch: [
    { act: 'settled', caption: 'Adult monarchs visit flowers to feed on nectar.', source: 'https://animaldiversity.org/accounts/Danaus_plexippus/' },
    { act: 'laying', caption: 'Monarch females lay their eggs on milkweed plants.', source: 'https://animaldiversity.org/accounts/Danaus_plexippus/' },
  ],
  eastern_tiger_swallowtail: [
    { act: 'settled', caption: 'Tiger swallowtails sip nectar from a wide range of bright, sunny flowers.', source: 'https://extensiongardener.ces.ncsu.edu/2023/11/our-state-butterfly-needs-native-trees/' },
    { act: 'laying', caption: 'Tiger swallowtails lay eggs on the leaves of trees like black cherry and tulip tree.', source: 'https://extensiongardener.ces.ncsu.edu/2023/11/our-state-butterfly-needs-native-trees/' },
  ],
  cabbage_white: [
    { act: 'settled', caption: 'Cabbage whites sip nectar from flowers such as mustards, dandelions, clovers and asters.', source: 'https://animaldiversity.org/accounts/Pieris_rapae/' },
    { act: 'laying', caption: 'Cabbage whites lay single eggs on cabbage-family leaves, which their caterpillars eat.', source: 'https://vegedge.umn.edu/node/16' },
  ],
  red_admiral: [
    { act: 'settled', caption: 'Red admirals nectar at flowers such as milkweed, aster and alfalfa.', source: 'https://animaldiversity.org/accounts/Vanessa_atalanta/' },
    { act: 'laying', caption: 'Red admiral females lay single eggs on the leaves of their caterpillars\' host plants.', source: 'https://mdc.mo.gov/discover-nature/field-guide/red-admiral' },
    { act: 'bask', caption: 'Male red admirals perch in sunlit spots in the afternoon, waiting for females.', source: 'https://animaldiversity.org/accounts/Vanessa_atalanta/' },
  ],
  painted_lady: [
    { act: 'settled', caption: 'Painted ladies feed on nectar from tall flowers like asters, blazing star and zinnias.', source: 'https://hort.extension.wisc.edu/articles/painted-lady-butterfly-vanessa-cardui/' },
    { act: 'laying', caption: 'Painted ladies lay pinhead-sized green eggs one at a time on thistles, mallows and more.', source: 'https://hort.extension.wisc.edu/articles/painted-lady-butterfly-vanessa-cardui/' },
  ],
  clouded_sulphur: [
    { act: 'settled', caption: 'Clouded sulphurs nectar at alfalfa, clover, milkweed and self-heal flowers.', source: 'https://animaldiversity.org/accounts/Colias_philodice/' },
    { act: 'laying', caption: 'Clouded sulphur caterpillars feed on clovers, alfalfa and other legumes.', source: 'https://animaldiversity.org/accounts/Colias_philodice/' },
  ],
  spring_azure: [
    { act: 'settled', caption: 'Spring azures sip nectar from the small flowers of flowering dogwood.', source: 'https://alabama.butterflyatlas.usf.edu/species/details/36' },
    { act: 'laying', caption: 'Spring azures lay eggs in dogwood flower clusters, and the caterpillars eat the buds.', source: 'https://alabama.butterflyatlas.usf.edu/species/details/36' },
  ],
  mourning_cloak: [
    { act: 'settled', caption: 'Mourning cloaks would rather sip tree sap and rotting fruit than flower nectar.', source: 'https://extension.illinois.edu/blogs/good-growing/2023-02-16-mourning-cloak-butterfly' },
    { act: 'laying', caption: 'Mourning cloaks lay their eggs in rings around the twigs of willows and other trees.', source: 'https://animaldiversity.org/accounts/Nymphalis_antiopa/' },
    { act: 'bask', caption: 'Mourning cloaks pick sunny spots on leaves or tree trunks to soak up the sun.', source: 'https://animaldiversity.org/accounts/Nymphalis_antiopa/' },
  ],
  luna_moth: [
    { act: 'hover', caption: 'Luna moths fly at night and are drawn to well-lit areas in the evening.', source: 'https://hgic.clemson.edu/factsheet/luna-moth/' },
    { act: 'laying', caption: 'Female luna moths seek out host trees such as walnut and hickory to lay their eggs.', source: 'https://animaldiversity.org/accounts/Actias_luna/' },
  ],
  rosy_maple_moth: [
    { act: 'laying', caption: 'Rosy maple moths lay clusters of yellow eggs under maple leaves.', source: 'https://animaldiversity.org/accounts/Dryocampa_rubicunda/' },
  ],
  miller_moth: [
    { act: 'hover', caption: 'Miller moths fly toward lights at night during their spring migration.', source: 'https://extension.colostate.edu/topic-areas/insects/miller-moths-5-597/' },
  ],
  winter_moth: [
    { act: 'hover', caption: 'Male winter moths flutter around outdoor lamps and holiday lights.', source: 'https://www.umass.edu/agriculture-food-environment/landscape/fact-sheets/winter-moth-identification-management' },
  ],
  honeybee: [
    { act: 'hover', caption: 'Honeybee workers forage from flower to flower, usually sticking to one kind per trip.', source: 'https://mdc.mo.gov/discover-nature/field-guide/honeybee' },
    { act: 'dip', caption: 'Honeybees drink nectar and pack pollen into baskets on their hind legs.', source: 'https://mdc.mo.gov/discover-nature/field-guide/honeybee' },
  ],
  bumblebee: [
    { act: 'hover', caption: 'By day, bumblebees forage among flowers for nectar and pollen.', source: 'https://mdc.mo.gov/discover-nature/field-guide/bumblebees' },
    { act: 'dip', caption: 'Bumblebees buzz flowers to shake loose pollen held tight on the anthers.', source: 'https://mdc.mo.gov/discover-nature/field-guide/bumblebees' },
    { act: 'rest', caption: 'Bumblebees often sleep at night clinging to the underside of a leaf.', source: 'https://mdc.mo.gov/discover-nature/field-guide/bumblebees' },
  ],
  flower_fly: [
    { act: 'hover', caption: 'Flower flies hover in place near flowers and can abruptly shift position.', source: 'https://www.fs.usda.gov/wildflowers/pollinators/pollinator-of-the-month/flower_flies.shtml' },
    { act: 'dip', caption: 'Adult hover flies feed on nectar and pollen from small flowers like dill and alyssum.', source: 'https://hort.extension.wisc.edu/articles/hover-flower-or-syrphid-flies-syrphidae/' },
  ],
  mason_bee: [
    { act: 'hover', caption: 'Blue orchard bees fly in spring, visiting apple, pear, cherry and plum blossoms.', source: 'https://mdc.mo.gov/discover-nature/field-guide/blue-orchard-bee' },
    { act: 'dip', caption: 'Mason bees carry pollen on their bellies rather than on their legs.', source: 'https://www.fs.usda.gov/wildflowers/pollinators/pollinator-of-the-month/mason_bees.shtml' },
  ],
  green_darner: [
    { act: 'hover', caption: 'Green darners often hover in place, facing into a strong breeze.', source: 'https://animaldiversity.org/accounts/Anax_junius/' },
    { act: 'rest', caption: 'Green darners rest by hanging downward from low plants, gripping with their legs.', source: 'https://animaldiversity.org/accounts/Anax_junius/' },
  ],
  eastern_cottontail: [
    { act: 'ground', caption: 'In summer, cottontails graze mostly on grasses, clover and wild strawberry.', source: 'https://animaldiversity.org/accounts/Sylvilagus_floridanus/' },
    { act: 'sitUp', caption: 'Cottontails stand on their hind legs, forepaws tucked to the chest, to check around.', source: 'https://animaldiversity.org/accounts/Sylvilagus_floridanus/' },
    { act: 'groom', caption: 'Cottontails spend the day crouched in a thicket, napping and grooming.', source: 'https://animaldiversity.org/accounts/Sylvilagus_floridanus/' },
    { act: 'binky', caption: 'Courting cottontails crouch face to face until one leaps about two feet into the air.', source: 'https://animaldiversity.org/accounts/Sylvilagus_floridanus/' },
  ],
  eastern_chipmunk: [
    { act: 'ground', caption: 'Chipmunks forage mostly on the ground, though they climb well too.', source: 'https://animaldiversity.org/accounts/Tamias_striatus/' },
    { act: 'dig', caption: 'Chipmunks stuff nuts and seeds into their cheek pouches and carry them to their burrows.', source: 'https://mdc.mo.gov/discover-nature/field-guide/eastern-chipmunk' },
  ],
  gray_squirrel: [
    { act: 'ground', caption: 'Gray squirrels forage on the ground, even digging through snow for nuts they buried.', source: 'https://dnr.maryland.gov/wildlife/Pages/plants_wildlife/easterngraysquirrel.aspx' },
    { act: 'dig', caption: 'Gray squirrels bury nuts one by one and find them later by memory and smell.', source: 'https://animaldiversity.org/accounts/Sciurus_carolinensis/' },
  ],
  american_toad: [
    { act: 'ground', caption: 'On summer nights, toads catch insects that drop to the ground under outdoor lights.', source: 'https://mdc.mo.gov/discover-nature/field-guide/eastern-american-toad' },
    { act: 'croak', caption: 'Male American toads call with a long, high-pitched trill in spring.', source: 'https://mdc.mo.gov/discover-nature/field-guide/eastern-american-toad' },
    { act: 'snap', caption: 'American toads shoot out a sticky tongue to catch insects.', source: 'https://animaldiversity.org/accounts/Anaxyrus_americanus/' },
  ],
  green_frog: [
    { act: 'ground', caption: 'Green frogs sit along the shoreline, hunting land prey with water close by.', source: 'https://animaldiversity.org/accounts/Lithobates_clamitans/' },
    { act: 'croak', caption: 'Male green frogs call with an explosive bong, like a loose banjo string.', source: 'https://mdc.mo.gov/discover-nature/field-guide/green-frog' },
  ],
}

// The acts in the table and those that keep a real hour or weather, the timed act's own condition and source taking
// the place of the table's where both name it.
export function sketchesOf(key: string): Sketchable[] {
  const timed = TIMED_ACTS.filter(({ visitors, act }) => visitors.includes(key) && act !== 'still')
  const plain = (SKETCHES[key] ?? []).filter(({ act }) => !timed.some((row) => row.act === act))
  return [...plain, ...timed.flatMap(({ act, caption, source, hint }) => (habit(act) ? [{ act, caption, source, hint }] : []))]
}
export const sketchable = (key: string, act: SketchAct) => sketchesOf(key).some((entry) => entry.act === act)
