import { Dialog } from '@base-ui/react/dialog'
import { useEffect, useState } from 'react'
import { privateUrl } from '../api/laptop'
import type { JournalPhoto } from '../api/types'
import { ChevronIcon, CloseIcon, PauseIcon, PlayIcon, StageIcon } from '../components/icons'
import { STAGE_LABELS } from '../labels'
import { reducedMotion } from '../world/motion'
import { dayWords } from './Journal'

export const TIME_LAPSE_MIN = 3
export const HOLD_MS = 1800

// Plays his photos of one plant oldest first. With reduced motion it is a slideshow he steps through himself.
export function TimeLapse({ title, photos, onClose }: { title: string; photos: JournalPhoto[]; onClose: () => void }) {
  const [frames] = useState(() => [...photos].sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id))
  const [still] = useState(reducedMotion)
  const [open, setOpen] = useState(true)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(!still)
  const last = frames.length - 1
  const ended = at === last

  useEffect(() => {
    if (!playing || ended) return
    const timer = setTimeout(() => setAt((frame) => frame + 1), HOLD_MS)
    return () => clearTimeout(timer)
  }, [playing, ended, at])

  const goTo = (frame: number) => {
    setPlaying(false)
    setAt(frame)
  }
  const toggle = () => {
    if (ended) setAt(0)
    setPlaying(ended || !playing)
  }
  const frame = frames[at]
  const nav = 'pressable grid size-12 place-items-center rounded-full bg-white/10 text-cream disabled:opacity-30'
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(next) => next || onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-[#120d0a] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' && !ended) goTo(at + 1)
            if (event.key === 'ArrowLeft' && at > 0) goTo(at - 1)
          }}
          className={
            'fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[calc(1rem+env(safe-area-inset-bottom))] text-cream outline-none ' +
            'transition-[opacity,scale] duration-250 ease-(--ease-out) data-ending-style:scale-[0.98] data-ending-style:opacity-0 ' +
            'data-ending-style:duration-150 data-starting-style:scale-[0.96] data-starting-style:opacity-0 motion-reduce:scale-100'
          }
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Dialog.Title className="truncate font-display text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="Close time-lapse" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-white/10">
              <CloseIcon size={20} />
            </Dialog.Close>
          </div>
          <ol aria-hidden className="flex gap-1 px-4">
            {frames.map((shot, index) => (
              <li key={shot.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                <span
                  className={`block h-full origin-left rounded-full bg-cream transition-transform duration-300 ease-(--ease-out) motion-reduce:transition-none ${index <= at ? 'scale-x-100' : 'scale-x-0'}`}
                />
              </li>
            ))}
          </ol>
          <ul className="relative min-h-0 flex-1 px-4 py-4">
            {frames.map((shot, index) => (
              <li
                key={shot.id}
                aria-label={`Photo ${index + 1} of ${frames.length}`}
                aria-current={index === at || undefined}
                aria-hidden={index !== at}
                className={
                  'absolute inset-4 flex items-center justify-center ' +
                  (still ? '' : 'transition-opacity duration-700 ease-in-out ') +
                  (index === at ? 'opacity-100' : 'opacity-0')
                }
              >
                <img src={privateUrl(shot.url)} alt="" decoding="async" className="max-h-full max-w-full rounded-[0.6rem] object-contain shadow-float" />
              </li>
            ))}
          </ul>
          <p role="status" className="flex items-center justify-center gap-2 px-4 text-center">
            <span className="flex items-center gap-1.5 text-sm font-extrabold tracking-[0.08em] text-cream/75 uppercase">
              <StageIcon stage={frame.stage} size={16} />
              {STAGE_LABELS[frame.stage]}
            </span>
            <span className="font-display text-lg italic">{dayWords(frame.day)}</span>
          </p>
          <div className="flex items-center justify-center gap-4 pt-4">
            <button type="button" aria-label="Previous photo" className={nav} disabled={at === 0} onClick={() => goTo(at - 1)}>
              <ChevronIcon size={22} className="rotate-180" />
            </button>
            {!still && (
              <button
                type="button"
                aria-label={playing && !ended ? 'Pause' : ended ? 'Play again' : 'Play'}
                className="pressable grid size-14 place-items-center rounded-full bg-cream text-ink shadow-float"
                onClick={toggle}
              >
                {playing && !ended ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
              </button>
            )}
            <button type="button" aria-label="Next photo" className={nav} disabled={ended} onClick={() => goTo(at + 1)}>
              <ChevronIcon size={22} />
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
