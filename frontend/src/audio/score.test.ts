import { describe, expect, it } from 'vitest'
import { type Bar, barSeconds, composer, type Mood, moodOf, pitch, seeded, type Sky, skyOf, STYLES, voicing } from './score'

const MOODS: Mood[] = ['morning', 'afternoon', 'dusk', 'night']

const listen = (mood: Mood, sky: Sky, seed: number, seconds = 120) => {
  const phrase = composer(STYLES[mood], sky, seeded(seed))
  const phrases: Bar[][] = []
  while (phrases.length * 4 * barSeconds(STYLES[mood]) < seconds) phrases.push(phrase())
  return phrases
}

describe('music score', () => {
  it.each(MOODS)('two minutes of %s never play the same phrase twice in a row', (mood) => {
    for (const sky of ['clear', 'rain', 'snow', 'storm'] as const)
      for (let seed = 1; seed <= 20; seed++) {
        const phrases = listen(mood, sky, seed).map((bars) => JSON.stringify(bars))
        phrases.slice(1).forEach((phrase, i) => expect(phrase).not.toBe(phrases[i]))
      }
  })

  it('varies over two minutes rather than cycling a few phrases', () => {
    for (const mood of MOODS) {
      const phrases = listen(mood, 'clear', 7).map((bars) => JSON.stringify(bars))
      expect(new Set(phrases).size).toBe(phrases.length)
    }
  })

  it('a storm leaves only the pad and the low notes; rain thins the melody', () => {
    const notes = (sky: Sky) =>
      listen('morning', sky, 3, 600)
        .flat()
        .reduce((sum, bar) => sum + bar.melody.length, 0)
    expect(notes('storm')).toBe(0)
    expect(notes('rain')).toBeLessThan(notes('clear') * 0.7)
  })

  it('morning is quicker and busier than afternoon, dusk and night in turn', () => {
    const busy = (mood: Mood) =>
      listen(mood, 'clear', 11, 600)
        .flat()
        .reduce((sum, bar) => sum + bar.melody.length, 0) /
      (600 / barSeconds(STYLES[mood]))
    const tempos = MOODS.map((mood) => STYLES[mood].bpm)
    expect(tempos).toEqual([...tempos].sort((a, b) => b - a))
    expect(busy('morning')).toBeGreaterThan(busy('afternoon'))
    expect(busy('afternoon')).toBeGreaterThan(busy('dusk'))
    expect(busy('dusk')).toBeGreaterThan(busy('night'))
  })

  it('dusk chords carry a seventh', () => {
    expect(voicing(STYLES.dusk, 0, 66).map((note) => note % 12)).toEqual([3, 7, 10, 2])
  })

  it('folds each chord into one octave around its centre, in key', () => {
    for (const mood of MOODS) {
      const style = STYLES[mood]
      const inKey = new Set(style.scale.map((step) => (style.tonic + step) % 12))
      for (let chord = 0; chord < 7; chord++)
        voicing(style, chord, 60).forEach((note) => {
          expect(Math.abs(note - 60)).toBeLessThanOrEqual(6)
          expect(inKey.has(note % 12)).toBe(true)
        })
    }
    expect(pitch(STYLES.night, -7)).toBe(45)
  })

  it('takes the mood from the day phase and the hour, and the sky from the weather', () => {
    expect(moodOf('day', 9)).toBe('morning')
    expect(moodOf('day', 15)).toBe('afternoon')
    expect(moodOf('dusk', 19)).toBe('dusk')
    expect(moodOf('night', 2)).toBe('night')
    expect(skyOf('drizzle')).toBe('rain')
    expect(skyOf('heavy_rain')).toBe('rain')
    expect(skyOf('storm')).toBe('storm')
    expect(skyOf('snow')).toBe('snow')
    expect(skyOf('partly_cloudy')).toBe('clear')
  })
})
