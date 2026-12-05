import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { PairingCode } from '../api/types'
import { Button, ErrorText } from '../components/ui'
import { pairingKeys, useAccess, usePairedDevices } from './queries'

const day = (at: string) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

function useSecondsLeft(until: number | undefined) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!until) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [until])
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
}

function CodeCard({ code, seconds }: { code: PairingCode; seconds: number }) {
  return (
    <div className="grid justify-items-center gap-1 rounded-card bg-paper p-4 ring-1 ring-line">
      <p className="text-sm font-bold text-ink-soft">Enter this code on the phone</p>
      <p aria-label={`Code ${code.code.split('').join(' ')}`} className="font-display text-[2.5rem] leading-none font-semibold tracking-[0.3em] text-ink tabular-nums">
        {code.code}
      </p>
      <p className="text-sm text-ink-soft tabular-nums">
        Works for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </p>
    </div>
  )
}

function Phones({ className }: { className: string }) {
  const client = useQueryClient()
  const issue = useMutation({
    mutationFn: async () => {
      const code = await api.newPairingCode()
      return { ...code, until: Date.now() + code.expires_in * 1000 }
    },
  })
  const seconds = useSecondsLeft(issue.data?.until)
  const [pairedBefore, setPairedBefore] = useState(0)
  const live = issue.data !== undefined && seconds > 0
  const devices = usePairedDevices(live)
  const count = devices.data?.length ?? 0
  const code = live && count <= pairedBefore ? issue.data : undefined
  const { reset } = issue
  useEffect(() => {
    if (count > pairedBefore) reset()
  }, [count, pairedBefore, reset])
  const remove = useMutation({
    mutationFn: api.removePairedDevice,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.devices }),
  })
  return (
    <section aria-label="Phones" className={`${className} grid content-start gap-4`}>
      <div>
        <h2 className="text-xl font-semibold">Phones</h2>
        <p className="text-sm text-ink-soft">
          On the same Wi-Fi, open this game on the phone at the laptop's network address, port 5181. It asks for a
          code once.
        </p>
      </div>
      {code ? (
        <CodeCard code={code} seconds={seconds} />
      ) : (
        <Button
          look="primary"
          disabled={issue.isPending}
          onClick={() => issue.mutate(undefined, { onSuccess: () => setPairedBefore(count) })}
        >
          Pair a phone
        </Button>
      )}
      <ErrorText error={issue.error ?? remove.error} />
      {devices.data && devices.data.length > 0 && (
        <ul aria-label="Paired devices" className="grid gap-2">
          {devices.data.map((device) => (
            <li key={device.id} className="flex items-center gap-3 rounded-card bg-paper p-3 ring-1 ring-line">
              <span className="grid min-w-0 flex-1">
                <span className="font-bold">{device.name}</span>
                <span className="text-sm text-ink-soft">
                  Paired {day(device.created_at)}, last seen {day(device.last_seen)}
                </span>
              </span>
              <Button
                look="danger"
                size="sm"
                aria-label={`Remove ${device.name}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(device.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function PairingPanel({ className }: { className: string }) {
  return useAccess().data === 'local' && <Phones className={className} />
}
