import * as THREE from 'three'
import type { Stage } from '../../api/types'
import { FORMS, MODEL_IDS, type ModelId, type PlantForm, type PlantLook } from '../types'
import * as flowers from './bespoke/flowers'
import * as herbs from './bespoke/herbs'
import * as house from './bespoke/house'
import * as veg from './bespoke/veg'
import { FORM_RECIPES } from './forms'
import { FORM_DEFAULTS } from './looks'
import { authoredPlant } from '../plantModels'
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

// A seedling is too small to show the season, so only grown plants follow it.
// The procedural plant shows at once; an authored model for the species or form swaps in when it has loaded.
export function buildPlant(plant: PlantInput, stage: Stage, foliage: Foliage = 'leaf'): THREE.Object3D {
  const form = isForm(plant.form) ? plant.form : 'bushy_herb'
  const look = plant.look ?? FORM_DEFAULTS[form].look
  const shown = stage === 'seedling' ? 'leaf' : foliage
  const procedural = isModel(plant.model)
    ? make(BESPOKE[plant.model], look, stage, `model:${plant.model}`, shown)
    : make(FORM_RECIPES[form], look, stage, `form:${form}`, shown)
  const slot = new THREE.Group()
  slot.add(procedural)
  void authoredPlant(plant, stage, shown).then((authored) => {
    if (authored) slot.clear().add(authored)
  })
  return slot
}

export { setPlantSway, setWind } from './kit'
export { deciduous, type Foliage, foliageFor } from './seasonal'
