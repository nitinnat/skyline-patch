import { useEffect, useState } from 'react'
import type { Crop } from '../api/types'

// A crop drawn as the farm draws it, grown and in flower or fruit, kept as one picture a crop: a disc of its fruit or
// leaf colour until the picture is ready, or where nothing can draw it.
export function CropMark({ crop, className }: { crop: Pick<Crop, 'name' | 'model' | 'form' | 'look'>; className: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const key = JSON.stringify([crop.model, crop.form, crop.look])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the props are new objects each render, so `key` compares them by value
  useEffect(() => {
    let gone = false
    import('../components/plantThumbs')
      .then(({ plantThumb }) => plantThumb([{ ...crop, stage: 'blooming' }], null))
      .then((url) => gone || setUrl(url), () => gone || setUrl(null))
    return () => {
      gone = true
    }
  }, [key])
  return url ? (
    <img
      data-crop={crop.name}
      src={url}
      alt=""
      draggable={false}
      className={`pointer-events-none object-contain drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)] ${className}`}
    />
  ) : (
    <span data-crop={crop.name} aria-hidden className={`pointer-events-none grid place-items-center ${className}`}>
      <span className="aspect-square w-1/2 rounded-full shadow-[inset_0_-1px_0_rgb(0_0_0/0.25)]" style={{ background: crop.look.fruit_color ?? crop.look.leaf_color }} />
    </span>
  )
}
