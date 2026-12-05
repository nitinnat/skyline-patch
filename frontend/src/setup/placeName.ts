const keyFor = (latitude: number, longitude: number) => `garden.place:${latitude.toFixed(2)},${longitude.toFixed(2)}`

export function rememberPlace(latitude: number, longitude: number, name: string) {
  try {
    window.localStorage.setItem(keyFor(latitude, longitude), name)
  } catch {
    // Without storage the coordinates are shown instead.
  }
}

export function placeName(latitude: number, longitude: number) {
  try {
    return window.localStorage.getItem(keyFor(latitude, longitude))
  } catch {
    return null
  }
}
