// A meadow's wildflowers as they lie in the press, in a 100-unit square: a grass blade and three stems of small
// five-petalled flowers.
export const GRASS = 'M46 94 C44 72 36 60 22 50'
export const SPRIGS = [
  { stem: 'M50 92 C48 70 40 52 30 34', heads: [[30, 34, '#b7799f'], [38, 50, '#c995b7']], leaf: [42, 66, -30] },
  { stem: 'M52 92 C54 68 60 46 70 28', heads: [[70, 28, '#d7b44f'], [62, 44, '#e2c56f']], leaf: [58, 62, 35] },
  { stem: 'M51 92 C51 72 50 56 51 40', heads: [[51, 40, '#8f80b8']], leaf: [51, 70, 0] },
] as const
export const PETALS = [0, 72, 144, 216, 288]
