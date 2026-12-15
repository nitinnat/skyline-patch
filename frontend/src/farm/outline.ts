import * as THREE from 'three'
import type { ScreenBox } from './bridge'
import type { Box } from './farmCamera'
import type { Point } from './grid'

export const clientOf = ({ x, y }: THREE.Vector3, { left, top, width, height }: DOMRect) => ({
  x: left + ((x + 1) / 2) * width,
  y: top + ((1 - y) / 2) * height,
})

const corners = Array.from({ length: 8 }, () => new THREE.Vector3())
const cut = new THREE.Vector3()

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

function chain(points: Point[]) {
  const out: Point[] = []
  for (const point of points) {
    while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], point) <= 0) out.pop()
    out.push(point)
  }
  return out.slice(0, -1)
}

function hull(points: Point[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  return [...chain(sorted), ...chain(sorted.reverse())]
}

// The screen outline round a stretch of ground and everything on it up to `top`: the hull of its corners. Corners behind
// the camera, which projecting would mirror across the screen, are left out, and the edges reaching them are cut where
// they cross the near plane instead.
export function screenOutline({ x, y, w, h }: Box, top: number, camera: THREE.PerspectiveCamera, view: DOMRect) {
  corners.forEach((corner, i) =>
    corner.set(i & 1 ? x + w : x, i & 2 ? top : 0, i & 4 ? y + h : y).applyMatrix4(camera.matrixWorldInverse),
  )
  const near = -camera.near
  const ahead = ({ z }: THREE.Vector3) => z < near
  const onScreen = (point: THREE.Vector3) => clientOf(point.applyMatrix4(camera.projectionMatrix), view)
  const cuts = corners.flatMap((corner, i) =>
    ahead(corner)
      ? []
      : [1, 2, 4].flatMap((bit) => {
          const other = corners[i ^ bit]
          return ahead(other) ? [onScreen(cut.lerpVectors(corner, other, (near - corner.z) / (other.z - corner.z)))] : []
        }),
  )
  return hull([...cuts, ...corners.filter(ahead).map(onScreen)])
}

// Whether a box and a convex outline share any area: neither the box's sides nor any of the outline's edges part them.
// The edge test needs the outline wound as `hull` winds it, clockwise on screen, so that the box lies on an edge's outer
// side when every corner's cross product is at most zero.
export function overlapsOutline(box: ScreenBox, outline: Point[]) {
  const corners = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ]
  return (
    outline.length > 2 &&
    outline.some(({ x }) => x > box.left) &&
    outline.some(({ x }) => x < box.right) &&
    outline.some(({ y }) => y > box.top) &&
    outline.some(({ y }) => y < box.bottom) &&
    outline.every((a, i) => corners.some((corner) => cross(a, outline[(i + 1) % outline.length], corner) > 0))
  )
}
