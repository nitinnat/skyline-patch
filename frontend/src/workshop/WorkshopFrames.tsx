import { useEffect } from 'react'
import { useWorkshop } from '../api/queries'
import { setFrames } from './framePictures'

// Hands the frames he has made to the rooms that hang them.
export function WorkshopFrames() {
  const { data } = useWorkshop()
  useEffect(() => {
    if (data) setFrames(data.frames)
  }, [data])
  return null
}
