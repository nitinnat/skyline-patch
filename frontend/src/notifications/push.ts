import { api } from '../api/client'

// Why the switch cannot be used here, or where it stands.
export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on' | 'undelivered'

export const pushKey = ['push']

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// An iPhone or iPad offers push only to a game opened from the Home Screen. An iPad may say it is a Mac.
const onIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function subscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

// On only when this browser is subscribed and the server still holds that subscription: a device removed on the
// laptop and paired again starts off. Undelivered is on, with the last note refused by the push service.
export async function readPush(): Promise<PushState> {
  if (!supported()) return onIos() && !installed() ? 'needs-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const mine = await subscription()
  if (!mine) return 'off'
  const { subscribed, refused } = await api.getPush()
  const digest = await sha256(mine.endpoint)
  if (!subscribed.includes(digest)) return 'off'
  return refused.includes(digest) ? 'undelivered' : 'on'
}

// `asked` is the browser's permission prompt, which the tap itself must open. The worker is registered only now, so a
// device that never turns this on runs none. The server sends one note as it stores the subscription and refuses it
// if the push service does not take that note; the browser then drops the subscription too.
export async function turnOn(asked: Promise<NotificationPermission>): Promise<PushState> {
  const permission = await asked
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  const { public_key } = await api.getPush()
  // A subscription left from an earlier key cannot be reused.
  await (await registration.pushManager.getSubscription())?.unsubscribe()
  const made = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(public_key) })
  try {
    await api.subscribePush(made.toJSON())
  } catch (error) {
    await made.unsubscribe()
    throw error
  }
  return 'on'
}

export async function turnOff(): Promise<PushState> {
  const mine = await subscription()
  if (mine) {
    await api.unsubscribePush(mine.endpoint)
    await mine.unsubscribe()
  }
  return 'off'
}
