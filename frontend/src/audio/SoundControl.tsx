import { Popover } from '@base-ui/react/popover'
import { canBuzz } from '../components/sound'
import { audioSettings, sfx, useAudioSettings } from '.'

function Speaker({ muted, volume }: { muted: boolean; volume: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5.5" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" strokeLinejoin="round" />
      {muted ? (
        <path d="m16 9.5 5 5m0-5-5 5" strokeLinecap="round" />
      ) : (
        <>
          <path d="M15.5 9a4 4 0 0 1 0 6" strokeLinecap="round" />
          {volume > 0.5 && <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" strokeLinecap="round" />}
        </>
      )}
    </svg>
  )
}

function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="group -mr-1 grid h-11 w-14 shrink-0 place-items-center rounded-full"
      onClick={onClick}
    >
      <span
        aria-hidden
        className={
          'flex h-7 w-12 items-center rounded-full p-0.5 transition-colors duration-200 ease-out ' +
          'group-focus-visible:outline-3 group-focus-visible:outline-coin ' +
          (on ? 'bg-leaf' : 'bg-ink/15')
        }
      >
        <span
          className={
            'size-6 rounded-full bg-paper shadow-chip transition-transform duration-200 ease-(--ease-out) ' +
            (on ? 'translate-x-5' : 'translate-x-0')
          }
        />
      </span>
    </button>
  )
}

export function SoundControl({ className = '' }: { className?: string }) {
  const { muted, volume, musicMuted, music, haptics } = useAudioSettings()
  const silent = muted || volume === 0
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Sound"
        className={`grid size-11 place-items-center rounded-full transition-transform duration-100 active:scale-95 ${
          className
        }`}
      >
        <Speaker muted={silent} volume={volume} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="end" className="z-50">
          <Popover.Popup
            className={
              'grid w-60 origin-(--transform-origin) gap-3 rounded-card bg-cream p-4 text-ink shadow-float ' +
              'outline-none transition-[scale,opacity] duration-150 ease-out data-ending-style:scale-95 ' +
              'data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 ' +
              'motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100'
            }
          >
            <div className="flex items-center justify-between gap-3">
              <Popover.Title className="font-semibold">Sound</Popover.Title>
              <Switch
                on={!muted}
                label="Sound"
                onClick={() => {
                  audioSettings.set({ muted: !muted })
                  if (muted) sfx.play('toggle')
                }}
              />
            </div>
            <label className="grid gap-1 text-sm font-semibold">
              Volume
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                className="h-11 w-full accent-leaf"
                onChange={(event) => audioSettings.set({ volume: event.target.valueAsNumber, muted: false })}
                onPointerUp={() => sfx.play('tap')}
                onKeyUp={() => sfx.play('tap')}
              />
            </label>
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="text-sm font-semibold">Music</span>
              <Switch
                on={!musicMuted}
                label="Music"
                onClick={() => {
                  audioSettings.set({ musicMuted: !musicMuted })
                  sfx.play('toggle')
                }}
              />
            </div>
            <label className="grid gap-1 text-sm font-semibold">
              Music volume
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={music}
                className="h-11 w-full accent-leaf"
                onChange={(event) => audioSettings.set({ music: event.target.valueAsNumber, musicMuted: false })}
              />
            </label>
            {canBuzz() && (
              <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                <span className="text-sm font-semibold">Vibration</span>
                <Switch
                  on={haptics}
                  label="Vibration"
                  onClick={() => {
                    audioSettings.set({ haptics: !haptics })
                    sfx.play('toggle')
                  }}
                />
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
