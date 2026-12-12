import type * as THREE from 'three'

// How many vectors, colours, quaternions, matrices and boxes have been made since the count was last reset.
export const made = { count: 0 }

// three with its small maths types counted as they are made, clones included, to hold code that runs every frame to
// making none. Use it as the module itself: `vi.mock('three', async (actual) => counting(await actual()))`.
export function counting(three: typeof THREE): typeof THREE {
  return {
    ...three,
    Vector2: class extends three.Vector2 {
      constructor(...args: ConstructorParameters<typeof THREE.Vector2>) {
        super(...args)
        made.count++
      }
    },
    Vector3: class extends three.Vector3 {
      constructor(...args: ConstructorParameters<typeof THREE.Vector3>) {
        super(...args)
        made.count++
      }
    },
    Color: class extends three.Color {
      constructor(r?: THREE.ColorRepresentation, g?: number, b?: number) {
        super()
        if (typeof r === 'number' && g !== undefined && b !== undefined) this.setRGB(r, g, b)
        else if (r !== undefined) this.set(r)
        made.count++
      }
    },
    Quaternion: class extends three.Quaternion {
      constructor(...args: ConstructorParameters<typeof THREE.Quaternion>) {
        super(...args)
        made.count++
      }
    },
    Matrix4: class extends three.Matrix4 {
      constructor(...rows: number[]) {
        super()
        if (rows.length) this.fromArray(rows).transpose()
        made.count++
      }
    },
    Box3: class extends three.Box3 {
      constructor(...args: ConstructorParameters<typeof THREE.Box3>) {
        super(...args)
        made.count++
      }
    },
  }
}
