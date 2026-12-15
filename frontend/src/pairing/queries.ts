import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api, ApiError } from '../api/client'
import type { Access } from '../api/types'

export const pairingKeys = { access: ['access'], devices: ['paired-devices'], code: ['pairing-code'], phone: ['phone-setup'] }

export const useAccess = () =>
  useQuery({ queryKey: pairingKeys.access, queryFn: api.getAccess, select: ({ access }) => access })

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
