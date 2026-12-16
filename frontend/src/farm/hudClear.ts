// The lowest bottom edge, at or below `bottom`, for a box `width` by `height` centred on `left` that clears every HUD
// control marked `data-hint-clear`, such as the Today pill under the header: one it would cover pushes it below.
export function clearOfHud(left: number, bottom: number, width: number, height: number, gap: number) {
  const marked = [...document.querySelectorAll('[data-hint-clear]')].map((node) => node.getBoundingClientRect())
  for (const rect of marked.sort((a, b) => a.top - b.top)) {
    const overlaps =
      left + width / 2 > rect.left && left - width / 2 < rect.right && bottom > rect.top && bottom - height < rect.bottom
    if (overlaps) bottom = rect.bottom + height + gap
  }
  return bottom
}
