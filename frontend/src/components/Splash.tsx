import type { ReactNode } from 'react'

export function Splash({ className = 'min-h-dvh', children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`grid place-content-center justify-items-center gap-4 bg-linear-to-b from-[#bfe0f2] via-[#d8ecd2] to-[#9cc58f] p-6 text-center ${className}`}
    >
      {children}
    </div>
  )
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="size-12 animate-spin rounded-full border-4 border-white/60 border-t-leaf motion-reduce:animate-none"
    />
  )
}
