import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api, ApiError } from '../api/client'

export const pairingKeys = { access: ['access'], devices: ['paired-devices'] }

export const useAccess = () =>
  useQuery({ queryKey: pairingKeys.access, queryFn: api.getAccess, select: ({ access }) => access })

export const usePairedDevices = (watching: boolean) =>
  useQuery({
    queryKey: pairingKeys.devices,
    queryFn: api.getPairedDevices,
    refetchInterval: watching ? 2000 : false,
  })

// A phone removed in Setup finds out on its next request; asking again sends it back to the pairing screen.
export function useAccessFollowsRefusals() {
  const client = useQueryClient()
  useEffect(() => {
    const check = (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) client.invalidateQueries({ queryKey: pairingKeys.access })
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
