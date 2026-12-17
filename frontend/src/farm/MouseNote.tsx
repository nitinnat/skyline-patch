import { useAnimals } from '../api/queries'
import { PawIcon } from '../components/icons'

// The farm's note of the morning after a cat caught a mouse at the shed.
export function MouseNote() {
  if (!useAnimals().data?.mice.nights[0]?.caught) return null
  return (
    <p className="flex items-center gap-2.5 rounded-card bg-[#f0eadb] px-3.5 py-2.5 text-[0.9375rem] leading-snug ring-1 ring-line animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none">
      <PawIcon size={18} className="shrink-0 text-leaf-deep" />
      The cat caught a mouse by the shed last night.
    </p>
  )
}
