# Form models

Authored models for the 16 procedural forms in `frontend/src/world/plants/forms.ts`. Each form is one source file here, built with the shared pipeline:

    sh assets/plants/rebuild.sh assets/plants/forms/<form>.py

The output goes to `frontend/public/models/plants/forms/<form>/<stage>.glb`. Shared code lives in `_sculpt/`: `geometry.py` holds the sculpting helpers (bent leaf cards, tubes, lathes, fleshy leaves, flowers, fruit) and the export loop, and `atlas.py` paints the shared leaf texture.

## Files

Stage names follow `stage.ts`: `seedling`, `growing`, `blooming` and `dormant`. Two optional suffixes are added:

- `-fruit` on `blooming` (for example `blooming-fruit.glb`) for forms that carry fruit in the procedural recipe.
- `-bare`, `-autumn` or `-blossom` after any grown stage for the deciduous-capable forms (`upright_shrub`, `low_fruiting_bush`, `climber`, `small_tree`), for example `growing-autumn.glb`. Bare is the winter look of a deciduous plant (wood and buds only), autumn is its turned and thinning leaves with a few fallen on the soil, and blossom is the spring look with fresh leaves. Winter on evergreens keeps the base model; the chilled look is a tint only.

Pick the variant from `foliageFor` in `seasonal.ts` and the stage from the plant's stage; a missing variant should fall back to the procedural plant.

## Scale

Each model is authored at unit scale: the ground (or the soil in a pot) is at y = 0, the top of the full-grown shape is at about y = 1, and the canopy is about 1 across. `trailing_vine` hangs over the pot rim down to about y = -1, as the procedural vine does. The models do not bake in the stage scale. The loader should scale x and z by the spread and y by the height from `plantSize(look, stage)`, the same way the procedural recipe sizes itself. Seedlings use the same unit scale.

## Tint contract

Each model is split into named materials. Every vertex carries a `COLOR_0` grey, and every material samples one shared, painted, alpha-tested atlas (embedded in each file). Both are value only, so the loader tints by setting the material colour, which three.js multiplies with the vertex colour and the texture. Shading, veins, canopy depth and per-leaf variation are already painted in, so the colour is used as is.

- `leaf`: multiply by the species leaf colour (for the blossom and chilled looks, the leaf colour already blended by `seasonal.ts`). Green stems, petioles and cactus bodies are part of `leaf`.
- `flower`: multiply by the species flower colour.
- `fruit`: multiply by the ripeness colour from `fruitColor`.
- `stem`: woody parts (bark, canes, bare twigs and buds, dried seed stalks). Multiply by a bark tone, `#74584a` (`BARK` in `forms.ts`) by default.
- `detail`: not tinted. The vertex colour is the final colour: flower centres, cactus spines and wool, calyces, the staked cane and the climber's trellis.
- `autumn`: only in `-autumn` variants, which carry their leaves here instead of in `leaf`. Not tinted: the vertex colours are the game's autumn palette (`FOLIAGE.autumn`).

Keep the material names exact, because the loader selects the tint by name. A species whose look has no flowers (`flower_shape: 'none'`) or no fruit should hide the `flower` or `fruit` meshes, since the form models carry them for every species of the form.

## Budget

Every model is between about 1,000 and 4,000 triangles, apart from the seedlings (60 to 700) and a few sparse dormant and bare looks. The largest is `climber/blooming-fruit` at 3,966. Each file is about 100 KB, most of it the 512 px atlas.
