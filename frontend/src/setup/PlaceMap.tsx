// A drawn map, not a real one: the coordinates only turn the pattern, so each place looks a little different.
export function PlaceMap({ latitude, longitude, finding }: { latitude: number; longitude: number; finding: boolean }) {
  const turn = (((latitude * 37 + longitude * 53) % 360) + 360) % 360
  return (
    <div aria-hidden className="relative size-22 shrink-0 overflow-hidden rounded-[0.9rem] ring-1 ring-line">
      <svg
        viewBox="0 0 96 96"
        className={`size-full transition-opacity duration-300 ${finding ? 'opacity-55 grayscale-[0.6]' : ''}`}
      >
        <rect width="96" height="96" fill="#dcebd2" />
        <g transform={`rotate(${turn} 48 48)`}>
          <rect x="-20" y="-14" width="44" height="34" rx="6" fill="#cfe4c1" />
          <rect x="60" y="-8" width="50" height="40" rx="6" fill="#e9f2df" />
          <rect x="-16" y="62" width="40" height="46" rx="6" fill="#e9f2df" />
          <rect x="58" y="60" width="56" height="44" rx="6" fill="#cfe4c1" />
          <path d="M-24 30 C 12 18, 30 54, 58 44 S 98 20, 124 34" fill="none" stroke="#b6d9f0" strokeWidth="7" />
          <path d="M-24 70 L124 54" stroke="#fffbf3" strokeWidth="3.5" />
          <path d="M44 -24 L54 124" stroke="#fffbf3" strokeWidth="3.5" />
          <path d="M-24 92 C 20 84, 40 100, 124 86" fill="none" stroke="#fffbf3" strokeWidth="2" opacity="0.8" />
        </g>
      </svg>
      <span
        className={
          'absolute top-1/2 left-1/2 -mt-1 -ml-2.5 h-2 w-5 rounded-[50%] bg-ink/25 ' +
          (finding ? 'animate-[pin-shadow_900ms_var(--ease-in-out)_infinite] motion-reduce:animate-none' : '')
        }
      />
      {!finding && (
        <span className="absolute top-1/2 left-1/2 -mt-4 -ml-4 size-8 animate-[ring-pulse_900ms_var(--ease-out)_200ms_both] rounded-full border-2 border-berry/60 motion-reduce:hidden" />
      )}
      <svg
        viewBox="0 0 24 30"
        className={
          'absolute top-1/2 left-1/2 -mt-[29px] -ml-3 h-7.5 w-6 drop-shadow-[0_2px_2px_rgb(47_37_32/0.25)] ' +
          (finding
            ? 'animate-[pin-bob_900ms_var(--ease-in-out)_infinite] '
            : 'animate-[pin-drop_420ms_var(--ease-spring)_both] ') +
          'motion-reduce:animate-none'
        }
      >
        <path d="M12 29s-10-8.6-10-16.5a10 10 0 0 1 20 0C22 20.4 12 29 12 29z" fill="#b0453a" />
        <circle cx="12" cy="12.5" r="3.8" fill="#fffbf3" />
      </svg>
    </div>
  )
}
