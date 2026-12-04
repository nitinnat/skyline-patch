import { ApiError } from '../api/client'
import type { Pot } from '../api/types'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const footprint = ({ x, y, w, h }: Pick<Pot, 'x' | 'y' | 'w' | 'h'>): Rect => ({ x, y, w: w ?? 1, h: h ?? 1 })

export const cellsOf = ({ x, y, w, h }: Rect) =>
  Array.from({ length: w * h }, (_, k) => ({ x: x + (k % w), y: y + Math.floor(k / w) }))

export const unless409 = (error: Error | null, message: string) =>
  error instanceof ApiError && error.status === 409 ? new Error(message) : error
