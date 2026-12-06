import type { Interaction } from '../farm/grid'
import type { InteriorKey } from './plan'

// Where the game is: on the farm, inside a building, or fading between them. One scene runs at a time; the fade hides
// the swap.
export type SceneState =
  | { kind: 'farm' }
  | { kind: 'entering'; to: InteriorKey }
  | { kind: 'inside'; at: InteriorKey }
  | { kind: 'leaving'; from: InteriorKey }

// Where the page hears the gardener is, once the fade has swapped the scene.
export type Place = { kind: 'farm' } | { kind: 'inside'; key: InteriorKey; name: string }

export type SceneEvent = { type: 'enter'; to: InteriorKey } | { type: 'leave' } | { type: 'faded' }

export function sceneStep(state: SceneState, event: SceneEvent): SceneState {
  switch (event.type) {
    case 'enter':
      return state.kind === 'farm' ? { kind: 'entering', to: event.to } : state
    case 'leave':
      return state.kind === 'inside' ? { kind: 'leaving', from: state.at } : state
    case 'faded':
      if (state.kind === 'entering') return { kind: 'inside', at: state.to }
      if (state.kind === 'leaving') return { kind: 'farm' }
      return state
  }
}

// The farm doors that lead inside. The shed's and the shop's still open their panels until they have insides of their own.
const INSIDE: Partial<Record<Interaction['kind'], InteriorKey>> = { home: 'cottage' }

export const interiorFor = (interaction: Interaction | null) => (interaction && INSIDE[interaction.kind]) ?? null
