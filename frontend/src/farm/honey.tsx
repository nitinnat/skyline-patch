import type { Hive, HoneyVariety, HoneyVarietyKey } from '../api/types'
import { sourceNames } from '../garden/CareFacts'

// Each variety's colour in the jar, after its source's own: citrus pale, wildflower amber to dark amber.
export const HONEY_COLORS: Record<HoneyVarietyKey, string> = {
  citrus_blossom: '#f4d66a',
  herb: '#dfa83c',
  wildflower: '#b96f1e',
}

const ORDER: HoneyVarietyKey[] = ['citrus_blossom', 'herb', 'wildflower']

// The hive's honey in its varieties' shares of the jar count, honey from before it kept a blend counted as wildflower.
export function blendBands({ honey, blend }: Pick<Hive, 'honey' | 'blend'>) {
  const known = ORDER.reduce((sum, key) => sum + (blend[key] ?? 0), 0)
  const amounts = { ...blend, wildflower: (blend.wildflower ?? 0) + Math.max(0, honey - known) }
  return ORDER.map((key) => ({ key, amount: amounts[key] ?? 0 })).filter(({ amount }) => amount > 0.001)
}

export function VarietyNote({ variety }: { variety: HoneyVariety }) {
  return (
    <>
      {variety.note} Source:{' '}
      <a className="underline" href={variety.source} target="_blank" rel="noreferrer">
        {sourceNames([variety.source])[0]}
      </a>
      .
    </>
  )
}

export function HoneySwatch({ variety, size = 'size-3' }: { variety: HoneyVarietyKey; size?: string }) {
  return (
    <span
      aria-hidden
      className={`${size} shrink-0 rounded-full ring-1 ring-ink/15`}
      style={{ background: HONEY_COLORS[variety] }}
    />
  )
}
