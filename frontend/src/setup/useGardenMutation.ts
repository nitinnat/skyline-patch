import { useMutation, useQueryClient } from '@tanstack/react-query'
import { invalidateGarden } from '../api/queries'

export function useGardenMutation<Result, Variables = void>(mutationFn: (variables: Variables) => Promise<Result>) {
  const client = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => invalidateGarden(client) })
}
