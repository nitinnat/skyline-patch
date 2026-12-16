import { Drawer } from '@base-ui/react/drawer'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react'
import { useBackKey } from '../controls'
import { CloseIcon } from './icons'
import { play } from './sound'
import { useWide } from './ui'

function CloseButton({ label }: { label: string }) {
  return (
    <Drawer.Close
      aria-label={label}
      className="pressable group -mr-2 grid size-11 shrink-0 place-items-center text-ink-soft"
    >
      <span className="grid size-8 place-items-center rounded-full bg-ink/[0.06] transition-colors duration-150 group-hover:bg-ink/10">
        <CloseIcon size={16} />
      </span>
    </Drawer.Close>
  )
}

// On a phone a sheet with a bar keeps its header to one row: the bar stands in for the title, which only a screen
// reader hears, so what the sheet shows starts as high as it can.
export function SheetHeader({
  title,
  media,
  subtitle,
  bar,
  close,
}: {
  title: string
  media?: ReactNode
  subtitle?: ReactNode
  bar?: ReactNode
  close: string
}) {
  const wide = useWide()
  if (bar && !wide)
    return (
      <header className="flex shrink-0 items-center gap-2 px-5 pt-1 pb-2">
        <Drawer.Title className="sr-only">{title}</Drawer.Title>
        <div className="min-w-0 flex-1">{bar}</div>
        {subtitle}
        <CloseButton label={close} />
      </header>
    )
  return (
    <>
      <header className="flex shrink-0 items-start gap-3.5 px-5 pt-1 pb-2 lg:pt-5 lg:pb-3">
        {media}
        <div className="grid min-w-0 flex-1 gap-1.5 pt-1">
          <Drawer.Title className="font-display text-[1.375rem] leading-[1.1] font-semibold text-balance lg:text-[1.5rem]">
            {title}
          </Drawer.Title>
          {subtitle}
        </div>
        <CloseButton label={close} />
      </header>
      {bar && <div className="shrink-0 px-5 pb-3">{bar}</div>}
    </>
  )
}

export function SheetIcon({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-[0.9rem] bg-cream text-wood shadow-chip ring-1 ring-line">
      {children}
    </span>
  )
}

export const SNAPS = [0.34, 0.62, 1]
export const DIP_MS = 1700

type Point = number | string | null

// How tall a snap point stands, in pixels: a share of the screen, or a length such as a compact sheet's '17rem'.
const pixelsOf = (point: number | string) =>
  typeof point === 'number'
    ? point * window.innerHeight
    : parseFloat(point) * (point.endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1)

// How much of the screen an open sheet covers: from the bottom on a phone, from the right on a wide screen.
export type Cover = { bottom: number; right: number }
const UNCOVERED: Cover = { bottom: 0, right: 0 }

// A phone sheet rests at a snap point the owner chose, or dips to the lowest one while something plays out above it:
// the coin flight for a moment after a reward, and every quest visit until the queue drains. It rises back once both
// are over. A step that needs the whole sheet raises it to full height, and lowers it back once done. A snap by the
// owner during a dip or a raise wins and ends it. A dip over a raised sheet is `lifted`: it rises back to full height
// while the step is still there, and either way the step gives back the point the sheet rested at before it.
type Dipped = { kind: 'dipped'; back: Point; lifted: boolean; flight: boolean; visits: boolean }
export type Snap = { kind: 'resting'; at: Point } | { kind: 'raised'; back: Point } | Dipped

export type SnapAction =
  | { type: 'snap'; to: Point }
  | { type: 'dip' }
  | { type: 'rise' }
  | { type: 'visits'; pending: boolean }
  | { type: 'raise' }
  | { type: 'lower' }

const settle = (state: Dipped): Snap => {
  if (state.flight || state.visits) return state
  return state.lifted ? { kind: 'raised', back: state.back } : { kind: 'resting', at: state.back }
}
// The point the owner left the sheet at.
const restOf = (state: Snap) => (state.kind === 'resting' ? state.at : state.back)

export function snapReducer(state: Snap, action: SnapAction): Snap {
  if (action.type === 'snap') return { kind: 'resting', at: action.to }
  if (action.type === 'raise') return { kind: 'raised', back: restOf(state) }
  if (action.type === 'lower') {
    if (state.kind === 'raised') return { kind: 'resting', at: state.back }
    return state.kind === 'dipped' && state.lifted ? { ...state, lifted: false } : state
  }
  if (action.type === 'rise') return state.kind === 'dipped' ? settle({ ...state, flight: false }) : state
  if (action.type === 'visits' && !action.pending) return state.kind === 'dipped' ? settle({ ...state, visits: false }) : state
  const dipped: Dipped =
    state.kind === 'dipped' ? state : { kind: 'dipped', back: restOf(state), lifted: state.kind === 'raised', flight: false, visits: false }
  if (action.type === 'dip') return dipped.flight ? state : { ...dipped, flight: true }
  return dipped.visits ? state : { ...dipped, visits: true }
}

// Lets what a sheet shows dip that same sheet after a reward. A dip asked for after the sheet began closing, or by
// something outside any sheet, does nothing, so a late reward never moves a sheet that opened since.
const SheetDip = createContext(() => {})
export const useSheetDip = () => useContext(SheetDip)
// Lets what a phone sheet shows raise it to full height, for a step that needs the whole sheet: an effect, whose
// cleanup lowers the sheet back once the step is gone.
const SheetRaise = createContext((): (() => void) | undefined => undefined)
export const useSheetRaise = () => useContext(SheetRaise)

export function Sheet({
  title,
  close = 'Close',
  media,
  subtitle,
  bar,
  snap = false,
  compact,
  full = false,
  fit = false,
  hold = false,
  dismissed = false,
  onCover,
  onLift,
  onClose,
  children,
}: {
  title: string
  close?: string
  media?: ReactNode
  subtitle?: ReactNode
  bar?: ReactNode
  snap?: boolean
  compact?: string
  full?: boolean
  fit?: boolean
  hold?: boolean
  dismissed?: boolean
  onCover?: (cover: Cover) => void
  onLift?: () => void
  onClose: () => void
  children: ReactNode
}) {
  const [kept, setKept] = useState(true)
  // A sheet closes when the owner closes it, or when what it shows hands off to the farm.
  const open = kept && !dismissed
  // A compact sheet opens just tall enough to keep the farm in view, and snaps between there and full height.
  const snaps = compact ? [compact, 1] : SNAPS
  const [state, dispatch] = useReducer(snapReducer, { kind: 'resting', at: compact ?? SNAPS[1] })
  const live = useRef(false)
  const [height, setHeight] = useState(0)
  const [left, setLeft] = useState(0)
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    const update = () => {
      setHeight(node.offsetHeight)
      setLeft(node.offsetLeft)
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    update()
    return () => observer.disconnect()
  }, [])
  const wide = useWide()
  const snapping = snap && !wide
  const point = state.kind === 'dipped' ? snaps[0] : state.kind === 'raised' ? 1 : state.at
  const flying = state.kind === 'dipped' && state.flight

  useEffect(() => {
    live.current = open && snapping
    return () => {
      live.current = false
    }
  }, [open, snapping])
  const dip = useCallback(() => {
    if (live.current) dispatch({ type: 'dip' })
  }, [])
  const raise = useCallback(() => {
    if (!live.current) return
    dispatch({ type: 'raise' })
    return () => {
      if (live.current) dispatch({ type: 'lower' })
    }
  }, [])
  useEffect(() => {
    if (!flying) return
    const timer = setTimeout(() => dispatch({ type: 'rise' }), DIP_MS)
    return () => clearTimeout(timer)
  }, [flying])
  useEffect(() => {
    if (snapping) dispatch({ type: 'visits', pending: hold })
  }, [snapping, hold])
  useEffect(() => {
    if (!onCover) return
    if (!open) return onCover(UNCOVERED)
    if (wide) return onCover({ bottom: 0, right: left && window.innerWidth - left })
    onCover({ bottom: snapping && point !== null ? Math.min(height, pixelsOf(point)) : height, right: 0 })
  }, [onCover, open, wide, snapping, point, height, left])
  useEffect(() => () => onCover?.(UNCOVERED), [onCover])
  const shut = useCallback(() => {
    play('close')
    setKept(false)
  }, [])
  useBackKey(open, shut)

  return (
    <Drawer.Root
      open={open}
      modal={wide ? false : 'trap-focus'}
      snapPoints={snapping ? snaps : undefined}
      snapPoint={snapping ? point : null}
      onSnapPointChange={
        snapping
          ? (to) => {
              if (state.kind === 'dipped' && state.visits && to !== snaps[0]) onLift?.()
              dispatch({ type: 'snap', to })
            }
          : undefined
      }
      swipeDirection={wide ? 'right' : 'down'}
      onOpenChange={(next, { event }) => {
        // A toast lies over the backdrop, and a press on it is for the toast: its Undo leaves the sheet open.
        if (!next && !(event.target instanceof Element && event.target.closest('[data-toast]'))) shut()
      }}
      onOpenChangeComplete={(next) => next || onClose()}
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          className={
            'fixed inset-0 z-40 bg-[#1d1511] opacity-[calc(0.32*(1-var(--drawer-swipe-progress)))] ' +
            'transition-opacity duration-[450ms] ease-(--ease-drawer) data-ending-style:opacity-0 lg:pointer-events-none ' +
            'data-starting-style:opacity-0 data-swiping:duration-0 lg:opacity-[calc(0.16*(1-var(--drawer-swipe-progress)))] ' +
            'data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)]'
          }
        />
        <Drawer.Viewport className="fixed inset-0 z-40 flex items-end justify-center lg:pointer-events-none lg:items-stretch lg:justify-end lg:p-3">
          <Drawer.Popup
            ref={measure}
            className={
              // A snapping sheet keeps its full height whatever it shows, so each snap point uncovers the same share of
              // the screen; a shorter one would grow by the offset padding and never move.
              (snapping ? 'h-[92dvh] ' : '') +
              (full ? 'h-[92dvh] lg:h-auto ' : '') +
              'lg:w-[27rem] ' +
              (fit ? 'lg:self-start ' : '') +
              'relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-sheet bg-paper text-ink outline-none ' +
              'shadow-[0_-1px_0_rgb(255_255_255/0.8)_inset,0_-12px_40px_rgb(30_22_18/0.22)] ' +
              '[transform:translateY(calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] ' +
              '[padding-bottom:max(0px,calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] ' +
              'transition-[transform,padding] duration-[450ms] ' +
              'ease-(--ease-drawer) data-swiping:select-none data-swiping:duration-0 ' +
              'data-starting-style:[transform:translateY(100%)] data-ending-style:[transform:translateY(100%)] ' +
              'data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] ' +
              'lg:pointer-events-auto lg:max-h-none lg:rounded-panel lg:shadow-[0_24px_60px_rgb(30_22_18/0.28)] ' +
              'lg:[transform:translateX(var(--drawer-swipe-movement-x))] ' +
              'lg:data-starting-style:[transform:translateX(calc(100%+1rem))] ' +
              'lg:data-ending-style:[transform:translateX(calc(100%+1rem))] ' +
              'motion-reduce:transition-opacity motion-reduce:data-starting-style:opacity-0 ' +
              'motion-reduce:data-ending-style:opacity-0'
            }
          >
            <div aria-hidden className="mx-auto mt-2.5 mb-1 h-1.5 w-10 shrink-0 rounded-full bg-ink/15 lg:hidden" />
            <SheetHeader title={title} media={media} subtitle={subtitle} bar={bar} close={close} />
            <Drawer.Content
              className={
                // The top padding keeps the first control's edge and focus ring clear of the scroll clip.
                'grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain px-5 pt-1 ' +
                'pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
              }
            >
              <SheetDip.Provider value={dip}>
                <SheetRaise.Provider value={raise}>{children}</SheetRaise.Provider>
              </SheetDip.Provider>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
