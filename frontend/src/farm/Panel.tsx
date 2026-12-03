import type { ReactNode } from 'react'
import { Button } from '../components/ui'

export function Panel({ label, onClose, children }: { label: string; onClose?: () => void; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className={
        'pointer-events-auto grid max-h-full w-full max-w-xl gap-3 overflow-y-auto rounded-xl border-2 border-wood ' +
        'bg-paper p-3 shadow-lg'
      }
    >
      {onClose && (
        <header className="flex items-center justify-between gap-4">
          <h3 className="text-lg font-semibold">{label}</h3>
          <Button onClick={onClose}>Close</Button>
        </header>
      )}
      {children}
    </section>
  )
}
