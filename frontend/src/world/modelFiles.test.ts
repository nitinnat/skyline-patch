import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { loadTreeModels } from '../farm/treeModels'
import { loadHeroParts } from './hero'
import { authoredParts, plantModelReady } from './plantModels'
import { acquireVisitor } from './visitorModels'

const basil = { model: null, form: 'bushy_herb', catalogue_key: 'basil' }

function requests() {
  const asked: string[] = []
  const heard = ({ request }: { request: Request }) => asked.push(new URL(request.url).pathname)
  server.events.on('request:start', heard)
  return { asked, stop: () => server.events.removeListener('request:start', heard) }
}

test('a test that serves no models asks nothing of the network for them, and nothing is logged', async () => {
  const warned = vi.spyOn(console, 'warn')
  const { asked, stop } = requests()

  expect(authoredParts(basil, 'growing', 'leaf')).toBeUndefined()
  await plantModelReady(basil, 'growing')
  const robin = acquireVisitor('american_robin')
  expect(await robin.ready).toBeNull()
  robin.release()
  await expect(loadHeroParts()).rejects.toThrow('404')
  expect(await loadTreeModels()).toBeNull()

  stop()
  expect(authoredParts(basil, 'growing', 'leaf')).toBeNull()
  expect(asked).toEqual([])
  expect(warned).not.toHaveBeenCalled()
})

test('a test that serves models has them asked of its handlers', async () => {
  serveModels()
  const { asked, stop } = requests()

  await plantModelReady({ model: null, form: 'fern', catalogue_key: 'mint' }, 'growing')
  const wren = acquireVisitor('house_wren')
  await wren.ready
  wren.release()

  stop()
  expect(asked).toEqual(['/models/plants/mint/growing.glb', '/models/plants/forms/fern/growing.glb', '/models/visitors/house_wren.glb'])
})
