import type * as THREE from 'three'
import type { Stage } from '../../api/types'
import { FORMS, MODEL_IDS, type ModelId, type PlantForm, type PlantLook } from '../types'
import * as flowers from './bespoke/flowers'
import * as herbs from './bespoke/herbs'
import * as house from './bespoke/house'
import * as veg from './bespoke/veg'
import { FORM_RECIPES } from './forms'
import { FORM_DEFAULTS } from './looks'
import { make, type Recipe } from './recipe'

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
}

export function buildPlant(plant: PlantInput, stage: Stage): THREE.Object3D {
  const form = isForm(plant.form) ? plant.form : 'bushy_herb'
  const look = plant.look ?? FORM_DEFAULTS[form].look
  if (isModel(plant.model)) return make(BESPOKE[plant.model], look, stage, `model:${plant.model}`)
  return make(FORM_RECIPES[form], look, stage, `form:${form}`)
}

export { setPlantSway, setWind } from './kit'
