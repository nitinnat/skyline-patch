import { Dialog } from '@base-ui/react/dialog'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import { keys, usePostcards } from '../api/queries'
import type { Postcard, PostcardKind } from '../api/types'
import { CameraIcon, CheckIcon, ChevronIcon, CloseIcon, PostcardIcon, SaveIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { previewSeason, type Season } from '../world/season'
import { composePostcard, postcardTitle } from './postcard'

export interface Snap {
  shot: HTMLCanvasElement
  season: Season
  year: number
  kind: PostcardKind
  caption?: string
}

const keepNothing = () => {}

// A previewed season is not the garden's, so no picture of it is kept.
export function useSavePostcard() {
  const client = useQueryClient()
  const { mutate, isPending } = useMutation({
    mutationFn: async ({ shot, season, year, kind, caption }: Snap) =>
      api.addPostcard(await composePostcard(shot, postcardTitle(season, year), caption), { season, year, kind, caption }),
    onSuccess: (card) => client.setQueryData<Postcard[]>(keys.postcards, (cards) => cards && [...cards, card]),
    onError: (error) => console.error('[postcard] could not save', error),
  })
  return { mutate: previewSeason() ? keepNothing : mutate, isPending }
}

// A phone hands the picture to the share sheet, where "Save Image" puts it in Photos; a laptop downloads it. False
// when the share sheet was put away without saving.
async function saveToDevice(card: Postcard) {
  const image = await (await fetch(privateUrl(card.photo_url))).blob()
  const file = new File([image], `${postcardTitle(card.season, card.year).replace(' ', '-').toLowerCase()}-${card.id}.${image.type.split('/')[1]}`, {
    type: image.type,
  })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    return navigator.share({ files: [file] }).then(
      () => true,
      (error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return false
        throw error
      },
    )
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  return true
}

const TILTS = [-1.6, 1.2, -0.7, 1.8, -1.2, 0.6]
const SAVED_MS = 2400
const taken = (card: Postcard) =>
  new Date(card.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })

// The card stays set while the dialog closes, so it fades out card the same picture.
function Enlarged({ card, open, onClose }: { card: Postcard | null; open: boolean; onClose: () => void }) {
  const save = useMutation({ mutationFn: saveToDevice })
  const { data: saved, reset } = save
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(reset, SAVED_MS)
    return () => clearTimeout(timer)
  }, [saved, reset])
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(open) => {
        if (open) return
        play('close')
        onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-[#1d1511]/72 transition-opacity duration-300 ease-(--ease-out) data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-200" />
        <Dialog.Popup className="fixed inset-0 z-50 grid place-items-center p-4 outline-none transition-[opacity,transform] duration-300 ease-(--ease-out) data-starting-style:scale-[0.96] data-starting-style:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:duration-200 motion-reduce:data-starting-style:scale-100">
          {card && (
            <figure className="grid w-full max-w-5xl justify-items-center gap-4">
              <img
                src={privateUrl(card.photo_url)}
                alt={card.caption ?? `The farm, ${postcardTitle(card.season, card.year)}`}
                className="max-h-[calc(100dvh-12rem)] w-auto max-w-full rounded-[0.35rem] object-contain shadow-[0_2px_4px_rgb(0_0_0/0.18),0_30px_80px_rgb(0_0_0/0.45)]"
              />
              <figcaption className="grid justify-items-center gap-3 text-center text-cream">
                <span className="grid gap-0.5">
                  <Dialog.Title className="font-display text-2xl font-semibold">
                    {card.caption ?? postcardTitle(card.season, card.year)}
                  </Dialog.Title>
                  <Dialog.Description className="text-sm font-bold text-cream/75">
                    {`${card.kind === 'season' ? 'The season turned' : 'Taken'} ${taken(card)}`}
                  </Dialog.Description>
                </span>
                <span className="flex gap-2">
                  <Button look="primary" disabled={save.isPending} onClick={() => save.mutate(card)}>
                    <span className="grid">
                      <span
                        aria-hidden={saved}
                        className={'col-start-1 row-start-1 flex items-center gap-2 transition-opacity duration-150 ' + (saved ? 'opacity-0' : '')}
                      >
                        <SaveIcon size={18} />
                        {save.isPending ? 'Saving...' : 'Save to device'}
                      </span>
                      <span role="status" className="col-start-1 row-start-1 flex items-center justify-center gap-2">
                        {saved && (
                          <span className="flex items-center gap-2 animate-[fade-in_150ms_var(--ease-out)_both]">
                            <CheckIcon size={18} className="animate-pop motion-reduce:animate-none" />
                            Saved
                          </span>
                        )}
                      </span>
                    </span>
                  </Button>
                  <Dialog.Close className="pressable grid size-11 place-items-center rounded-full bg-cream/15 text-cream ring-1 ring-cream/25">
                    <CloseIcon size={20} />
                    <span className="sr-only">Close</span>
                  </Dialog.Close>
                </span>
                {save.isError && <ErrorText error={save.error} />}
              </figcaption>
            </figure>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function PostcardsLink({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      className="pressable flex items-center gap-3 rounded-card bg-cream p-3 text-left shadow-chip ring-1 ring-line"
      onClick={onOpen}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-floor text-wood">
        <PostcardIcon size={22} />
      </span>
      <span className="grid flex-1 leading-tight">
        <span className="font-extrabold">Postcards</span>
        <span className="text-xs font-bold text-ink-soft">Pictures of your farm through the year</span>
      </span>
      <ChevronIcon size={18} className="text-ink-soft" />
    </button>
  )
}

// Every postcard so far, oldest first, pinned up year by year like a wall of keepsakes.
export function PostcardAlbum({ canSnap, snapping, onSnap }: { canSnap: boolean; snapping: boolean; onSnap: () => void }) {
  const postcards = usePostcards()
  const [enlarged, setEnlarged] = useState<{ card: Postcard | null; open: boolean }>({ card: null, open: false })
  const [first] = useState(() => new Set(postcards.data?.map(({ id }) => id)))
  const cards = postcards.data ?? []
  const years = [...new Set(cards.map(({ year }) => year))]
  return (
    <>
      <p className="text-sm font-bold text-ink-soft">
        {cards.length ? `${cards.length} ${cards.length === 1 ? 'picture' : 'pictures'} of your farm` : 'A picture of your farm each season'}
      </p>
      <Button look="primary" className="w-full" disabled={!canSnap || snapping || !!previewSeason()} onClick={onSnap}>
        <CameraIcon size={20} />
        {snapping ? 'Developing...' : 'Take a postcard'}
      </Button>
      {postcards.isError && <ErrorText error={postcards.error} />}
      {postcards.isSuccess && !cards.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <PostcardIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">No postcards yet</p>
          <p className="text-sm text-ink-soft">The first arrives when the season turns, or take one of the farm now.</p>
        </div>
      )}
      {years.map((year) => (
        <section key={year} aria-label={String(year)} className="grid gap-3">
          <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line">
            {year}
          </h3>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-4 pb-1">
            {cards
              .filter((card) => card.year === year)
              .map((card) => (
                <li
                  key={card.id}
                  style={{ rotate: `${TILTS[card.id % TILTS.length]}deg` }}
                  className={first.has(card.id) ? '' : 'animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-[fade-in_200ms_ease_both]'}
                >
                  <button
                    type="button"
                    aria-label={`${card.caption ?? postcardTitle(card.season, card.year)}, ${taken(card)}`}
                    className="pressable block w-full rounded-[0.25rem] shadow-[0_1px_2px_rgb(47_37_32/0.18),0_8px_18px_rgb(47_37_32/0.16)] transition-[transform,box-shadow] duration-200 ease-(--ease-out) [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[0_2px_4px_rgb(47_37_32/0.18),0_14px_28px_rgb(47_37_32/0.2)]"
                    onClick={() => {
                      play('open')
                      setEnlarged({ card, open: true })
                    }}
                  >
                    <img src={privateUrl(card.photo_url)} alt="" loading="lazy" className="block aspect-[1500/1068] w-full rounded-[0.25rem] bg-cream" />
                  </button>
                  <p className="mt-1.5 px-0.5 text-[0.6875rem] font-extrabold tracking-wide text-ink-soft uppercase">
                    {card.kind === 'season' ? `${card.season} turned` : (card.caption ?? taken(card))}
                  </p>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <Enlarged {...enlarged} onClose={() => setEnlarged(({ card }) => ({ card, open: false }))} />
    </>
  )
}
