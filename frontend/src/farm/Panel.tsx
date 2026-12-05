import { type ReactNode, useEffect } from 'react'
import { CloseIcon } from '../components/icons'
import { IconButton } from '../components/ui'

export function Panel({
  label,
  icon,
  onClose,
  children,
}: {
  label: string
  icon?: ReactNode
  onClose?: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!onClose) return
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  return (
    <section
      aria-label={label}
      className={
        'glass pointer-events-auto grid max-h-[min(30rem,48dvh)] w-full max-w-xl content-start gap-3 overflow-y-auto ' +
        'overscroll-contain rounded-panel p-4 animate-[card-in_320ms_var(--ease-out)_both] motion-reduce:animate-none'
      }
    >
      {onClose && (
        <header className="sticky -top-4 z-10 -mx-4 -mt-4 flex items-center gap-3 rounded-t-panel bg-cream/95 px-4 pt-4 pb-2 backdrop-blur-md">
          {icon && (
            <span className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-white/70 text-wood">
              {icon}
            </span>
          )}
          <h3 className="flex-1 text-xl font-semibold">{label}</h3>
          <IconButton label="Close" look="ghost" onClick={onClose}>
            <CloseIcon size={20} />
          </IconButton>
        </header>
      )}
      {children}
    </section>
  )
}
