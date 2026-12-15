import { ErrorText } from '../components/ui'

// What the laptop's own address shows a browser that has not been opened with bin/open-game. Reaching the address
// is not enough for the laptop's rights, since other software on the laptop can reach it too.
export function LaptopScreen({ error }: { error: Error | null }) {
  return (
    <section
      aria-label="Open the game on this laptop"
      className="grid w-full max-w-sm gap-5 rounded-panel bg-cream p-6 text-left shadow-card ring-1 ring-line"
    >
      <div className="grid gap-1.5">
        <h1 className="text-[1.75rem] leading-tight font-semibold">Open the game on this laptop</h1>
        <p className="text-ink-soft">In a terminal, go to the game's folder and run:</p>
      </div>
      <code className="rounded-[1rem] bg-paper px-4 py-3 text-lg font-semibold text-ink ring-1 ring-line select-all">
        bin/open-game
      </code>
      <ErrorText error={error} />
      <p className="text-sm text-ink-soft">
        It opens the game in your browser, and this browser stays signed in from then on. You do this once for each
        browser. The address alone opens nothing, so nothing else on this laptop can get into your garden.
      </p>
    </section>
  )
}
