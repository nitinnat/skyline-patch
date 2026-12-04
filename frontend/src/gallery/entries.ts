import { FORM_DEFAULTS, MODEL_DEFAULTS } from '../world/plants/looks'
import { FORMS, MODEL_IDS, type PlantKind } from '../world/types'

export type Entry =
  | { id: string; title: string; detail: string; kind: 'hero' | 'pots' }
  | { id: string; title: string; detail: string; kind: 'plant'; plant: PlantKind }

export function galleryEntries(only?: string[]): Entry[] {
  const all: Entry[] = [
    { id: 'hero', title: 'The hero', detail: 'Everyday, weekend and gardening; idle, water and wave', kind: 'hero' },
    { id: 'pots', title: 'Pots and markers', detail: 'Three sizes, three glazes, the cloche and the five markers', kind: 'pots' },
    ...MODEL_IDS.map((model): Entry => {
      const { name, form, look } = MODEL_DEFAULTS[model]
      return { id: model, title: name, detail: `Model ${model}`, kind: 'plant', plant: { model, form, look } }
    }),
    ...FORMS.map((form): Entry => {
      const { name, look } = FORM_DEFAULTS[form]
      return { id: `form-${form}`, title: name, detail: `Form ${form}`, kind: 'plant', plant: { model: null, form, look } }
    }),
  ]
  return only?.length ? all.filter(({ id }) => only.includes(id)) : all
}
