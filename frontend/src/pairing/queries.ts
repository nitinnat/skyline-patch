import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api, ApiError } from '../api/client'
import type { Access } from '../api/types'

export const pairingKeys = {
  access: ['access'],
  devices: ['paired-devices'],
  browsers: ['laptop-browsers'],
  code: ['pairing-code'],
  phone: ['phone-setup'],
}

// On the laptop the answer carries the pass that image URLs need, which lasts twelve hours: it is asked for again
// well inside that, in a hidden tab too, so a photo opened after a long while still loads.
const asking = {
  queryKey: pairingKeys.access,
  queryFn: api.getAccess,
  refetchInterval: 15 * 60 * 1000,
  refetchIntervalInBackground: true,
}

export const useAccess = () => useQuery({ ...asking, select: ({ access }) => access })

export const useOnLaptop = () => useQuery({ ...asking, select: ({ on_laptop }) => on_laptop })

// bin/open-game opens the game at a link with a one-time token in the fragment, which the browser never sends: it is
// wiped from the address bar and posted once, for the laptop's cookie and key. A link pasted into a tab already
// showing the game changes only the fragment, so it is also read on hashchange. The exchange stays pending until
// access has been asked again, so the screen for a browser without them never flashes by.
const LAPTOP_LINK = /^#laptop=([A-Za-z0-9_-]{43})$/

export function useLaptopLink() {
  const client = useQueryClient()
  const open = useMutation({
    mutationFn: api.openOnLaptop,
    onSettled: () => client.invalidateQueries({ queryKey: pairingKeys.access }),
  })
  const { mutate } = open
  useEffect(() => {
    const exchange = () => {
      const token = LAPTOP_LINK.exec(window.location.hash)?.[1]
      if (!token) return
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      mutate(token)
    }
    exchange()
    window.addEventListener('hashchange', exchange)
    return () => window.removeEventListener('hashchange', exchange)
  }, [mutate])
  return open
}

export const useLaptopBrowsers = () => useQuery({ queryKey: pairingKeys.browsers, queryFn: api.getLaptopBrowsers })

export const usePairedDevices = (watching: boolean) =>
  useQuery({
    queryKey: pairingKeys.devices,
    queryFn: api.getPairedDevices,
    refetchInterval: watching ? 2000 : false,
  })

// Keyed by challenge, so an answer about a replaced challenge can never touch the one on screen.
export const useCodeLeft = (challenge: number | undefined) =>
  useQuery({
    queryKey: [...pairingKeys.code, challenge],
    queryFn: () => api.getCodeLeft(challenge ?? 0),
    enabled: challenge !== undefined,
    refetchInterval: 2000,
  })

export const usePhoneSetup = () => useQuery({ queryKey: pairingKeys.phone, queryFn: api.getPhoneSetup })

const forgetPrivate = (client: QueryClient) =>
  client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== pairingKeys.access[0] })

// A phone removed in Setup finds out on its next request, or when access is next asked: either way it forgets
// everything it had loaded, and the pairing screen takes over.
export function useAccessFollowsRefusals(access: Access | undefined) {
  const client = useQueryClient()
  useEffect(() => {
    if (access === 'none') forgetPrivate(client)
  }, [access, client])
  useEffect(() => {
    const check = (error: unknown) => {
      if (!(error instanceof ApiError && error.status === 401)) return
      forgetPrivate(client)
      void client.invalidateQueries({ queryKey: pairingKeys.access })
    }
    const queries = client.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') check(event.action.error)
    })
    const mutations = client.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') check(event.action.error)
    })
    return () => {
      queries()
      mutations()
    }
  }, [client])
}
