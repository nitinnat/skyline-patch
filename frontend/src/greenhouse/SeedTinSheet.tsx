import { useSeedTin } from '../api/queries'
import { LeafIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { ErrorText } from '../components/ui'
import { Packets } from './SeedTin'

// The seed tin on the cottage bookshelf, opened: every packet he has saved, newest first.
export function SeedTinSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  const tin = useSeedTin()
  const packets = tin.data ?? []
  return (
    <Sheet
      title="Seed tin"
      media={
        <SheetIcon>
          <LeafIcon size={26} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">Seed you saved, a packet for each saving</span>}
      snap
      onClose={onClose}
      onCover={onCover}
    >
      {tin.isError && <ErrorText error={tin.error} />}
      {tin.isSuccess && !packets.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <LeafIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Saved seed is kept here</p>
          <p className="text-sm text-pretty text-ink-soft">Log Seed on a plant's Make more card and its packet goes in this tin.</p>
        </div>
      )}
      {!!packets.length && (
        <>
          <Packets packets={packets} />
          <p className="text-xs text-pretty text-ink-soft">Sow from the tin at the greenhouse, under Sow seeds.</p>
        </>
      )}
    </Sheet>
  )
}
