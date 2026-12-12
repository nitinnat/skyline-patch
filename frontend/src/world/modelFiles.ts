// Where every model file is asked for, by its path under the app's base, kept apart so tests answer without a network.
export const modelFiles = {
  fetch: (path: string) => fetch(new URL(`${import.meta.env.BASE_URL}${path}`, location.href)),
}
