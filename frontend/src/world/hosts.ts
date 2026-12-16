import type { Stage } from '../api/types'
import type { Spot } from './visitors'

export interface Host {
  genus: string
  source: string
}

// What a butterfly's or moth's caterpillars eat: `eats` for the guide, and each host genus with where it is recorded.
export interface Diet {
  eats: string
  hosts: Host[]
}

const MSU_MILKWEEDS = 'https://www.canr.msu.edu/uploads/resources/pdfs/Milkweeds_Monarchs.pdf'
const CSU_CABBAGEWORM = 'https://agsci.colostate.edu/agbio/ipm-pests/31986-2/'
const UMN_CABBAGEWORM = 'https://vegedge.umn.edu/node/16'
const UCI_PAINTED_LADY = 'https://nathistoc.bio.uci.edu/lepidopt/nymph/plady.htm'
const UW_PAINTED_LADY = 'https://hort.extension.wisc.edu/articles/painted-lady-butterfly-vanessa-cardui/'
const MDC_RED_ADMIRAL = 'https://mdc.mo.gov/discover-nature/field-guide/red-admiral'
const ADW_CLOUDED_SULPHUR = 'https://animaldiversity.org/accounts/Colias_philodice'
const ALABAMA_SPRING_AZURE = 'https://alabama.butterflyatlas.usf.edu/species/details/36'
const ILLINOIS_MOURNING_CLOAK = 'https://extension.illinois.edu/blogs/good-growing/2023-02-16-mourning-cloak-butterfly'
const NCSU_TIGER_SWALLOWTAIL = 'https://extensiongardener.ces.ncsu.edu/2023/11/our-state-butterfly-needs-native-trees/'
const MARYLAND_LUNA = 'https://news.maryland.gov/dnr/?p=33784'
const CLEMSON_LUNA = 'https://hgic.clemson.edu/factsheet/luna-moth/'
const UMASS_ROSY_MAPLE = 'https://www.umass.edu/agriculture-food-environment/landscape/publications-resources/insect-mite-guide/dryocampa-rubicunda'

export const DIETS: Partial<Record<string, Diet>> = {
  monarch: { eats: 'milkweeds', hosts: [{ genus: 'Asclepias', source: MSU_MILKWEEDS }] },
  cabbage_white: {
    eats: 'cabbage, kale and their kin, radish and nasturtium',
    hosts: [
      { genus: 'Brassica', source: CSU_CABBAGEWORM },
      { genus: 'Raphanus', source: UMN_CABBAGEWORM },
      { genus: 'Tropaeolum', source: UMN_CABBAGEWORM },
    ],
  },
  painted_lady: {
    eats: 'mallows, hollyhock and thistles',
    hosts: [
      { genus: 'Malva', source: UCI_PAINTED_LADY },
      { genus: 'Alcea', source: UW_PAINTED_LADY },
      { genus: 'Cirsium', source: UCI_PAINTED_LADY },
    ],
  },
  red_admiral: { eats: 'stinging nettle', hosts: [{ genus: 'Urtica', source: MDC_RED_ADMIRAL }] },
  clouded_sulphur: {
    eats: 'clovers and alfalfa',
    hosts: [
      { genus: 'Trifolium', source: ADW_CLOUDED_SULPHUR },
      { genus: 'Medicago', source: ADW_CLOUDED_SULPHUR },
    ],
  },
  spring_azure: {
    eats: 'dogwoods and viburnums',
    hosts: [
      { genus: 'Cornus', source: ALABAMA_SPRING_AZURE },
      { genus: 'Viburnum', source: ALABAMA_SPRING_AZURE },
    ],
  },
  mourning_cloak: {
    eats: 'willows and elms',
    hosts: [
      { genus: 'Salix', source: ILLINOIS_MOURNING_CLOAK },
      { genus: 'Ulmus', source: ILLINOIS_MOURNING_CLOAK },
    ],
  },
  eastern_tiger_swallowtail: {
    eats: 'cherries, tulip tree and ash',
    hosts: [
      { genus: 'Prunus', source: NCSU_TIGER_SWALLOWTAIL },
      { genus: 'Liriodendron', source: NCSU_TIGER_SWALLOWTAIL },
      { genus: 'Fraxinus', source: NCSU_TIGER_SWALLOWTAIL },
    ],
  },
  luna_moth: {
    eats: 'walnuts, sweetgum and birch',
    hosts: [
      { genus: 'Juglans', source: MARYLAND_LUNA },
      { genus: 'Liquidambar', source: MARYLAND_LUNA },
      { genus: 'Betula', source: CLEMSON_LUNA },
    ],
  },
  rosy_maple_moth: { eats: 'maples', hosts: [{ genus: 'Acer', source: UMASS_ROSY_MAPLE }] },
}

const AUDUBON_WAXWING = 'https://www.audubon.org/field-guide/bird/cedar-waxwing'
const AUDUBON_YELLOW_RUMP = 'https://www.audubon.org/field-guide/bird/yellow-rumped-warbler'

// The fruit a migrant feeds on in his pots, by genus: waxwings on juniper, dogwood and cherries, and yellow-rumped
// warblers on bayberry, wax myrtle and juniper berries (bayberry and wax myrtle are filed under Myrica or Morella).
export const FOODS: Partial<Record<string, Diet>> = {
  cedar_waxwing: {
    eats: 'juniper, dogwood and cherry fruit',
    hosts: [
      { genus: 'Juniperus', source: AUDUBON_WAXWING },
      { genus: 'Cornus', source: AUDUBON_WAXWING },
      { genus: 'Prunus', source: AUDUBON_WAXWING },
    ],
  },
  yellow_rumped_warbler: {
    eats: 'bayberry, wax myrtle and juniper berries',
    hosts: [
      { genus: 'Myrica', source: AUDUBON_YELLOW_RUMP },
      { genus: 'Morella', source: AUDUBON_YELLOW_RUMP },
      { genus: 'Juniperus', source: AUDUBON_YELLOW_RUMP },
    ],
  },
}

// A pot where caterpillars of some visitor could feed, and the plant there.
export interface HostSpot extends Spot {
  plant: string
  plantId: number
}

// The genus of a scientific name as written, with its authors, varieties or cultivars after it: "Brassica oleracea
// var. sabellica 'Lacinato'" is Brassica. A name not written as one, such as a common name, has none.
export const genusOf = (scientific: string) => /^(?:×\s?)?([A-Z][a-z]+)(?:\s|$)/.exec(scientific.trim())?.[1] ?? null

// The pots holding plants in leaf, by genus. A dormant plant hosts nothing, and one without a scientific name has no
// genus to match.
export function hostsOf(plants: { id: number; name: string; scientific_name: string | null; stage: Stage; at: Spot }[]) {
  const hosts = new Map<string, HostSpot[]>()
  for (const { id, name, scientific_name, stage, at } of plants) {
    const genus = scientific_name && stage !== 'dormant' ? genusOf(scientific_name) : null
    if (genus) hosts.set(genus, [...(hosts.get(genus) ?? []), { ...at, plant: name, plantId: id }])
  }
  return hosts
}
