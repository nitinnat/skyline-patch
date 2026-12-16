import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../api/client'
import { keys, useBroods } from '../api/queries'
import { BROODS } from '../world/broods'
import { bridge } from './bridge'

// The broods on his plants: a butterfly that settles to lay on a plant without its brood leaves eggs there.
export function useBroodKeeper() {
  const broods = useBroods().data
  const client = useQueryClient()
  const { mutate } = useMutation({
    mutationFn: ({ key, plantId }: { key: string; plantId: number }) => api.layBrood(key, plantId),
    onSuccess: (list) => client.setQueryData(keys.broods, list),
  })
  useEffect(
    () =>
      bridge.on('visitor-laid', ({ key, plantId }) => {
        const held = broods?.some(({ kind, plant_id, phase }) => kind === key && plant_id === plantId && phase !== 'emerged')
        if (broods && !held && BROODS.includes(key)) mutate({ key, plantId })
      }),
    [broods, mutate],
  )
  return broods
}
