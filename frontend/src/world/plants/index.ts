import type * as THREE from 'three'
import type { Stage } from '../../api/types'
import { FORMS, MODEL_IDS, type ModelId, type PlantForm, type PlantLook } from '../types'
import { tomato } from './bespoke/veg'
import { FORM_DEFAULTS } from './looks'
import { make, type Recipe } from './recipe'

const BESPOKE: Partial<Record<ModelId, Recipe>> = { tomato }
const FORM_RECIPES: Partial<Record<PlantForm, Recipe>> = {}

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
  const bespoke = isModel(plant.model) ? BESPOKE[plant.model] : undefined
  if (bespoke) return make(bespoke, look, stage, `model:${plant.model}`)
  return make(FORM_RECIPES[form] ?? tomato, look, stage, `form:${form}`)
}
