import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorText, Toggle } from '../components/ui'
import { type PushState, pushKey, readPush, turnOff, turnOn } from './push'

const WHY_NOT: Partial<Record<PushState, string>> = {
  'needs-install':
    'On an iPhone or iPad, add the game to the Home Screen first (Share, then Add to Home Screen), open it from there and turn this on.',
  blocked: "Notifications from the game are blocked in this browser's settings. Allow them there, then turn this on.",
  unsupported: 'This browser cannot show notifications from the game.',
  undelivered: 'The last note could not be delivered to this device. Turn this off and on again to set it up afresh.',
}

// One switch for this device. The browser's permission prompt opens only from the tap.
export function NotificationsPanel({ className }: { className: string }) {
  const client = useQueryClient()
  const state = useQuery({ queryKey: pushKey, queryFn: readPush })
  const change = useMutation({
    mutationFn: (asked: Promise<NotificationPermission> | null) => (asked ? turnOn(asked) : turnOff()),
    onSuccess: (next) => client.setQueryData(pushKey, next),
  })
  const why = state.data && WHY_NOT[state.data]
  const on = state.data === 'on' || state.data === 'undelivered'
  return (
    <section aria-label="Notifications" className={`${className} grid content-start gap-4`}>
      <div className="grid gap-1">
        <h2 className="text-xl font-semibold">Notifications</h2>
        <p className="text-sm text-ink-soft">
          One calm note when frost or strong wind is coming for pots left out. Nothing on ordinary days.
        </p>
      </div>
      <Toggle
        label="Tell me on frost and gale nights"
        hint="On this device only"
        checked={on}
        disabled={change.isPending || !(on || state.data === 'off')}
        onChange={(next) => change.mutate(next ? Notification.requestPermission() : null)}
      />
      {why && <p className="rounded-card bg-paper p-3 text-sm text-ink-soft ring-1 ring-line">{why}</p>}
      <p className="text-sm text-ink-soft">
        A note goes through your browser maker's notification service (Apple, Google, Mozilla or Microsoft). It is
        encrypted on the way and says only the cause and how many pots, never your place, your garden's name or your
        plants.
      </p>
      <ErrorText error={change.error ?? state.error} />
    </section>
  )
}
