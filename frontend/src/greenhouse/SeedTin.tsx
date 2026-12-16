import type { SeedPacket } from '../api/types'
import { Source } from '../garden/Propagation'

export const packetName = ({ parent }: SeedPacket) => `${parent.name}${parent.variety ? ` ${parent.variety}` : ''}`

export const keeps = ({ viability }: SeedPacket) =>
  viability && `Typically keeps ${viability.low === viability.high ? viability.low : `${viability.low} to ${viability.high}`} years`

const sownLine = (sown: number) => (sown === 0 ? null : sown === 1 ? 'Sown once' : `Sown ${sown} times`)

function Label({ packet }: { packet: SeedPacket }) {
  return (
    <span className="grid min-w-0 gap-0.5">
      <span className="truncate font-extrabold">{packetName(packet)}</span>
      <span className="text-xs font-bold text-ink-soft">
        {[`Saved ${packet.saved_on.slice(0, 4)}`, sownLine(packet.sown)].filter(Boolean).join(' · ')}
      </span>
    </span>
  )
}

// Seed he saved, one packet per saving, with how long such seed typically keeps and where that comes from.
export function Packets({ packets }: { packets: SeedPacket[] }) {
  return (
      <ul className="grid gap-1.5">
        {packets.map((packet) => (
          <li key={packet.log_id} className="flex items-center gap-3 rounded-card bg-cream px-3 py-2 shadow-chip ring-1 ring-line">
            <span className="h-8 w-6 shrink-0 rounded-[0.2rem] bg-[#d9c39a] ring-1 ring-black/10" aria-hidden />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <Label packet={packet} />
              {packet.viability && (
                <span className="text-xs font-semibold text-ink-soft">
                  {`${keeps(packet)}, stored cool and dry.`}
                  {packet.viability.sources.map((url) => (
                    <span key={url}>
                      {' '}
                      <Source url={url} />
                    </span>
                  ))}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
  )
}

export function SeedTin({ packets }: { packets: SeedPacket[] }) {
  return (
    <section aria-label="Seed tin" className="grid gap-2 rounded-panel bg-cream/60 p-3 ring-1 ring-line">
      <h3 className="font-display text-lg leading-tight font-semibold">Seed tin</h3>
      <Packets packets={packets} />
    </section>
  )
}

// The tin's packets as seeds to sow, above the catalogue search.
export function FromTin({ packets, onChoose }: { packets: SeedPacket[]; onChoose: (packet: SeedPacket) => void }) {
  return (
    <section className="grid gap-1.5">
      <h4 className="px-0.5 text-sm font-bold text-ink-soft">From your seed tin</h4>
      <ul aria-label="From your seed tin" className="grid gap-1.5">
        {packets.map((packet) => (
          <li key={packet.log_id}>
            <button
              type="button"
              className="pressable flex min-h-11 w-full items-center rounded-card bg-cream px-3 py-1.5 text-left shadow-chip ring-1 ring-line"
              onClick={() => onChoose(packet)}
            >
              <Label packet={packet} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
