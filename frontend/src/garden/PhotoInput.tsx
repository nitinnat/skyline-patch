import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory, keys } from '../api/queries'
import { CameraIcon, CheckIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'

function usePhoto(potId: number, plantId?: number) {
  const client = useQueryClient()
  const [preview, setPreview] = useState<string>()
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])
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
  const choose = (file: File) => {
    setPreview(URL.createObjectURL(file))
    upload.mutate(file)
  }
  return { upload, preview, choose }
}

// On a phone the picker opens the camera; on a laptop it picks a file.
function Pick({
  photo: { upload, preview, choose },
  className,
  icon,
  label = 'Add photo',
}: {
  photo: ReturnType<typeof usePhoto>
  className: string
  icon: { box: string; size: number }
  label?: string
}) {
  return (
    <label
      className={
        `pressable relative flex cursor-pointer items-center gap-2 overflow-hidden rounded-full font-bold ${className} ` +
        'has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:outline-3 has-focus-visible:outline-coin'
      }
    >
      <span className={`relative grid place-items-center overflow-hidden rounded-full ${icon.box}`}>
        {preview ? (
          <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <CameraIcon size={icon.size} />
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
        aria-label={label}
        className="sr-only"
        disabled={upload.isPending}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) choose(file)
        }}
      />
    </label>
  )
}

// A photo from a plant's journal names that plant; one from the pot sheet belongs to the pot.
export function PhotoInput({ potId, plantId }: { potId: number; plantId?: number }) {
  const photo = usePhoto(potId, plantId)
  const where = plantId === undefined ? 'the history below' : 'this journal'
  return (
    <div className="contents">
      <Pick
        photo={photo}
        className="order-2 min-h-11 justify-center bg-cream py-1 pr-4 pl-1 text-sm text-ink shadow-chip ring-1 ring-line"
        icon={{ box: 'size-9 bg-leaf-soft text-leaf-deep', size: 20 }}
      />
      <p className="order-4 col-span-2 px-1 pt-2 text-xs text-ink-soft">
        {photo.upload.isSuccess ? `Saved to ${where}. Add another any time.` : `Goes into ${where}.`}
      </p>
      <div className="order-5 col-span-2 empty:hidden">
        <ErrorText error={photo.upload.error} />
      </div>
    </div>
  )
}

// A quiet camera chip for the moment he is already looking at one plant: it saves to the plant's journal and answers
// nothing, so skipping it changes nothing.
export function PlantPhoto({ potId, plantId, name, line }: { potId: number; plantId: number; name: string; line?: string }) {
  const photo = usePhoto(potId, plantId)
  return (
    <div className="grid justify-items-start gap-1.5">
      {line && <p className="text-sm text-ink-soft">{line}</p>}
      <Pick
        photo={photo}
        className="min-h-10 bg-ink/[0.05] py-1 pr-3.5 pl-1 text-sm [@media(hover:hover)]:hover:bg-ink/[0.09]"
        icon={{ box: 'size-8 bg-leaf-soft text-leaf-deep', size: 18 }}
        label={`Add a photo of the ${name}`}
      />
      <ErrorText error={photo.upload.error} />
    </div>
  )
}
