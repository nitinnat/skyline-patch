import type * as THREE from 'three'
import type { Stage } from '../../api/types'
import { authoredParts } from '../plantModels'
import { FORMS, MODEL_IDS, type ModelId, type PlantForm, type PlantLook } from '../types'
import * as flowers from './bespoke/flowers'
import * as herbs from './bespoke/herbs'
import * as house from './bespoke/house'
import * as veg from './bespoke/veg'
import { FORM_RECIPES } from './forms'
import { meshes } from './kit'
import { FORM_DEFAULTS } from './looks'
import { make, type Recipe } from './recipe'
import type { Foliage } from './seasonal'

const BESPOKE: Record<ModelId, Recipe> = {
  ...veg,
  ...herbs,
  ...house,
  ...flowers,
}

const isModel = (model: string | null): model is ModelId => MODEL_IDS.some((id) => id === model)
const isForm = (form: string): form is PlantForm => FORMS.some((id) => id === form)

export interface PlantInput {
  model: string | null
  form: string
  look?: PlantLook | null
  catalogue_key?: string | null
}

// A seedling is too small to show the season, so only grown plants follow it. An authored model for the species or
// its form stands in for the procedural plant once it has loaded, its fruit kept inside a cloche when one is on.
export function buildPlant(plant: PlantInput, stage: Stage, foliage: Foliage = 'leaf', sheltered = false): THREE.Object3D {
  const form = isForm(plant.form) ? plant.form : 'bushy_herb'
  const look = plant.look ?? FORM_DEFAULTS[form].look
  const shown = stage === 'seedling' ? 'leaf' : foliage
  const authored = authoredParts({ ...plant, form }, stage, shown, sheltered)
  if (authored) return meshes(authored.parts, true, authored.atlas)
  if (isModel(plant.model)) return make(BESPOKE[plant.model], look, stage, `model:${plant.model}`, shown)
  return make(FORM_RECIPES[form], look, stage, `form:${form}`, shown)
}

export { setPlantSway, setWind, shelterPlant } from './kit'
export { type Foliage, foliageFor } from './seasonal'
