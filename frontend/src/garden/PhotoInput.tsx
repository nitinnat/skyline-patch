import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory } from '../api/queries'
import { CameraIcon, CheckIcon } from '../components/icons'
import { ErrorText } from '../components/ui'

export function PhotoInput({
  potId,
  logId,
  hasPhoto,
  photo,
}: {
  potId: number
  logId: number | undefined
  hasPhoto: boolean | undefined
  photo?: string | null
}) {
  const client = useQueryClient()
  const [preview, setPreview] = useState<string>()
  const upload = useMutation({
    mutationFn: (chosen: { logId: number; file: File }) => api.uploadPhoto(chosen.logId, chosen.file),
    onSuccess: () => invalidateHistory(client, potId),
  })
  const taken = hasPhoto || upload.isSuccess
  const shown = preview ?? photo
  const disabled = !logId || taken || upload.isPending
  return (
    <div className="contents">
      <label
        className={
          'pressable relative order-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full bg-cream py-1 pr-4 ' +
          'pl-1 text-sm font-bold text-ink shadow-chip ring-1 ring-line has-disabled:cursor-default ' +
          'has-focus-visible:outline-3 has-focus-visible:outline-coin ' +
          (shown ? '' : 'has-disabled:opacity-55')
        }
      >
        <span className="relative grid size-9 place-items-center overflow-hidden rounded-full bg-leaf-soft text-leaf-deep">
          {shown ? (
            <img src={shown} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <CameraIcon size={20} />
          )}
        </span>
        {upload.isSuccess ? (
          <span className="flex items-center gap-1 text-leaf-deep">
            <CheckIcon size={16} /> Photo saved
          </span>
        ) : taken ? (
          'Photo added'
        ) : upload.isPending ? (
          'Saving...'
        ) : (
          'Add photo'
        )}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Add photo"
          className="sr-only"
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (!logId || !file) return
            setPreview(URL.createObjectURL(file))
            upload.mutate({ logId, file })
          }}
        />
      </label>
      <p className="order-4 col-span-2 px-1 pt-2 text-xs text-ink-soft">
        {!logId
          ? 'Log something first, then add a photo of it.'
          : taken
            ? 'This entry already has a photo. Log something new to add another.'
            : 'Goes with the latest entry in the history below.'}
      </p>
      <div className="order-5 col-span-2 empty:hidden">
        <ErrorText error={upload.error} />
      </div>
    </div>
  )
}
