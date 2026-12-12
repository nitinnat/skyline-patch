import { useEffect } from 'react'
import { FruitIcon, StageIcon } from '../components/icons'
import { previewSeason } from '../world/season'
import { bridge } from './bridge'
import { type DueMilestone, milestoneLine } from './milestones'
import { WorldLabel } from './WorldLabel'

const SNAP_MS = 650

// The pot's celebration plays in the world; the label names it, and at the height of the shower a framed picture of the
// pot goes to the Album, except in a season preview, which keeps no picture.
export function MilestoneMoment({
  moment,
  onSnap,
  onDone,
}: {
  moment: DueMilestone
  onSnap: (shot: HTMLCanvasElement, caption: string) => void
  onDone: () => void
}) {
  const caption = milestoneLine(moment)
  useEffect(() => {
    const timer = setTimeout(
      () =>
        bridge.emit('snap-moment', {
          potId: moment.potId,
          take: (shot) => {
            if (shot) onSnap(shot, caption)
          },
        }),
      SNAP_MS,
    )
    return () => clearTimeout(timer)
  }, [moment.potId, caption, onSnap])
  return (
    <WorldLabel
      follow="growth-at"
      icon={moment.milestone === 'first_flower' ? <StageIcon stage="blooming" size={16} /> : <FruitIcon size={16} />}
      detail={previewSeason() ? undefined : 'A postcard for your Album'}
      onDone={onDone}
    >
      {caption}
    </WorldLabel>
  )
}
