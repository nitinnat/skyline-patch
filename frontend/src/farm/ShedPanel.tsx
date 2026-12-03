import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { Button, ErrorText } from '../components/ui'
import { Sprite } from '../sprites/Sprite'
import { type Owned, owned } from './grid'
import { Panel } from './Panel'

export function ShedPanel({
  farm,
  onPlace,
  onClose,
}: {
  farm: FarmOut
  onPlace: (chosen: Owned) => void
  onClose: () => void
}) {
  const client = useQueryClient()
  const store = useMutation({
    mutationFn: api.storeDecoration,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.farm }),
  })
  const items = owned(farm)
  return (
    <Panel label="Shed" onClose={onClose}>
      {items.length ? (
        <ul className="grid gap-2">
          {items.map((entry) => (
            <li key={entry.decoration.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Sprite name={entry.item.sprite} scale={2} />
              <span className="flex-1 font-semibold">{entry.item.name}</span>
              {entry.decoration.x === null ? (
                <Button
                  look="primary"
                  aria-label={`Place ${entry.item.name}`}
                  disabled={store.isPending}
                  onClick={() => onPlace(entry)}
                >
                  Place
                </Button>
              ) : (
                <>
                  <Button
                    aria-label={`Move ${entry.item.name}`}
                    disabled={store.isPending}
                    onClick={() => onPlace(entry)}
                  >
                    Move
                  </Button>
                  <Button
                    aria-label={`Put away ${entry.item.name}`}
                    disabled={store.isPending}
                    onClick={() => store.mutate(entry.decoration.id)}
                  >
                    Put away
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Your shed is empty. The shop sells decorations.</p>
      )}
      <ErrorText error={store.error} />
    </Panel>
  )
}
