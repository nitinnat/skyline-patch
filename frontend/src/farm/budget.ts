// The most the farm may draw in one frame, shadow pass included, as `budget.test.ts` measures it on a full fixture
// (the demo garden, every decoration placed, night and heavy rain). Raise it on purpose, in the PR that needs it.
export const FARM_BUDGET = { calls: 450, triangles: 2_400_000 }
