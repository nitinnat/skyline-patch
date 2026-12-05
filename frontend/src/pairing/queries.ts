import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api, ApiError } from '../api/client'

export const pairingKeys = { access: ['access'], devices: ['paired-devices'], code: ['pairing-code'], phone: ['phone-setup'] }

export const useAccess = () =>
  useQuery({ queryKey: pairingKeys.access, queryFn: api.getAccess, select: ({ access }) => access })

export const usePairedDevices = (watching: boolean) =>
  useQuery({
    queryKey: pairingKeys.devices,
    queryFn: api.getPairedDevices,
    refetchInterval: watching ? 2000 : false,
  })

export const useCodeLeft = (watching: boolean) =>
  useQuery({ queryKey: pairingKeys.code, queryFn: api.getCodeLeft, enabled: watching, refetchInterval: 2000 })

export const usePhoneSetup = () => useQuery({ queryKey: pairingKeys.phone, queryFn: api.getPhoneSetup })

// A phone removed in Setup finds out on its next request: it forgets everything it had loaded and asks again,
// which sends it back to the pairing screen.
export function useAccessFollowsRefusals() {
  const client = useQueryClient()
  useEffect(() => {
    const check = (error: unknown) => {
      if (!(error instanceof ApiError && error.status === 401)) return
      client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== pairingKeys.access[0] })
      client.invalidateQueries({ queryKey: pairingKeys.access })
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
