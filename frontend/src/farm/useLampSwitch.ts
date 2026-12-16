import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { buzz, play } from '../components/sound'
import { bridge } from './bridge'

// A lamp he switches goes dark or lights at once, and goes back if the switch is refused.
export function useLampSwitch(fail: (message: string) => void) {
  const client = useQueryClient()
  const show = (id: number, lit: boolean) =>
    client.setQueryData<FarmOut>(keys.farm, (farm) =>
      farm && { ...farm, decorations: farm.decorations.map((piece) => (piece.id === id ? { ...piece, lit } : piece)) },
    )
  const { mutate } = useMutation({
    mutationFn: ({ id, lit }: { id: number; lit: boolean }) => api.switchLamp(id, lit),
    onMutate: ({ id, lit }) => {
      show(id, lit)
      play('toggle')
      buzz(10)
    },
    onError: (error, { id, lit }) => {
      show(id, !lit)
      fail(error.message)
    },
  })
  useEffect(() => bridge.on('switch-lamp', mutate), [mutate])
}
