import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, onTestFinished, test, vi } from 'vitest'
import { keys, useFarm, useToday } from '../api/queries'
import type { ColdCrop, FarmBed, FarmOut, PickedOut, PlantingIn, TodayPot } from '../api/types'
import { bridge } from '../farm/bridge'
import { bedQuests, CROPS, plantedBeds, planting as plantingOf, todayPot } from '../test/beds'
import { demoAction, demoFarm, demoJournal, demoOutlook, demoPhoto, demoPostcards, demoToday, server } from '../test/handlers'
import { BedSheet } from './BedSheet'

vi.mock('../farm/postcard', async (original) => ({
  ...(await original<typeof import('../farm/postcard')>()),
  composePostcard: async () => new Blob(['card'], { type: 'image/webp' }),
}))

const DAY = '2026-01-15'

function open(
  farm: FarmOut,
  bed: FarmBed,
  onToast = vi.fn(),
  pot: TodayPot = todayPot(farm, bed),
  greenhouse = false,
  client = new QueryClient(),
) {
  render(
    <QueryClientProvider client={client}>
      <BedSheet
        bed={bed}
        pot={pot}
        quests={bed.plantings.length ? bedQuests(bed) : []}
        day={DAY}
        timezone="America/Chicago"
        greenhouse={greenhouse}
        onToast={onToast}
        onPaid={vi.fn()}
        onClose={vi.fn()}
        onGrow={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return onToast
}

function emptyBed() {
  const farm = plantedBeds(demoFarm)
  const bed = { ...farm.beds[1], plantings: [] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [] } : pot))
  return { farm, bed }
}

const square = (x: number, y: number) => screen.getByRole('button', { name: new RegExp(`^Row ${y}, column ${x}\\b`) })
const selected = (x: number, y: number) => square(x, y).closest('[role="gridcell"]')

function planting() {
  const sent: PlantingIn[] = []
  server.use(
    http.get('/api/beds/crops', () => HttpResponse.json(CROPS)),
    http.post('/api/beds/:id/plantings', async ({ request }) => {
      sent.push((await request.json()) as PlantingIn)
      return HttpResponse.json({}, { status: 201 })
    }),
  )
  return sent
}

test('an empty bed shows a square for every square foot and asks for a tap or a drag', () => {
  const { farm, bed } = emptyBed()
  open(farm, bed)

  expect(within(screen.getByRole('grid', { name: 'Bed squares' })).getAllByRole('button')).toHaveLength(16)
  expect(screen.getByText('Tap a square, or drag across several, to plant it.')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Bed size' })).toBeInTheDocument()
})

test('Plan a season opens the bed’s plan for a coming season', async () => {
  server.use(
    http.get('/api/plans', () => HttpResponse.json({ seasons: [{ key: '2026-spring', starts: '2026-03-01' }], items: [] })),
  )
  const { farm, bed } = emptyBed()
  open(farm, bed)

  await userEvent.setup().click(screen.getByRole('button', { name: 'Plan a season' }))

  expect(await screen.findByRole('dialog', { name: `Plan for ${bed.name}` })).toBeInTheDocument()
  expect(await screen.findByText('Spring 2026')).toBeInTheDocument()
})

test('planted squares show their crop, one to a square with how many grow in it, and one over a sprawling crop’s block', () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[1])
  const marks = (name: string) => screen.getByRole('grid', { name: 'Bed squares' }).querySelectorAll(`[data-crop="${name}"]`)

  expect([marks('Zucchini').length, marks('Radish').length, marks('Carrot').length]).toEqual([1, 4, 3])
  expect(marks('Zucchini')[0].closest('[data-block]')).toHaveStyle({ gridColumn: '1 / span 3', gridRow: '1 / span 3' })
  expect(square(4, 1)).toHaveTextContent('16')
  expect(square(1, 1)).toHaveTextContent('')
})

test('tapping a square, picking radish and planting it sows sixteen radishes in that square', async () => {
  const sent = planting()
  const { farm, bed } = emptyBed()
  const onToast = open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(2, 3))
  await user.click(await screen.findByRole('radio', { name: /Radish/ }))

  expect(screen.getByText('16 plants, 16 to a square.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Plant Radish' }))
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ catalogue_key: 'radish', x: 1, y: 2, w: 1, h: 1, start: 'sow', on: DAY })
  await vi.waitFor(() => expect(onToast).toHaveBeenCalledWith('Radish: 16 plants over 1 square.'))
})

test('a drag across squares chooses the block between them, and seedlings carry their planting-out day', async () => {
  const sent = planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()
  document.elementFromPoint = () => square(2, 1)
  onTestFinished(() => void Reflect.deleteProperty(document, 'elementFromPoint'))

  fireEvent.pointerDown(square(1, 1))
  fireEvent.pointerMove(square(1, 1), { buttons: 1 })
  fireEvent.pointerUp(square(1, 1))
  expect(screen.getByText('Plant 2 squares (2 x 1 ft)')).toBeInTheDocument()
  await user.click(await screen.findByRole('radio', { name: /Lettuce/ }))
  await user.click(screen.getByRole('radio', { name: 'Seedlings' }))
  fireEvent.change(screen.getByLabelText('Planted out on'), { target: { value: '2026-01-10' } })
  await user.click(screen.getByRole('button', { name: 'Plant Lettuce' }))

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ catalogue_key: 'lettuce', x: 0, y: 0, w: 2, h: 1, start: 'plant_out', on: '2026-01-10' })
})

test('a sprawling crop on too few squares is refused before it is sent', async () => {
  planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(1, 1))
  await user.click(await screen.findByRole('radio', { name: /Zucchini/ }))

  expect(screen.getByText('Each Zucchini needs a block of 3 x 3 squares.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Plant Zucchini' })).toBeDisabled()
})

test('a square chosen with the keyboard grows to the block a sprawling crop needs, and plants it', async () => {
  const sent = planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()

  await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))
  act(() => square(2, 2).focus())
  await user.keyboard('{Enter}')
  expect(screen.getByText('Plant 1 square (1 x 1 ft)')).toBeInTheDocument()
  await user.click(await screen.findByRole('radio', { name: /Zucchini/ }))

  expect(screen.getByText('Plant 9 squares (3 x 3 ft)')).toBeInTheDocument()
  expect(selected(4, 4)).toHaveAttribute('aria-selected', 'true')
  expect(selected(1, 1)).toHaveAttribute('aria-selected', 'false')
  await user.click(screen.getByRole('radio', { name: /Lettuce/ }))
  expect(screen.getByText('Plant 1 square (1 x 1 ft)')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: /Zucchini/ }))
  await user.click(screen.getByRole('button', { name: 'Plant Zucchini' }))

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ catalogue_key: 'zucchini', x: 1, y: 1, w: 3, h: 3 })
})

async function tallBed() {
  const { farm, bed } = emptyBed()
  open(farm, { ...bed, h: 8, max_h: 8 })
  const dialog = screen.getByRole('dialog')
  await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
  act(() => within(dialog).getAllByRole('button')[0].focus())
  return userEvent.setup()
}

const inTabOrder = () => within(screen.getByRole('grid', { name: 'Bed squares' })).getAllByRole('button').filter((one) => one.tabIndex === 0)

test('the squares are one Tab stop, and the arrow keys, Home, End and the page keys move through them', async () => {
  const user = await tallBed()

  await user.tab()
  expect(square(1, 1)).toHaveFocus()
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}')
  expect(square(2, 8)).toHaveFocus()
  expect(inTabOrder()).toEqual([square(2, 8)])
  await user.keyboard('{ArrowDown}{End}')
  expect(square(4, 8)).toHaveFocus()
  await user.keyboard('{PageUp}')
  expect(square(4, 1)).toHaveFocus()
  await user.keyboard('{Home}{PageDown}')
  expect(square(1, 8)).toHaveFocus()
  await user.keyboard('{Control>}{Home}{/Control}')
  expect(square(1, 1)).toHaveFocus()
  await user.keyboard('{Control>}{End}{/Control}')
  expect(square(4, 8)).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('grid', { name: 'Bed squares' })).not.toContainElement(document.activeElement as HTMLElement)
  await user.tab({ shift: true })
  expect(square(4, 8)).toHaveFocus()
})

test('Enter on a free square hands the keyboard to the crop search, and Esc gives it back to the square', async () => {
  planting()
  const user = await tallBed()

  await user.tab()
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}{Enter}')
  expect(screen.getByRole('searchbox', { name: 'Find a vegetable' })).toHaveFocus()
  expect(screen.getByText('Plant 1 square (1 x 1 ft)')).toBeInTheDocument()
  await user.keyboard('{Escape}')

  expect(screen.queryByRole('region', { name: 'Plant these squares' })).not.toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(square(2, 3)).toHaveFocus()
})

test('the first Esc in the crop search clears its text, and the second lets go of the squares', async () => {
  planting()
  const user = await tallBed()

  await user.tab()
  await user.keyboard('{Enter}zuc{Escape}')
  const search = screen.getByRole('searchbox', { name: 'Find a vegetable' })
  expect(search).toHaveValue('')
  expect(search).toHaveFocus()
  await user.keyboard('{Escape}')

  expect(screen.queryByRole('region', { name: 'Plant these squares' })).not.toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(square(1, 1)).toHaveFocus()
})

test('Shift with an arrow key on a planted square, with nothing chosen, does nothing', async () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[1])
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement))

  act(() => square(1, 1).focus())
  await user.keyboard('{Shift>}{ArrowRight}{/Shift}')

  expect(square(1, 1)).toHaveFocus()
  expect(screen.queryByRole('region', { name: 'Zucchini' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Plant these squares' })).not.toBeInTheDocument()
})

test('Shift with an arrow key never cuts a block grown for a sprawling crop below the block it needs', async () => {
  planting()
  const user = await tallBed()

  await user.tab()
  await user.keyboard('{ArrowDown}{ArrowRight}{Enter}')
  await user.click(await screen.findByRole('radio', { name: /Zucchini/ }))
  expect(screen.getByText('Plant 9 squares (3 x 3 ft)')).toBeInTheDocument()
  act(() => square(2, 2).focus())
  await user.keyboard('{Shift>}{ArrowRight}{/Shift}')

  expect(screen.getByText('Plant 9 squares (3 x 3 ft)')).toBeInTheDocument()
  expect(square(2, 2)).toHaveFocus()
  await user.keyboard('{Shift>}{ArrowLeft}{/Shift}')
  expect(screen.getByText('Plant 12 squares (4 x 3 ft)')).toBeInTheDocument()
})

test('Shift with the arrow keys grows the chosen block as a drag does, and a planting made from it returns to its square', async () => {
  const sent = planting()
  const user = await tallBed()

  await user.tab()
  await user.keyboard('{ArrowRight}{Shift>}{ArrowRight}{ArrowDown}{/Shift}')
  expect(screen.getByText('Plant 4 squares (2 x 2 ft)')).toBeInTheDocument()
  expect(square(3, 2)).toHaveFocus()
  await user.keyboard('{Shift>}{ArrowLeft}{/Shift}')
  expect(screen.getByText('Plant 2 squares (1 x 2 ft)')).toBeInTheDocument()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('searchbox', { name: 'Find a vegetable' })).toHaveFocus()
  expect(screen.getByText('Plant 2 squares (1 x 2 ft)')).toBeInTheDocument()
  await screen.findByRole('radio', { name: /Lettuce/ })
  await user.tab()
  await user.keyboard('{ArrowRight}')
  await user.click(screen.getByRole('button', { name: 'Plant Lettuce' }))

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ x: 1, y: 0, w: 1, h: 2 })
  await vi.waitFor(() => expect(square(2, 2)).toHaveFocus())
})

test('Cancel lets go of the squares and gives the keyboard back to the square it came from', async () => {
  planting()
  const user = await tallBed()

  await user.tab()
  await user.keyboard('{End}{Enter}')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByRole('region', { name: 'Plant these squares' })).not.toBeInTheDocument()
  expect(square(4, 1)).toHaveFocus()
})

test('a form opened by a tap leaves the keyboard where it was when it closes', async () => {
  planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(3, 3))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByRole('region', { name: 'Plant these squares' })).not.toBeInTheDocument()
  expect(screen.getByRole('grid', { name: 'Bed squares' })).not.toContainElement(document.activeElement as HTMLElement)
})

test('the arrow keys move through the vegetables, choosing each, with one of them in the Tab order', async () => {
  planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()
  await user.click(square(1, 1))
  const crops = within(await screen.findByRole('radiogroup', { name: 'Vegetable' }))
  await crops.findByRole('radio', { name: /Lettuce/ })
  const [first, second] = crops.getAllByRole('radio')

  expect(crops.getAllByRole('radio').filter((radio) => radio.tabIndex === 0)).toEqual([first])
  first.focus()
  await user.keyboard('{ArrowRight}')

  expect(second).toHaveFocus()
  expect(second).toBeChecked()
  expect(crops.getAllByRole('radio').filter((radio) => radio.tabIndex === 0)).toEqual([second])
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(crops.getAllByRole('radio').at(-1)).toBeChecked()
})

test('a planted bed shows its one water quest for the whole bed and each planting when tapped', async () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  open(farm, bed)
  const user = userEvent.setup()

  expect(screen.getByRole('group', { name: 'Water the Vegetable bed' })).toBeInTheDocument()
  expect(screen.getByRole('group', { name: 'Look in on the Tomato' })).toBeInTheDocument()
  await user.click(square(7, 1))

  const card = screen.getByRole('region', { name: 'Radish' })
  expect(card).toHaveTextContent('32 plants over 2 squares')
  expect(card).toHaveTextContent('Sown Jan 10')
  expect(selected(7, 1)).toHaveAttribute('aria-selected', 'true')
})

test('seedlings planted out from a greenhouse tray show both their sowing and planting-out days', async () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const raised = { ...bed, plantings: bed.plantings.map((one) => ({ ...one, planted_out_on: '2026-01-14' })) }
  open(farm, raised)

  await userEvent.setup().click(square(7, 1))

  expect(screen.getByRole('region', { name: 'Radish' })).toHaveTextContent('Sown Jan 10, planted out Jan 14')
})

test('a planting shows its variety, and the bed counts its plants beside its plantings', async () => {
  const farm = plantedBeds(demoFarm)
  const [full] = farm.beds
  const bed = { ...full, plantings: [{ ...plantingOf(901, 'tomato', 0, 0, 2, 3), planted_out_on: '2026-01-14' }] }
  const pot = todayPot(farm, full)
  open(farm, bed, vi.fn(), { ...pot, plants: [{ ...pot.plants[0], variety: 'Cherry' }] })

  expect(screen.getByText('1 planting · 6 plants')).toBeInTheDocument()
  await userEvent.setup().click(square(1, 1))
  const card = screen.getByRole('region', { name: 'Tomato' })
  expect(card).toHaveTextContent('Tomato Cherry')
  expect(card).toHaveTextContent('6 plants over 6 squares')
})

function resizing() {
  const sizes: unknown[] = []
  server.use(
    http.patch('/api/areas/:id', async ({ request }) => {
      sizes.push(await request.json())
      return HttpResponse.json({})
    }),
  )
  return sizes
}

test('the bed is set to the owner’s real size, never past the size bought', async () => {
  const sizes = resizing()
  const farm = plantedBeds(demoFarm)
  const bed = { ...farm.beds[1], plantings: farm.beds[1].plantings.filter(({ y, h }) => y + h <= 3) }
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(screen.getByRole('button', { name: 'Resize' }))
  expect(screen.getByRole('button', { name: 'More width' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Less depth' }))

  await vi.waitFor(() => expect(sizes).toEqual([{ width_ft: 4, depth_ft: 3 }]))
})

test('shrinking a bed over a planting is refused, naming the crop, and nothing is sent', async () => {
  const sizes = resizing()
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[1])
  const user = userEvent.setup()

  await user.click(screen.getByRole('button', { name: 'Resize' }))
  await user.click(screen.getByRole('button', { name: 'Less depth' }))
  await user.click(screen.getByRole('button', { name: 'Less width' }))

  expect(screen.getByRole('alert')).toHaveTextContent('The Radish grows in the squares this would cut off. Clear it first.')
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(sizes).toEqual([])
})

test('while squares are being planted, the form and the squares share the sheet and the rest steps aside', async () => {
  planting()
  const farm = plantedBeds(demoFarm)
  const bed = { ...farm.beds[1], plantings: farm.beds[1].plantings.filter(({ y, h }) => y + h <= 3) }
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(1, 4))
  await user.click(await screen.findByRole('radio', { name: /Carrot/ }))
  await user.click(square(2, 4))

  expect(screen.getByRole('region', { name: 'Plant these squares' })).toHaveTextContent('Plant 1 square (1 x 1 ft)')
  expect(screen.getByRole('radio', { name: /Carrot/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.queryByRole('region', { name: 'Bed size' })).toBeNull()
  expect(screen.queryByRole('group', { name: /Water the/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Resize' })).toBeInTheDocument()
})

test('a planted bed keeps its size behind Resize, so its care and squares come first', async () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[0])
  const user = userEvent.setup()
  const resize = screen.getByRole('button', { name: 'Resize' })

  expect(screen.queryByRole('region', { name: 'Bed size' })).toBeNull()
  expect(screen.getByText('Tap a crop to see it, or drag over free squares to plant.')).toBeInTheDocument()
  await user.click(resize)
  expect(resize).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('region', { name: 'Bed size' })).toBeInTheDocument()
})

test('the search finds bed vegetables by the start of a word, best first', async () => {
  planting()
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(1, 1))
  await user.type(await screen.findByRole('searchbox', { name: 'Find a vegetable' }), 'ca')

  expect(within(screen.getByRole('radiogroup', { name: 'Vegetable' })).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Carrot'])
})

// Sunday's low of 39°F goes below the 50°F limit of tomato, basil and zucchini, as the outlook reads it.
const COLD: ColdCrop[] = ['tomato', 'basil', 'zucchini'].map((key) => ({ key, day: '2026-01-18', temp_min_f: 39 }))
const TOMATO_COLD = "Sunday may dip to about 39°F, 11°F below Tomato's 50°F limit."

// The bed sheet reads the outlook as it opens, so it has arrived by the time a square is picked.
async function plantingInTheCold({ sheltered = false, greenhouse = false } = {}) {
  const sent = planting()
  server.use(http.get('/api/outlook', () => HttpResponse.json({ ...demoOutlook, cold: COLD })))
  const { farm, bed } = emptyBed()
  const client = new QueryClient()
  open(farm, bed, vi.fn(), { ...todayPot(farm, bed), sheltered }, greenhouse, client)
  await vi.waitFor(() => expect(client.getQueryState(keys.outlook)?.status).toBe('success'))
  const user = userEvent.setup()
  await user.click(square(1, 1))
  return { sent, user }
}

const names = () => within(screen.getByRole('radiogroup', { name: 'Vegetable' })).getAllByRole('radio').map((radio) => radio.textContent)

test('a crop the coldest night ahead is too cold for gets a heads-up, and can still be planted as seeds or seedlings', async () => {
  const { sent, user } = await plantingInTheCold()

  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))
  expect(await screen.findByText(`${TOMATO_COLD} Frost cover may help.`)).toBeInTheDocument()
  expect(screen.getByText(/^1 plant\./)).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Seedlings' }))
  expect(screen.getByText(`${TOMATO_COLD} Frost cover may help.`)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Plant Tomato' }))

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ catalogue_key: 'tomato', start: 'plant_out' })
})

test('a crop whose limit the coming nights stay above shows only its spacing', async () => {
  const { user } = await plantingInTheCold()

  await user.click(await screen.findByRole('radio', { name: /^Spinach/ }))

  expect(screen.getByText('9 plants, 9 to a square.')).toBeInTheDocument()
  expect(screen.queryByText(/may dip/)).not.toBeInTheDocument()
})

test('the favourites the coming nights suit come first, and the rest carry a cold mark', async () => {
  await plantingInTheCold()

  await vi.waitFor(() => expect(names()).toHaveLength(7))
  expect(names()).toEqual(['Lettuce', 'Radish', 'Carrot', 'Spinach', 'Tomato', 'Basil', 'Zucchini'])
  expect(screen.getByRole('radio', { name: 'Tomato, 1 to a square, the coming nights may be too cold' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Lettuce, 4 to a square' })).toBeInTheDocument()
  expect(screen.getByRole('radiogroup', { name: 'Vegetable' }).querySelectorAll('[data-cold]')).toHaveLength(3)
})

test('with a greenhouse built, the heads-up offers starting the crop in a greenhouse tray', async () => {
  const { user } = await plantingInTheCold({ greenhouse: true })

  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))

  expect(await screen.findByText(`${TOMATO_COLD} Frost cover may help, or start it in a greenhouse tray.`)).toBeInTheDocument()
})

test('an outlook that lands after the tiles show marks them but never moves them under the finger', async () => {
  planting()
  let land = () => {}
  const landed = new Promise<void>((resolve) => (land = resolve))
  server.use(
    http.get('/api/outlook', async () => {
      await landed
      return HttpResponse.json({ ...demoOutlook, cold: COLD })
    }),
  )
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()
  const fixed = ['Tomato', 'Lettuce', 'Radish', 'Carrot', 'Basil', 'Spinach', 'Zucchini']

  await user.click(square(1, 1))
  await vi.waitFor(() => expect(names()).toHaveLength(7))
  expect(names()).toEqual(fixed)
  land()
  await vi.waitFor(() => expect(screen.getByRole('radiogroup', { name: 'Vegetable' }).querySelectorAll('[data-cold]')).toHaveLength(3))
  expect(names()).toEqual(fixed)
  await user.click(within(screen.getByRole('radiogroup', { name: 'Vegetable' })).getAllByRole('radio')[0])

  expect(screen.getByRole('radio', { name: /^Tomato/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText(`${TOMATO_COLD} Frost cover may help.`)).toBeInTheDocument()
})

test('a bed under its frost cover is told the cover is on', async () => {
  const { user } = await plantingInTheCold({ sheltered: true, greenhouse: true })

  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))

  expect(await screen.findByText(`${TOMATO_COLD} The bed's frost cover is on, and may help.`)).toBeInTheDocument()
})

test('with no forecast the planting form says nothing of the cold and keeps the favourites in their order', async () => {
  planting()
  server.use(http.get('/api/outlook', () => HttpResponse.json({ detail: 'down' }, { status: 503 })))
  const { farm, bed } = emptyBed()
  open(farm, bed)
  const user = userEvent.setup()

  await user.click(square(1, 1))
  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))

  expect(names()).toEqual(['Tomato', 'Lettuce', 'Radish', 'Carrot', 'Basil', 'Spinach', 'Zucchini'])
  expect(screen.getByText('1 plant, 1 to a square.')).toBeInTheDocument()
  expect(screen.queryByText(/may dip/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Plant Tomato' })).toBeEnabled()
})

// The bed as the farm and Today serve it, so a harvest that ends a planting shows in the sheet once both are read again.
function liveBed(kept = 16) {
  const farm = plantedBeds(demoFarm)
  farm.beds[0].plantings = farm.beds[0].plantings.slice(0, kept)
  const id = farm.beds[0].decoration_id
  const sent: [number, boolean][] = []
  const removed = vi.fn()
  const onToast = vi.fn()
  server.use(
    http.get('/api/farm', () => HttpResponse.json(farm)),
    http.get('/api/today', () =>
      HttpResponse.json({ ...demoToday, areas: [{ ...demoToday.areas[0], pots: [todayPot(farm, farm.beds[0])] }] }),
    ),
    http.delete('/api/plants/:id', ({ params }) => {
      removed()
      const [bed] = farm.beds
      bed.plantings = bed.plantings.filter(({ plant_id }) => plant_id !== Number(params.id))
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const answer = (out: Pick<PickedOut, 'harvests' | 'milestone' | 'message'>) =>
    server.use(
      http.post('/api/plants/:id/picked', async ({ params, request }) => {
        const plantId = Number(params.id)
        const { lot } = (await request.json()) as { lot: boolean }
        sent.push([plantId, lot])
        if (lot) {
          const [bed] = farm.beds
          bed.plantings = bed.plantings.filter(({ plant_id }) => plant_id !== plantId)
          farm.pots = farm.pots.map((pot) => ({ ...pot, plants: pot.plants.filter((plant) => plant.id !== plantId) }))
        }
        return HttpResponse.json({ log_id: 31, finished: lot, picked: null, ...out })
      }),
    )
  function Live() {
    const bed = useFarm().data?.beds.find(({ decoration_id }) => decoration_id === id)
    const pot = useToday()
      .data?.areas.flatMap(({ pots }) => pots)
      .find((one) => one.id === bed?.pot_id)
    if (!bed || !pot) return null
    return (
      <BedSheet bed={bed} pot={pot} quests={[]} day={DAY} timezone="America/Chicago" greenhouse={false} onToast={onToast} onPaid={vi.fn()} onClose={vi.fn()} onGrow={vi.fn()} />
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Live />
    </QueryClientProvider>,
  )
  const plantAt = (x: number, y: number) => farm.beds[0].plantings.find((one) => one.x === x && one.y === y)?.plant_id
  return { sent, removed, answer, onToast, plantAt }
}

test('a lettuce planting is harvested from its card, and Harvested the lot ends it and frees its squares', async () => {
  const { sent, removed, answer, onToast, plantAt } = liveBed()
  const snapped = vi.fn()
  const off = bridge.on('snap-moment', snapped)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 5, Lettuce' }))
  const lettuce = plantAt(4, 0)
  const harvest = within(within(screen.getByRole('region', { name: 'Lettuce' })).getByRole('region', { name: 'Lettuce harvest' }))

  answer({ harvests: 1, milestone: null, message: 'Lettuce: 1 harvest so far.' })
  await user.click(harvest.getByRole('button', { name: 'Harvested' }))

  await waitFor(() => expect(onToast).toHaveBeenCalledWith('Lettuce: 1 harvest so far. Added to the larder.'))
  expect(screen.getByRole('button', { name: 'Row 1, column 5, Lettuce' })).toBeInTheDocument()

  answer({ harvests: 2, milestone: null, message: 'Lettuce: the whole crop harvested.' })
  await user.click(harvest.getByRole('button', { name: 'Harvested the lot' }))
  const asked = harvest.getByRole('group', { name: 'Harvested the lot' })
  expect(asked).toHaveTextContent('Harvested all the Lettuce? That ends the planting and frees its squares.')
  expect(sent).toEqual([[lettuce, false]])
  await user.click(within(asked).getByRole('button', { name: 'Harvested the lot' }))

  expect(await screen.findByRole('button', { name: 'Row 1, column 5, free' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Row 2, column 5, free' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Lettuce' })).toBeNull()
  expect(sent).toEqual([[lettuce, false], [lettuce, true]])
  expect(removed).not.toHaveBeenCalled()
  expect(snapped).not.toHaveBeenCalled()
  expect(onToast).toHaveBeenLastCalledWith('Lettuce: the whole crop harvested. Added to the larder.')
  off()
})

// The journal of a plant never harvested before, counting what the test says has been harvested since.
function neverHarvested() {
  const totals = { ...demoJournal.totals, harvests: 0 }
  server.use(http.get('/api/plants/:id/journal', () => HttpResponse.json({ ...demoJournal, totals })))
  return totals
}

function album() {
  const cards: (FormDataEntryValue | null)[][] = []
  server.use(
    http.post('/api/postcards', async ({ request }) => {
      const card = await request.formData()
      cards.push([card.get('kind'), card.get('caption')])
      return HttpResponse.json(demoPostcards[0], { status: 201 })
    }),
  )
  return cards
}

const theLot = async (user: ReturnType<typeof userEvent.setup>, harvest: ReturnType<typeof within>) => {
  await user.click(harvest.getByRole('button', { name: 'Harvested the lot' }))
  await user.click(within(harvest.getByRole('group', { name: 'Harvested the lot' })).getByRole('button', { name: 'Harvested the lot' }))
}

test('a bed of radishes is pulled a few at a time or all at once, and a first harvest that ends it sends a postcard of the bed as it stood', async () => {
  const { sent, answer, onToast, plantAt } = liveBed()
  neverHarvested()
  const cards = album()
  const snappedAfter: number[] = []
  const off = bridge.on('snap-moment', ({ take }) => {
    snappedAfter.push(sent.length)
    take(document.createElement('canvas'))
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 7, Radish' }))
  const radish = plantAt(6, 0)
  const harvest = within(screen.getByRole('region', { name: 'Radish harvest' }))

  expect(await harvest.findByText('Nothing harvested yet')).toBeInTheDocument()
  expect(harvest.getByRole('button', { name: 'Harvested' })).toBeInTheDocument()
  answer({ harvests: 1, milestone: 'first_harvest', message: 'Radish: the whole crop harvested.' })
  await theLot(user, harvest)

  expect(await screen.findByRole('button', { name: 'Row 1, column 7, free' })).toBeInTheDocument()
  expect(sent).toEqual([[radish, true]])
  expect(snappedAfter).toEqual([0])
  expect(onToast).toHaveBeenLastCalledWith("Radish's first harvest. A postcard for your Album.")
  await waitFor(() => expect(cards).toEqual([['moment', "Radish's first harvest"]]))
  off()
})

test('a first cut still waiting for its moment gets its postcard when the lot ends the planting first', async () => {
  const { answer, onToast } = liveBed()
  const totals = neverHarvested()
  const cards = album()
  const off = bridge.on('snap-moment', ({ take }) => take(document.createElement('canvas')))
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 5, Lettuce' }))
  const harvest = within(screen.getByRole('region', { name: 'Lettuce harvest' }))

  answer({ harvests: 1, milestone: 'first_harvest', message: 'Lettuce: 1 harvest so far.' })
  totals.harvests = 1
  await user.click(harvest.getByRole('button', { name: 'Harvested' }))
  expect(await harvest.findByText('1 harvest')).toBeInTheDocument()
  answer({ harvests: 2, milestone: null, message: 'Lettuce: the whole crop harvested.' })
  await theLot(user, harvest)

  await waitFor(() => expect(cards).toEqual([['moment', "Lettuce's first harvest"]]))
  expect(onToast).toHaveBeenLastCalledWith("Lettuce's first harvest. A postcard for your Album.")
  off()
})

test('with no farm to picture it, a first harvest that ends the planting is a plain toast and no postcard', async () => {
  const { answer, onToast } = liveBed()
  neverHarvested()
  const cards = album()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 7, Radish' }))
  const harvest = within(screen.getByRole('region', { name: 'Radish harvest' }))
  await harvest.findByText('Nothing harvested yet')

  answer({ harvests: 1, milestone: 'first_harvest', message: 'Radish: the whole crop harvested.' })
  await theLot(user, harvest)

  expect(await screen.findByRole('button', { name: 'Row 1, column 7, free' })).toBeInTheDocument()
  expect(onToast).toHaveBeenLastCalledWith('Radish: the whole crop harvested. Added to the larder.')
  expect(cards).toEqual([])
})

test('a first harvest the farm cannot picture, its context lost, is a plain toast and no postcard', async () => {
  const { answer, onToast } = liveBed()
  neverHarvested()
  const cards = album()
  const snapped = vi.fn()
  const off = bridge.on('snap-moment', ({ take }) => {
    snapped()
    take(null)
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 7, Radish' }))
  const harvest = within(screen.getByRole('region', { name: 'Radish harvest' }))
  await harvest.findByText('Nothing harvested yet')

  answer({ harvests: 1, milestone: 'first_harvest', message: 'Radish: the whole crop harvested.' })
  await theLot(user, harvest)

  expect(await screen.findByRole('button', { name: 'Row 1, column 7, free' })).toBeInTheDocument()
  expect(snapped).toHaveBeenCalledOnce()
  expect(onToast).toHaveBeenLastCalledWith('Radish: the whole crop harvested. Added to the larder.')
  expect(cards).toEqual([])
  off()
})

test('a refused harvest of the lot shows its message once, in the confirm', async () => {
  liveBed()
  server.use(http.post('/api/plants/:id/picked', () => HttpResponse.json({ detail: 'Plant not found.' }, { status: 404 })))
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Row 1, column 5, Lettuce' }))
  const harvest = within(screen.getByRole('region', { name: 'Lettuce harvest' }))

  await theLot(user, harvest)

  expect(await harvest.findAllByText('Plant not found.')).toHaveLength(1)
})

test('a crop with nothing to harvest keeps a plain card', async () => {
  const farm = plantedBeds(demoFarm)
  const pot = todayPot(farm, farm.beds[0])
  open(farm, farm.beds[0], vi.fn(), { ...pot, plants: pot.plants.map((plant) => ({ ...plant, harvest: null, harvest_now: null })) })

  await userEvent.setup().click(square(5, 1))

  const card = within(screen.getByRole('region', { name: 'Lettuce' }))
  expect(card.queryByRole('region', { name: 'Lettuce harvest' })).toBeNull()
  expect(card.getByRole('button', { name: 'Clear these squares' })).toBeInTheDocument()
})

async function journals(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Journals, stages and history' }))
  return within(await screen.findByRole('dialog', { name: 'Vegetable bed, 4 x 8 ft' }))
}

const stagePickers = () => screen.queryAllByRole('radiogroup', { name: / stage$/ })

test('a bed of sixteen plantings opens its journals under the bed’s name and size, as a list with one plant open at a time', async () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[0])
  const user = userEvent.setup()
  const panel = await journals(user)

  expect(panel.getByRole('heading', { name: 'Vegetable bed, 4 x 8 ft' })).not.toHaveTextContent(/Tomato|Radish/)
  expect(panel.getByText('16 plantings · 200 plants')).toBeInTheDocument()
  const rows = within(panel.getByRole('region', { name: 'Plants' })).getAllByRole('button')
  expect(rows).toHaveLength(16)
  expect(rows[0]).toHaveAccessibleName('Tomato Growing · 2 plants · Jan 10, Rows 1 to 2, column 1')
  expect(rows[0]).toHaveAttribute('aria-expanded', 'false')
  expect(stagePickers()).toHaveLength(0)
  expect(panel.queryByRole('region', { name: /harvest$/ })).toBeNull()

  await user.click(rows[0])
  expect(rows[0]).toHaveAttribute('aria-expanded', 'true')
  expect(stagePickers()).toHaveLength(1)
  expect(panel.getByRole('radiogroup', { name: 'Tomato stage' })).toBeInTheDocument()
  expect(panel.queryByRole('region', { name: 'Tomato harvest' })).toBeNull()

  await user.click(rows[6])
  expect(rows[0]).toHaveAttribute('aria-expanded', 'false')
  expect(rows[6]).toHaveAccessibleName('Radish 32 plants over 2 squares · Sown Jan 10, Rows 1 to 2, column 7')
  expect(stagePickers()).toHaveLength(1)
  expect(panel.getByRole('radiogroup', { name: 'Radish stage' })).toBeInTheDocument()
  expect(panel.getByRole('region', { name: 'Radish harvest' })).toBeInTheDocument()

  await user.click(rows[6])
  expect(stagePickers()).toHaveLength(0)
})

test('plantings of one crop alike in all else are told apart by the squares each covers', async () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[0])
  const panel = await journals(userEvent.setup())
  const tomatoes = within(panel.getByRole('region', { name: 'Plants' }))
    .getAllByRole('button')
    .filter((row) => row.textContent?.startsWith('Tomato'))

  expect(tomatoes.map((row) => row.textContent)).toEqual(
    ['Rows 1 to 2, column 1', 'Rows 1 to 2, column 2', 'Rows 3 to 4, column 1', 'Rows 3 to 4, column 2'].map(
      (squares) => `Tomato Growing · 2 plants · Jan 10, ${squares}`,
    ),
  )
})

test('the bed’s watering and its shelter switch sit above the plants, and the switch shelters the bed’s pot', async () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const sent: unknown[] = []
  server.use(
    http.patch('/api/pots/:id', async ({ params, request }) => {
      sent.push([params.id, await request.json()])
      return HttpResponse.json({})
    }),
  )
  open(farm, bed)
  const user = userEvent.setup()
  const panel = await journals(user)
  const shelter = panel.getByRole('switch', { name: 'Frost cover' })
  expect(shelter).toHaveAccessibleDescription('Laid over the whole bed.')
  const plants = panel.getByRole('region', { name: 'Plants' })

  for (const above of [panel.getByRole('group', { name: 'Water the Vegetable bed' }), shelter])
    expect(above.compareDocumentPosition(plants) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  await user.click(shelter)

  await vi.waitFor(() => expect(sent).toEqual([[String(bed.pot_id), { sheltered: true }]]))
})

test('a row opens from the keyboard, sets its plant’s stage and opens its journal', async () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const staged: unknown[] = []
  server.use(
    http.patch('/api/plants/:id', async ({ params, request }) => {
      staged.push([Number(params.id), await request.json()])
      return HttpResponse.json({ milestone: null })
    }),
  )
  open(farm, bed)
  const user = userEvent.setup()
  const panel = await journals(user)

  act(() => within(panel.getByRole('region', { name: 'Plants' })).getAllByRole('button')[2].focus())
  await user.keyboard('{Enter}')
  await user.click(panel.getByRole('radio', { name: 'Flowering or fruiting' }))
  await vi.waitFor(() => expect(staged).toEqual([[bed.plantings[2].plant_id, { stage: 'blooming' }]]))

  await user.click(panel.getByRole('button', { name: /^Journal/ }))
  expect(await screen.findByRole('dialog', { name: "Basil's journal" })).toBeInTheDocument()
})

test('tapping a crop’s square shows the same stage picker and journal as its row', async () => {
  const farm = plantedBeds(demoFarm)
  open(farm, farm.beds[0])
  const user = userEvent.setup()

  await user.click(square(7, 1))
  const card = within(screen.getByRole('region', { name: 'Radish' }))

  expect(card.getByRole('radiogroup', { name: 'Radish stage' })).toBeInTheDocument()
  expect(card.getByRole('region', { name: 'Radish harvest' })).toBeInTheDocument()
  await user.click(card.getByRole('button', { name: /^Journal/ }))
  expect(await screen.findByRole('dialog', { name: "Radish's journal" })).toBeInTheDocument()
})

test('a planting cleared from its row leaves the list, and a bed cleared of its last one says it is empty', async () => {
  const { removed } = liveBed(2)
  const user = userEvent.setup()
  await screen.findByRole('button', { name: 'Row 1, column 1, Tomato' })
  const panel = await journals(user)
  const rows = () => within(panel.getByRole('region', { name: 'Plants' })).queryAllByRole('button', { expanded: false })
  const clear = async () => {
    await user.click(rows()[0])
    await user.click(panel.getByRole('button', { name: 'Clear these squares' }))
    await user.click(within(panel.getByRole('group', { name: 'Clear these squares' })).getByRole('button', { name: 'Clear' }))
  }

  await clear()
  await waitFor(() => expect(rows()).toHaveLength(1))
  expect(rows()[0]).toHaveAccessibleName('Tomato Growing · 2 plants · Jan 10, Rows 1 to 2, column 2')
  expect(rows()[0]).toHaveFocus()
  await clear()

  expect(await panel.findByText('Nothing grows in this bed. Tap its squares to plant.')).toBeInTheDocument()
  expect(panel.getByRole('heading', { name: 'Plants' })).toHaveFocus()
  expect(removed).toHaveBeenCalledTimes(2)
})

test('a note written in the bed’s panel goes with its next answer, and a photo of the whole bed goes to its history', async () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const answered: unknown[] = []
  const photos = vi.fn()
  server.use(
    http.post('/api/quests/:id/complete', async ({ request }) => {
      answered.push(await request.json())
      return HttpResponse.json(demoAction)
    }),
    http.post('/api/pots/:id/photo', ({ params }) => {
      photos(Number(params.id))
      return HttpResponse.json(demoPhoto)
    }),
  )
  open(farm, bed)
  const user = userEvent.setup()
  const panel = await journals(user)

  await user.click(panel.getByRole('button', { name: 'Add a note' }))
  await user.type(panel.getByRole('textbox', { name: 'Note (optional)' }), 'Holes in the lower leaves')
  await user.click(within(panel.getByRole('group', { name: 'Look in on the Tomato' })).getByRole('button', { name: "Something's off" }))
  await vi.waitFor(() => expect(answered).toEqual([{ answer: 'something_off', note: 'Holes in the lower leaves' }]))
  await waitFor(() => expect(panel.getByRole('textbox', { name: 'Note (optional)' })).toHaveValue(''))

  expect(await within(panel.getByRole('group', { name: 'Look in on the Tomato' })).findByLabelText('Add a photo of the Tomato')).toBeInTheDocument()
  await user.upload(panel.getByLabelText('Add photo', { selector: '[aria-label="Add photo"]' }), new File(['x'], 'bed.png', { type: 'image/png' }))
  await vi.waitFor(() => expect(photos).toHaveBeenCalledWith(bed.pot_id))
})

test('the bed’s watering says when it was watered today', async () => {
  const farm = plantedBeds(demoFarm)
  server.use(
    http.get('/api/pots/:id/history', () =>
      HttpResponse.json([{ id: 1, action: 'watered', note: null, photo_url: null, plant_name: null, created_at: `${DAY}T15:00:00Z` }]),
    ),
  )
  open(farm, farm.beds[0])
  const panel = await journals(userEvent.setup())

  expect(await within(panel.getByRole('group', { name: 'Water the Vegetable bed' })).findByText('Watered today.')).toBeInTheDocument()
})

const tenEntries = Array.from({ length: 10 }, (_, i) => ({
  id: 10 - i,
  action: 'watered',
  note: `Entry ${10 - i}`,
  photo_url: null,
  plant_name: null,
  created_at: `2026-01-${String(15 - i).padStart(2, '0')}T15:00:00Z`,
}))

test('the bed’s history shows its latest two entries, and a key press shows all of them without moving focus', async () => {
  const farm = plantedBeds(demoFarm)
  server.use(http.get('/api/pots/:id/history', () => HttpResponse.json(tenEntries)))
  open(farm, farm.beds[0])
  const user = userEvent.setup()
  const panel = await journals(user)
  const list = await panel.findByRole('list', { name: 'History' })
  const entries = () => within(list).queryAllByRole('listitem').map((item) => within(item).getByText(/^Entry/).textContent)

  await waitFor(() => expect(entries()).toEqual(['Entry 10', 'Entry 9']))
  const more = panel.getByRole('button', { name: 'Show 8 more' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  expect(more).toHaveAttribute('aria-controls', list.id)

  more.focus()
  await user.keyboard('{Enter}')
  expect(entries()).toHaveLength(10)
  expect(more).toHaveAttribute('aria-expanded', 'true')
  expect(more).toHaveAccessibleName('Show fewer')
  expect(more).toHaveFocus()

  await user.keyboard(' ')
  expect(entries()).toEqual(['Entry 10', 'Entry 9'])
  expect(more).toHaveFocus()
})

test('a bed with two entries or fewer shows its whole history and no disclosure', async () => {
  const farm = plantedBeds(demoFarm)
  server.use(http.get('/api/pots/:id/history', () => HttpResponse.json(tenEntries.slice(0, 2))))
  open(farm, farm.beds[0])
  const panel = await journals(userEvent.setup())

  await waitFor(() => expect(within(panel.getByRole('list', { name: 'History' })).getAllByRole('listitem')).toHaveLength(2))
  expect(panel.queryByRole('button', { name: /^Show / })).toBeNull()
})
