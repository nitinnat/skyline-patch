import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { api } from '../api/client'
import type { PairedDevice } from '../api/types'
import { CheckIcon, PlusIcon } from '../components/icons'
import { Button, ErrorText, Pill } from '../components/ui'
import { PhoneSetupSheet } from './PhoneSetupSheet'
import { pairingKeys, useAccess, useLaptopBrowsers, usePairedDevices, usePhoneSetup } from './queries'

const day = (at: string) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

function Panel({ className, lead, children }: { className: string; lead: ReactNode; children: ReactNode }) {
  return (
    <section aria-label="Phones" className={`${className} grid content-start gap-4`}>
      <div className="grid gap-1">
        <h2 className="text-xl font-semibold">Phones</h2>
        {lead}
      </div>
      {children}
    </section>
  )
}

function Devices({
  label = 'Paired devices',
  since = 'Paired',
  devices,
  action,
}: {
  label?: string
  since?: string
  devices: PairedDevice[] | undefined
  action?: (device: PairedDevice) => ReactNode
}) {
  return (
    devices &&
    devices.length > 0 && (
      <ul aria-label={label} className="grid gap-2">
        {devices.map((device) => (
          <li key={device.id} className="flex items-center gap-3 rounded-card bg-paper p-3 ring-1 ring-line">
            <span className="grid min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-bold">{device.name}</span>
                {device.expired && <Pill className="bg-ink/[0.06] text-ink-soft">Expired</Pill>}
              </span>
              <span className="text-sm text-ink-soft">
                {since} {day(device.created_at)}, last seen {day(device.last_seen)}
              </span>
            </span>
            {action?.(device)}
          </li>
        ))}
      </ul>
    )
  )
}

// The browsers on the laptop that bin/open-game has opened. Removing the one in use sends it back to the screen that
// says how to open the game.
function LaptopBrowsers() {
  const client = useQueryClient()
  const browsers = useLaptopBrowsers()
  const remove = useMutation({
    mutationFn: api.removeLaptopBrowser,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.browsers }),
  })
  return (
    <div className="grid gap-2">
      <div className="grid gap-1">
        <h3 className="font-bold">This laptop</h3>
        <p className="text-sm text-ink-soft">
          Browsers opened with <code>bin/open-game</code>.
        </p>
      </div>
      <Devices
        label="Laptop browsers"
        since="Opened"
        devices={browsers.data}
        action={(browser) => (
          <Button
            look="danger"
            size="sm"
            aria-label={`Remove ${browser.name}`}
            disabled={remove.isPending}
            onClick={() => remove.mutate(browser.id)}
          >
            Remove
          </Button>
        )}
      />
      <ErrorText error={remove.error} />
    </div>
  )
}

function LaptopPhones({ className }: { className: string }) {
  const [settingUp, setSettingUp] = useState(false)
  const client = useQueryClient()
  const setup = usePhoneSetup()
  const devices = usePairedDevices(false)
  const remove = useMutation({
    mutationFn: api.removePairedDevice,
    onSuccess: () => client.invalidateQueries({ queryKey: pairingKeys.devices }),
  })
  const phone = setup.data
  return (
    <Panel className={className} lead={<p className="text-sm text-ink-soft">Play on a phone on the same Wi-Fi.</p>}>
      <Devices
        devices={devices.data}
        action={(device) => (
          <Button
            look="danger"
            size="sm"
            aria-label={`Remove ${device.name}`}
            disabled={remove.isPending}
            onClick={() => remove.mutate(device.id)}
          >
            Remove
          </Button>
        )}
      />
      <ErrorText error={remove.error} />
      {phone &&
        (phone.url ? (
          <Button look="primary" disabled={!devices.data} onClick={() => setSettingUp(true)}>
            <PlusIcon size={20} />
            Set up a new phone
          </Button>
        ) : (
          <p className="rounded-card bg-paper p-3 text-sm text-ink-soft ring-1 ring-line">
            To play on a phone, add this laptop's network name to <code>LAN_HOSTS</code> in <code>.env</code> (for
            example <code>my-laptop.local</code>) and restart.
          </p>
        ))}
      {settingUp && phone?.url && (
        <PhoneSetupSheet
          url={phone.url}
          fingerprint={phone.fingerprint}
          known={devices.data?.map(({ id }) => id) ?? []}
          onClose={() => setSettingUp(false)}
        />
      )}
      <LaptopBrowsers />
    </Panel>
  )
}

function PairedPhone({ className }: { className: string }) {
  const devices = usePairedDevices(false)
  return (
    <Panel
      className={className}
      lead={
        <p className="flex items-center gap-2 font-bold text-leaf-deep">
          <span className="grid size-6 place-items-center rounded-full bg-leaf text-white">
            <CheckIcon size={16} />
          </span>
          This phone is paired
        </p>
      }
    >
      <Devices devices={devices.data} />
    </Panel>
  )
}

export function PairingPanel({ className }: { className: string }) {
  const access = useAccess().data
  if (access === 'local') return <LaptopPhones className={className} />
  if (access === 'paired') return <PairedPhone className={className} />
  return null
}
