// The most a building's inside may draw in one frame, shadow pass included, as `budget.test.ts` measures it: the
// cottage fully upgraded, its lamps and fire lit, on a laptop and a phone. Raise it on purpose, in the PR that needs it.
export const INTERIOR_BUDGET = { calls: 110, triangles: 660_000 }
