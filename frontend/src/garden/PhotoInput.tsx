import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory, keys } from '../api/queries'
import { CameraIcon, CheckIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'

// A photo from a plant's journal names that plant; one from the pot sheet belongs to the pot.
export function PhotoInput({ potId, plantId }: { potId: number; plantId?: number }) {
  const client = useQueryClient()
  const [preview, setPreview] = useState<string>()
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])
  const where = plantId === undefined ? 'the history below' : 'this journal'
  const upload = useMutation({
    mutationFn: (file: File) => (plantId === undefined ? api.addPotPhoto(potId, file) : api.addPlantPhoto(plantId, file)),
    onSuccess: () => {
      play('pick')
      return Promise.all([
        invalidateHistory(client, potId),
        plantId !== undefined && client.invalidateQueries({ queryKey: keys.journal(plantId) }),
      ])
    },
    onError: () => {
      play('deny')
      setPreview(undefined)
    },
  })
  return (
    <div className="contents">
      <label
        className={
          'pressable relative order-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 overflow-hidden ' +
          'rounded-full bg-cream py-1 pr-4 pl-1 text-sm font-bold text-ink shadow-chip ring-1 ring-line ' +
          'has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:outline-3 has-focus-visible:outline-coin'
        }
      >
        <span className="relative grid size-9 place-items-center overflow-hidden rounded-full bg-leaf-soft text-leaf-deep">
          {preview ? (
            <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <CameraIcon size={20} />
          )}
        </span>
        {upload.isPending ? (
          'Saving...'
        ) : upload.isSuccess ? (
          <span className="flex items-center gap-1 text-leaf-deep">
            <CheckIcon size={16} /> Photo saved
          </span>
        ) : (
          'Add photo'
        )}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Add photo"
          className="sr-only"
          disabled={upload.isPending}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setPreview(URL.createObjectURL(file))
            upload.mutate(file)
          }}
        />
      </label>
      <p className="order-4 col-span-2 px-1 pt-2 text-xs text-ink-soft">
        {upload.isSuccess ? `Saved to ${where}. Add another any time.` : `Goes into ${where}.`}
      </p>
      <div className="order-5 col-span-2 empty:hidden">
        <ErrorText error={upload.error} />
      </div>
    </div>
  )
}
