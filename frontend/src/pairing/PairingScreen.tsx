import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { Button, ErrorText } from '../components/ui'
import { CertificateSteps } from './CertificateSteps'
import { pairingKeys } from './queries'

export function PairingScreen() {
  const [code, setCode] = useState('')
  const client = useQueryClient()
  const pair = useMutation({
    mutationFn: api.pair,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.access }),
  })
  return (
    <form
      aria-label="Pair this device"
      className="grid w-full max-w-sm gap-5 rounded-panel bg-cream p-6 text-left shadow-card ring-1 ring-line"
      onSubmit={(event) => {
        event.preventDefault()
        pair.mutate(code)
      }}
    >
      <div className="grid gap-1.5">
        <h1 className="text-[1.75rem] leading-tight font-semibold">Pair this device</h1>
        <p className="text-ink-soft">
          On the laptop, open Setup and tap <strong className="text-ink">Pair a phone</strong>. Then enter the code it
          shows. You only do this once.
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
      <CertificateSteps />
    </form>
  )
}
