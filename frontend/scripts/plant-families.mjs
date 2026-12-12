// Writes, from the catalogue, the plants with an authored model that a family's other plants are drawn as
// (src/world/plants/families.json), and every such other plant (src/test/familyPlants.json) for the tests.
// Rerun after adding a plant model or changing the catalogue.
// Usage: plant-families.mjs [catalogue folder]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const at = (path) => fileURLToPath(new URL(path, import.meta.url))
const [catalogue = at('../../backend/app/catalogue/plants')] = process.argv.slice(2)
const KEPT = ['height_in', 'spread_in', 'leaf_color', 'flower_color', 'fruit_color', 'fruit_unripe_color', 'fruit_size']

const folders = new Set(readdirSync(at('../public/models/plants')))
const plants = readdirSync(catalogue)
  .filter((name) => name.endsWith('.json'))
  .sort()
  .flatMap((name) => JSON.parse(readFileSync(`${catalogue}/${name}`, 'utf8')))
  .filter(({ model }) => model)
const authored = plants
  .filter(({ key }) => folders.has(key))
  .sort((a, b) => Number(b.key === b.model) - Number(a.key === a.model) || a.key.localeCompare(b.key))
const kept = (look) => Object.fromEntries(KEPT.map((field) => [field, look[field] ?? null]))
const families = Object.fromEntries(
  [...new Set(authored.map(({ model }) => model))]
    .sort()
    .map((model) => [model, authored.filter((plant) => plant.model === model).map(({ key, form, look }) => ({ key, form, look: kept(look) }))]),
)
const others = plants
  .filter(({ key, model }) => families[model] && !folders.has(key))
  .map(({ key, model, form, look }) => ({ key, model, form, fruiting: look.fruit_shape !== 'none', look: kept(look) }))

const write = (path, value) => writeFileSync(at(path), `${JSON.stringify(value, null, 2)}\n`)
write('../src/world/plants/families.json', families)
write('../src/test/familyPlants.json', others)
console.log(`[plant-families] families=${Object.keys(families).length} authored=${authored.length} others=${others.length}`)
