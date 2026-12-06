// The most a building's inside may draw in one frame, shadow pass included, as `budget.test.ts` measures it: the
// cottage fully upgraded, its lamps and fire lit and the demo's three houseplants in, on a laptop and a phone. Each
// indoor pot draws about six. Raise it on purpose, in the PR that needs it.
export const INTERIOR_BUDGET = { calls: 125, triangles: 660_000 }
