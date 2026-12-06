import { useEffect, useState } from 'react'
import { ArmchairIcon, DecorationIcon } from '../components/icons'

// The piece itself, a piece of furniture or a garden decoration, drawn from its model on a warm card.
export function PieceThumb({
  item,
  kind = 'furniture',
  className = 'h-20 w-full',
}: {
  item: string
  kind?: 'furniture' | 'decoration'
  className?: string
}) {
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    let gone = false
    import('./pieceThumbs').then(
      ({ pieceThumb, decorationThumb }) => gone || setUrl((kind === 'decoration' ? decorationThumb : pieceThumb)(item)),
      () => gone || setUrl(null),
    )
    return () => {
      gone = true
    }
  }, [item, kind])
  return (
    <div
      aria-hidden
      className={`relative shrink-0 overflow-hidden rounded-[0.9rem] bg-radial-[at_50%_40%] from-[#fbf0d9] to-[#e6cfa2] ${className}`}
    >
      {url ? (
        <>
          <span data-shadow aria-hidden className="absolute inset-x-[28%] bottom-[10%] h-[8%] rounded-full bg-ink/25 blur-[2px]" />
          <img src={url} alt="" className="absolute inset-0 size-full object-contain transition-opacity duration-300 starting:opacity-0" />
        </>
      ) : (
        <span className={`absolute inset-0 grid place-items-center text-ink-soft ${url === undefined ? 'opacity-40' : ''}`}>
          {kind === 'decoration' ? <DecorationIcon item={item} size={30} /> : <ArmchairIcon size={30} />}
        </span>
      )}
    </div>
  )
}
