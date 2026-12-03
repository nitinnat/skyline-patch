import { useEffect, useState } from 'react'

const SHOWN_MS = 4000

export function useToast() {
  const [toast, setToast] = useState<{ message: string }>()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [toast])
  return {
    show: (message: string) => setToast({ message }),
    toast: toast && (
      <p
        role="status"
        className={
          'pointer-events-none fixed inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 mx-auto max-w-md ' +
          'rounded-md bg-ink px-4 py-3 text-center font-semibold text-paper shadow-lg'
        }
      >
        {toast.message}
      </p>
    ),
  }
}
