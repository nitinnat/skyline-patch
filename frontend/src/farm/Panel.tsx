import type { ReactNode } from 'react'

export function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className={
        'glass pointer-events-auto grid w-full max-w-xl content-start gap-3 rounded-panel p-4 ' +
        'animate-[card-in_320ms_var(--ease-out)_both] motion-reduce:animate-none'
      }
    >
      {children}
    </section>
  )
}
