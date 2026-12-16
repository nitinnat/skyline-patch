import * as THREE from 'three'

// Where every model file is asked for, by its path under the app's base, kept apart so tests answer without a network.
export const modelFiles = {
  fetch: (path: string) => fetch(new URL(`${import.meta.env.BASE_URL}${path}`, location.href)),
}

// The decoder for the images the models carry, kept apart so tests can stand in for the browser's image decoding.
export const textureDecoder = {
  async decode(image: Blob): Promise<THREE.Texture> {
    return new THREE.Texture(await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  },
}
