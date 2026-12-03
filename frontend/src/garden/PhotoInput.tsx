import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateHistory } from '../api/queries'
import { ErrorText } from '../components/ui'

export function PhotoInput({ potId, logId }: { potId: number; logId: number | undefined }) {
  const client = useQueryClient()
  const upload = useMutation({
    mutationFn: (photo: { logId: number; file: File }) => api.uploadPhoto(photo.logId, photo.file),
    onSuccess: () => invalidateHistory(client, potId),
  })
  return (
    <div className="grid gap-1">
      <label className="grid gap-1 text-sm font-semibold">
        Add photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className={
            'text-base font-normal disabled:opacity-50 file:mr-3 file:min-h-11 file:rounded-md file:border-2 ' +
            'file:border-wood file:bg-paper file:px-4 file:font-semibold file:text-wood'
          }
          disabled={!logId || upload.isPending}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (logId && file) upload.mutate({ logId, file })
          }}
        />
      </label>
      <p className="text-sm">
        {logId ? 'Goes with the latest entry in the history below.' : 'Log something first, then add a photo of it.'}
      </p>
      {upload.isSuccess && <p className="text-sm font-semibold text-leaf">Photo saved.</p>}
      <ErrorText error={upload.error} />
    </div>
  )
}
