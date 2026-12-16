import { Drawer } from '@base-ui/react/drawer'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import type { PairingCode } from '../api/types'
import { CheckIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'
import { Button, ErrorText } from '../components/ui'
import { keysOf } from '../labels'
import { pairingKeys, useCodeLeft, usePairedDevices } from './queries'

const STEPS = { certificate: 'Certificate', check: 'Check', pair: 'Pair' }
type Step = keyof typeof STEPS
type Phone = 'iphone' | 'android'

const INSTALL: Record<Phone, string> = {
  iphone: 'iPhone: open Settings, tap Profile Downloaded, then Install.',
  android: 'Android: open Settings, search "CA certificate", tap Install a certificate, then CA certificate.',
}

const fingerprintGroups = (fingerprint: string) =>
  Array.from(fingerprint.matchAll(/(\w\w):(\w\w)/g), ([, first, second]) => `${first} ${second}`)

function Address({ url }: { url: string }) {
  const { protocol, host } = new URL(url)
  return (
    <span className="font-bold text-ink">
      {protocol}//
      <wbr />
      <span className="whitespace-nowrap">{host}</span>
    </span>
  )
}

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

function Stepper({ step, onPick }: { step: Step; onPick: (step: Step) => void }) {
  const at = keysOf(STEPS).indexOf(step)
  return (
    <ol aria-label="Steps" className="grid grid-cols-3 gap-2">
      {keysOf(STEPS).map((name, index) => (
        <li key={name}>
          <button
            type="button"
            aria-current={name === step ? 'step' : undefined}
            className="pressable grid w-full gap-2 rounded-chip pt-1 pb-1.5 text-left"
            onClick={() => onPick(name)}
          >
            <span
              aria-hidden
              className={`h-1.5 rounded-full transition-colors duration-200 ${index <= at ? 'bg-leaf' : 'bg-ink/10'}`}
            />
            <span className={`text-xs font-extrabold ${index === at ? 'text-leaf-deep' : 'text-ink-soft'}`}>
              <span aria-hidden>{index + 1}. </span>
              {STEPS[name]}
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function Lead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <h3 className="font-display text-[1.25rem] leading-tight font-semibold">{title}</h3>
      <p className="text-ink-soft">{children}</p>
    </div>
  )
}

function Download({ href, label, hint, onPick }: { href: string; label: string; hint: string; onPick: () => void }) {
  return (
    <a
      href={href}
      download
      onClick={onPick}
      className="pressable grid gap-0.5 rounded-card bg-cream p-4 shadow-chip ring-1 ring-line hover:bg-white"
    >
      <span className="font-bold">{label}</span>
      <span className="text-sm text-ink-soft">{hint}</span>
    </a>
  )
}

function Certificate({ phone, onPhone }: { phone: Phone | null; onPhone: (phone: Phone) => void }) {
  return (
    <>
      <Lead title="Get the certificate">
        It lets the phone trust this laptop. Download it here, then send it to the phone by AirDrop, Nearby Share or
        a cable.
      </Lead>
      <div className="grid grid-cols-2 gap-2">
        <Download
          href={privateUrl('/api/pairing/ca.mobileconfig')}
          label="iPhone or iPad profile"
          hint="For AirDrop"
          onPick={() => onPhone('iphone')}
        />
        <Download
          href={privateUrl('/api/pairing/ca.crt')}
          label="Android certificate"
          hint="For Nearby Share"
          onPick={() => onPhone('android')}
        />
      </div>
      <div className="grid gap-1.5 rounded-card bg-leaf-soft/60 p-3.5 text-sm">
        <p className="font-bold">Then install it on the phone</p>
        {(phone ? [phone] : keysOf(INSTALL)).map((name) => (
          <p key={name} className="text-ink-soft">
            {INSTALL[name]}
          </p>
        ))}
      </div>
    </>
  )
}

function Check({ fingerprint, phone }: { fingerprint: string; phone: Phone | null }) {
  return (
    <>
      <Lead title="Check the code matches">
        Before trusting it, open its details on the phone and compare the SHA-256 fingerprint with these groups.
        {phone !== 'android' &&
          ' iPhone: Settings, General, VPN and Device Management, Garden Game local CA, More Details.'}
      </Lead>
      <ol
        aria-label="Fingerprint"
        className={
          'grid grid-cols-4 gap-1.5 rounded-card bg-cream p-3 font-mono text-[0.8125rem] font-semibold ' +
          'ring-1 ring-line'
        }
      >
        {fingerprintGroups(fingerprint).map((group, index) => (
          <li key={index} className="rounded-[0.5rem] bg-paper py-1.5 text-center tracking-wider">
            {group}
          </li>
        ))}
      </ol>
      {phone !== 'android' && (
        <p className="text-sm text-ink-soft">
          They match? On iPhone, turn trust on in Settings, General, About, Certificate Trust Settings.
        </p>
      )}
    </>
  )
}

function Mismatch() {
  return (
    <div role="alert" className="grid gap-1.5 rounded-card bg-berry/8 p-3.5 text-sm ring-1 ring-berry/20">
      <p className="font-bold text-berry">Stop here and do not trust it</p>
      <p className="text-ink-soft">
        Remove the certificate from the phone, then download it again from this laptop and send it by AirDrop, Nearby
        Share or a cable, never over the internet.
      </p>
    </div>
  )
}

function Code({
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
    <div className="grid justify-items-center gap-1">
      <p className="text-sm font-bold text-ink-soft">Or type this code on the phone</p>
      <p
        aria-label={`Code ${code.code.split('').join(' ')}`}
        className="font-display text-[2.25rem] leading-none font-semibold tracking-[0.3em] text-ink tabular-nums"
      >
        {code.code}
      </p>
      <p className="flex items-center gap-2 text-sm text-ink-soft tabular-nums">
        Works for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        <Button size="sm" look="ghost" onClick={onReplace}>
          New code
        </Button>
      </p>
      {!typed && (
        <p role="status" className="text-center text-sm font-semibold text-berry">
          Too many wrong tries for this code. Scan the QR code, or get a new code.
        </p>
      )}
    </div>
  )
}

function Paired({ name }: { name: string }) {
  return (
    <div className="grid justify-items-center gap-3 py-4 text-center">
      <span className="grid size-16 animate-pop place-items-center rounded-full bg-leaf text-white shadow-card">
        <CheckIcon size={32} />
      </span>
      <Lead title={`${name} is paired`}>Open the garden on it any time on this Wi-Fi.</Lead>
      <Drawer.Close render={<Button look="primary" size="lg" className="w-full" />}>Done</Drawer.Close>
    </div>
  )
}

export function PhoneSetupSheet({
  url,
  fingerprint,
  known,
  onClose,
}: {
  url: string
  fingerprint: string
  known: number[]
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>('certificate')
  const [phone, setPhone] = useState<Phone | null>(null)
  const [mismatch, setMismatch] = useState(false)
  const [before] = useState(() => new Set(known))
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
    if (!gone) return
    reset()
    void client.invalidateQueries({ queryKey: pairingKeys.devices })
  }, [gone, reset, client])
  const code = live && !gone ? issue.data : undefined
  const paired = devices.data?.find(({ id }) => !before.has(id))

  const goTo = (next: Step) => {
    setStep(next)
    setMismatch(false)
    if (next === 'pair' && !code && !issue.isPending) issue.mutate()
  }
  const index = keysOf(STEPS).indexOf(step)

  return (
    <Sheet
      title="Set up a new phone"
      subtitle={<p className="text-sm font-bold text-ink-soft">Three steps, once for each phone.</p>}
      onClose={onClose}
    >
      <Stepper step={step} onPick={goTo} />
      <div
        key={step}
        className={
          'grid gap-4 transition-[opacity,translate] duration-200 ease-(--ease-out) starting:translate-x-2 ' +
          'starting:opacity-0 motion-reduce:starting:translate-x-0'
        }
      >
        {step === 'certificate' && <Certificate phone={phone} onPhone={setPhone} />}
        {step === 'check' && <Check fingerprint={fingerprint} phone={phone} />}
        {step === 'check' && mismatch && <Mismatch />}
        {step === 'pair' &&
          (paired ? (
            <Paired name={paired.name} />
          ) : (
            <>
              <Lead title="Scan to pair">
                Point the phone's camera at the code. It opens <Address url={url} /> and pairs in one step.
              </Lead>
              <img
                src={privateUrl(`/api/pairing/phone.svg?challenge=${code?.id ?? 0}`)}
                alt={`QR code for ${url}`}
                className="mx-auto size-48 rounded-card bg-white p-2 shadow-card ring-1 ring-line"
              />
              {code ? (
                <Code
                  code={code}
                  seconds={seconds}
                  typed={left.data?.code_works ?? true}
                  onReplace={() => issue.mutate()}
                />
              ) : (
                <Button look="primary" disabled={issue.isPending} onClick={() => issue.mutate()}>
                  Show a pairing code
                </Button>
              )}
              <ErrorText error={issue.error} />
            </>
          ))}
      </div>
      <div className="flex items-center gap-2 pt-1">
        {index > 0 && !paired && (
          <Button look="ghost" onClick={() => goTo(keysOf(STEPS)[index - 1])}>
            Back
          </Button>
        )}
        <span className="flex-1" />
        {step === 'certificate' && (
          <Button look="primary" onClick={() => goTo('check')}>
            It's installed
          </Button>
        )}
        {step === 'check' && (
          <>
            <Button look="ghost" onClick={() => setMismatch(true)}>
              They differ
            </Button>
            <Button look="primary" onClick={() => goTo('pair')}>
              They match
            </Button>
          </>
        )}
      </div>
    </Sheet>
  )
}
