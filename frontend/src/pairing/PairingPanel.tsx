import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { PairingCode } from '../api/types'
import { Button, ErrorText } from '../components/ui'
import { CertificateSteps } from './CertificateSteps'
import { pairingKeys, useAccess, useCodeLeft, usePairedDevices, usePhoneSetup } from './queries'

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

function CodeCard({
  code,
  seconds,
  typed,
  onReplace,
}: {
  code: PairingCode
  seconds: number
  typed: boolean
  onReplace: () => void
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-card bg-paper p-4 ring-1 ring-line">
      <p className="text-sm font-bold text-ink-soft">Enter this code on the phone</p>
      <p
        aria-label={`Code ${code.code.split('').join(' ')}`}
        className="font-display text-[2.5rem] leading-none font-semibold tracking-[0.3em] text-ink tabular-nums"
      >
        {code.code}
      </p>
      <p className="text-sm text-ink-soft tabular-nums">
        Works for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </p>
      {!typed && (
        <p role="status" className="text-center text-sm font-semibold text-berry">
          Too many wrong tries for this code. Scan the QR code, or get a new code.
        </p>
      )}
      <Button size="sm" look="ghost" onClick={onReplace}>
        New code
      </Button>
    </div>
  )
}

function PhoneAddress({ challenge }: { challenge: number | undefined }) {
  const setup = usePhoneSetup()
  if (!setup.data) return null
  if (!setup.data.url)
    return (
      <p className="rounded-card bg-paper p-3 text-sm text-ink-soft ring-1 ring-line">
        To open the game on a phone, add this laptop's network name to <code>LAN_HOSTS</code> in <code>.env</code> (for
        example <code>my-laptop.local</code>) and restart. A QR code then appears here.
      </p>
    )
  return (
    <div className="grid gap-3 rounded-card bg-paper p-3 ring-1 ring-line sm:grid-cols-[auto_1fr] sm:items-center">
      <img
        src={`/api/pairing/phone.svg?challenge=${challenge ?? 0}`}
        alt={`QR code for ${setup.data.url}`}
        className="mx-auto size-36 rounded-[0.75rem] bg-white p-1"
      />
      <div className="grid gap-2 text-sm">
        <p>
          Scan it on a phone that trusts this laptop, or open{' '}
          <span className="font-bold break-all">{setup.data.url}</span>. While a code shows, scanning also pairs.
        </p>
        <CertificateSteps fingerprint={setup.data.fingerprint} />
      </div>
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
  const live = issue.data !== undefined && seconds > 0
  const left = useCodeLeft(live ? issue.data?.id : undefined)
  const devices = usePairedDevices(live)
  const { reset } = issue
  // The server says when this challenge stops working: used by a phone, replaced, or expired.
  const gone = left.data?.expires_in === null
  useEffect(() => {
    if (gone) reset()
  }, [gone, reset])
  const code = live && !gone ? issue.data : undefined
  const remove = useMutation({
    mutationFn: api.removePairedDevice,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.devices }),
  })
  return (
    <section aria-label="Phones" className={`${className} grid content-start gap-4`}>
      <div>
        <h2 className="text-xl font-semibold">Phones</h2>
        <p className="text-sm text-ink-soft">Play on a phone on the same Wi-Fi. It pairs once with a code.</p>
      </div>
      <PhoneAddress challenge={code?.id} />
      {code ? (
        <CodeCard
          code={code}
          seconds={seconds}
          typed={left.data?.code_works ?? true}
          onReplace={() => issue.mutate()}
        />
      ) : (
        <Button look="primary" disabled={issue.isPending} onClick={() => issue.mutate()}>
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
