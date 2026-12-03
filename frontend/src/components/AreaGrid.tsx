import { type ReactNode, useCallback, useState } from 'react'
import { Sprite } from '../sprites/Sprite'

export const spriteScale = (cellSize: number) => Math.floor(cellSize / 16)

const stacked = 'col-start-1 row-start-1'

export function AreaGrid({
  width_ft,
  depth_ft,
  renderCell,
}: {
  width_ft: number
  depth_ft: number
  renderCell: (x: number, y: number, cellSize: number) => ReactNode
}) {
  const [containerWidth, setContainerWidth] = useState(0)
  const measure = useCallback((container: HTMLDivElement) => {
    setContainerWidth(container.clientWidth)
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])
  const scale = Math.min(Math.max(Math.floor(containerWidth / width_ft / 16), 3), 4)
  const cellSize = 16 * scale
  const cell = { width: cellSize, height: cellSize }
  const columns = Array.from({ length: width_ft }, (_, x) => x)
  return (
    <div className="grid gap-1">
      <div ref={measure} className="overflow-x-auto">
        <div
          className="mx-auto grid w-max bg-floor"
          style={{ gridTemplateColumns: `repeat(${width_ft}, ${cellSize}px)` }}
        >
          {columns.map((x) => (
            <div key={x} className="grid place-items-center" style={cell}>
              <Sprite name="tile_balcony" scale={scale} className={stacked} />
              <Sprite name="tile_railing" scale={scale} className={stacked} />
            </div>
          ))}
          {Array.from({ length: depth_ft }, (_, y) =>
            columns.map((x) => (
              <div key={`${x},${y}`} className="grid place-items-center" style={cell}>
                <Sprite name="tile_balcony" scale={scale} className={stacked} />
                <div className={`${stacked} size-full`}>{renderCell(x, y, cellSize)}</div>
              </div>
            )),
          )}
        </div>
      </div>
      {containerWidth > 0 && width_ft * cellSize > containerWidth && (
        <p className="px-4 text-center text-sm">Swipe sideways to see the rest.</p>
      )}
    </div>
  )
}
