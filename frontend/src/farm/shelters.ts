// Sheltered pots whose bells would cut into one another share one glass cold frame instead. Each pot keeps its own
// section of it, so the pot still carries and lifts its cover alone, and sections meet on the line between their pots.

export type Range = [number, number]
// An area on the ground: its x range, then its z range.
export type Span = [Range, Range]

export interface Shelter {
  tile: Span
  bell: Span
  reach: Span
  top: number
}

export interface Section {
  span: Span
  top: number
  // Which of the span's sides stand as a wall, as [low, high] for x then z: a side another section meets is left open.
  walled: boolean[][]
}

const EPSILON = 1e-6
const meets = (a: Range, b: Range) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > EPSILON
const overlap = (a: Span, b: Span) => meets(a[0], b[0]) && meets(a[1], b[1])
const gap = (a: Range, b: Range) => Math.max(b[0] - a[1], a[0] - b[1])

// Where the sections of pots `i` and `j` meet: halfway across the gap between their tiles, on the axis they stand
// further apart along. `low` is the pot on the near side of it.
function seam(tiles: Span[], i: number, j: number) {
  const axis = gap(tiles[i][0], tiles[j][0]) >= gap(tiles[i][1], tiles[j][1]) ? 0 : 1
  const [low, high] = tiles[i][axis][1] <= tiles[j][axis][0] ? [i, j] : [j, i]
  return { axis, low, high, at: (tiles[low][axis][1] + tiles[high][axis][0]) / 2 }
}

// The frame section each pot stands under, or null where its own bell touches no other.
export function frames(pots: Shelter[]): (Section | null)[] {
  const tiles = pots.map(({ tile }) => tile)
  const pairs = pots.flatMap((a, i) => pots.flatMap((b, j) => (i < j && overlap(a.bell, b.bell) ? [[i, j]] : [])))
  const frame = pots.map((_, i) => i)
  const root = (i: number): number => (frame[i] === i ? i : root(frame[i]))
  for (const [i, j] of pairs) frame[root(j)] = root(i)
  const spans = pots.map(({ reach }): Span => [[...reach[0]], [...reach[1]]])
  const seams = pairs.map(([i, j]) => seam(tiles, i, j))
  // Sections joined across a seam run as deep as each other through it, so the frame's long walls run straight.
  for (let widened = true; widened; ) {
    widened = false
    for (const { axis, low, high } of seams) {
      const [a, b] = [spans[low][1 - axis], spans[high][1 - axis]]
      const both: Range = [Math.min(a[0], b[0]), Math.max(a[1], b[1])]
      for (const k of [low, high]) {
        const [from, to] = spans[k][1 - axis]
        if (from === both[0] && to === both[1]) continue
        spans[k][1 - axis] = [...both]
        widened = true
      }
    }
  }
  for (const { axis, low, high, at } of seams) {
    spans[low][axis][1] = at
    spans[high][axis][0] = at
  }
  for (let i = 0; i < pots.length; i++)
    for (let j = i + 1; j < pots.length; j++) {
      if (root(i) !== root(j) || !overlap(spans[i], spans[j])) continue
      const { axis, low, high, at } = seam(tiles, i, j)
      spans[low][axis][1] = Math.min(spans[low][axis][1], at)
      spans[high][axis][0] = Math.max(spans[high][axis][0], at)
    }
  const top = new Map<number, number>()
  pots.forEach((pot, i) => top.set(root(i), Math.max(top.get(root(i)) ?? 0, pot.top)))
  const open = (i: number, axis: number, side: number) =>
    spans.some((other, j) => j !== i && root(j) === root(i) && Math.abs(other[axis][1 - side] - spans[i][axis][side]) < EPSILON && meets(other[1 - axis], spans[i][1 - axis]))
  return pots.map((_, i) => {
    if (!pairs.some((pair) => pair.includes(i))) return null
    return { span: spans[i], top: top.get(root(i)) ?? 0, walled: [0, 1].map((axis) => [!open(i, axis, 0), !open(i, axis, 1)]) }
  })
}
