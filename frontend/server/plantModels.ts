import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const ID = 'virtual:plant-models'
const LOADED = `\0${ID}`

// Every plant model under `dir`, as its path without the extension: only what the static server serves, which leaves
// out dotfiles and links.
export const listPlantModels = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter(({ name }) => !name.startsWith('.'))
    .flatMap((entry) => {
      if (entry.isDirectory()) return listPlantModels(`${dir}/${entry.name}`).map((file) => `${entry.name}/${file}`)
      return entry.isFile() && entry.name.endsWith('.glb') ? [entry.name.slice(0, -'.glb'.length)] : []
    })
    .sort()

// The list of plant models as a module, read from the folder whenever it is built, so the loader asks only for files
// that exist and the list cannot fall behind the folder.
export function plantModels(dir: string): Plugin {
  return {
    name: 'plant-models',
    resolveId: (id) => (id === ID ? LOADED : undefined),
    load: (id) => (id === LOADED ? `export default ${JSON.stringify(listPlantModels(dir))}` : undefined),
    configureServer({ watcher, moduleGraph, ws }) {
      const folder = resolve(dir)
      const relist = (file: string) => {
        const module = moduleGraph.getModuleById(LOADED)
        if (!module || !file.startsWith(folder)) return
        moduleGraph.invalidateModule(module)
        ws.send({ type: 'full-reload' })
      }
      watcher.on('add', relist).on('unlink', relist)
    },
  }
}
