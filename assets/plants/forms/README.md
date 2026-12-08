# Form models

Authored models for the 16 procedural forms in `frontend/src/world/plants/forms.ts`. Each form is one source file here, built with the shared pipeline:

    sh assets/plants/rebuild.sh assets/plants/forms/<form>.py

The output goes to `frontend/public/models/plants/forms/<form>/<stage>.glb`. Shared helpers and the export loop live in `_sculpt/geometry.py`.

## Files

Stage names follow `stage.ts`: `seedling`, `growing`, `blooming` and `dormant`. Two optional suffixes are added:

- `-fruit` on `blooming` (for example `blooming-fruit.glb`) for forms that carry fruit in the procedural recipe.
- `-bare`, `-autumn` or `-blossom` after any stage for the deciduous-capable forms (`upright_shrub`, `low_fruiting_bush`, `climber`, `small_tree`), for example `growing-autumn.glb`. Bare is the winter look of a deciduous plant, autumn is its colouring and thinner leaves, and blossom is the spring look. Winter on evergreens keeps the base model; the chilled look is a tint only.

Pick the variant from `foliageFor` in `seasonal.ts` and the stage from the plant's stage; a missing variant should fall back to the procedural plant.

## Scale

Each model is authored at unit scale: the ground is at y = 0, the top of the full-grown shape is at y = 1, and the canopy is about 1 across. The models do not bake in the stage scale. The loader should scale x and z by the spread and y by the height from `plantSize(look, stage)`, the same way the procedural recipe sizes itself. Seedlings use the same unit scale.

## Tint contract

Each model is split into named materials. Every vertex carries a `Pigment` colour.

- `leaf`: the Pigment is a grey multiplier. Multiply it by the species leaf colour (for the blossom and chilled looks, the leaf colour already blended by `seasonal.ts`).
- `flower`: the Pigment is a grey multiplier. Multiply it by the species flower colour.
- `fruit`: the Pigment is a grey multiplier. Multiply it by the ripeness colour from `fruitColor`.
- `stem`: the Pigment is a grey multiplier. Multiply it by the species stem colour, or by a bark tone for woody plants.
- `detail`: not tinted. The Pigment is the final colour, used for flower centres, cactus spines and the staked cane.

Keep the material names exact, because the loader selects the tint by name. Any part that is not one of these five is untinted.

## Budget

Each model stays under 2,500 triangles. Seedlings are 56 triangles and the largest model is 2,222 (`small_tree-blooming-fruit`).
