import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { Button, ErrorText } from '../components/ui'
import { pairingKeys } from './queries'

// The laptop's QR code carries a pairing token in the fragment, which the browser never sends: it is posted from
// here and then wiped from the address bar.
const QR_TOKEN = /^#pair=([A-Za-z0-9_-]{43})$/

export function PairingScreen() {
  const [code, setCode] = useState('')
  const client = useQueryClient()
  const pair = useMutation({
    mutationFn: api.pair,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.access }),
  })
  const { mutate } = pair
  useEffect(() => {
    const token = QR_TOKEN.exec(window.location.hash)?.[1]
    if (!token) return
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    mutate({ token })
  }, [mutate])
  return (
    <form
      aria-label="Pair this device"
      className="grid w-full max-w-sm gap-5 rounded-panel bg-cream p-6 text-left shadow-card ring-1 ring-line"
      onSubmit={(event) => {
        event.preventDefault()
        pair.mutate({ code })
      }}
    >
      <div className="grid gap-1.5">
        <h1 className="text-[1.75rem] leading-tight font-semibold">Pair this device</h1>
        <p className="text-ink-soft">
          On the laptop, open Setup and tap <strong className="text-ink">Set up a new phone</strong>. Scan its QR
          code, or enter the code it shows. You only do this once.
        </p>
      </div>
      <label className="grid gap-1.5 text-[0.8125rem] font-bold text-ink-soft">
        Code
        <input
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(event) => {
            pair.reset()
            setCode(event.target.value.replace(/\D/g, ''))
          }}
          className="min-h-16 w-full rounded-[1rem] bg-paper text-center font-display text-[2.25rem] font-semibold tracking-[0.35em] text-ink tabular-nums ring-1 ring-line outline-none placeholder:text-ink-soft/30 focus:ring-2 focus:ring-leaf/60"
        />
      </label>
      <Button type="submit" look="primary" size="lg" disabled={code.length !== 6 || pair.isPending}>
        {pair.isPending ? 'Pairing...' : 'Pair'}
      </Button>
      <ErrorText error={pair.error} />
      <p className="text-sm text-ink-soft">
        First time on this phone? Set it up from the laptop's Setup, under Phones: the certificate comes from the laptop,
        never from this page. If the browser says this connection is not private, stop and do that first.
      </p>
    </form>
  )
}
