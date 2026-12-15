import { describe, expect, it } from 'vitest'
import { layout } from './lettering'

const marks = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), ({ segment }) => segment)

// Every letter, accented letter or emoji as wide as half the font's size.
function measuring() {
  const context = {
    font: '600 10px serif',
    measureText: (text: string) => ({ width: (marks(text).length * Number(/(\d+)px/.exec(context.font)?.[1])) / 2 }),
  }
  return context
}

const ROOM = 360
const TALL = 100
const laid = (text: string) => layout(measuring(), text, ROOM, TALL)
const fits = ({ lines, size }: ReturnType<typeof laid>) => lines.every((line) => (marks(line).length * size) / 2 <= ROOM)

// Each line is made of whole letters of the name, perhaps ending in an ellipsis.
function wholeLetters(text: string, lines: string[]) {
  const name = marks(text)
  return lines.every((line) => {
    const own = marks(line.replace(/…$/, ''))
    return !/\p{Cs}/u.test(line) && own.every((mark) => name.includes(mark))
  })
}

describe('layout', () => {
  it('keeps a short name on one line', () => {
    expect(laid('Mint').lines).toEqual(['Mint'])
  })

  it('breaks a name with emoji only at a space', () => {
    const text = '🌿🌿🌿🌿🌿🌿 Herbs along the kitchen windowsill'
    const laidOut = laid(text)
    expect(laidOut.lines).toEqual(['🌿🌿🌿🌿🌿🌿 Herbs along', 'the kitchen windowsill'])
    expect(fits(laidOut)).toBe(true)
  })

  it('never cuts into a joined emoji or a combining accent when it clips', () => {
    for (const text of [
      `${'👩‍🌾🧑🏽‍🌾 '.repeat(20)}end`,
      `Café ${'Résumé '.repeat(12)}`,
      '🌻'.repeat(80),
    ]) {
      const laidOut = laid(text)
      expect(laidOut.lines).toHaveLength(2)
      expect(laidOut.lines[1].endsWith('…')).toBe(true)
      expect(wholeLetters(text, laidOut.lines)).toBe(true)
      expect(fits(laidOut)).toBe(true)
    }
  })

  it('fills the first line with whole words and clips only the second', () => {
    const text = 'The big kitchen deck by the old maple tree and the long hedge on the far side'
    const { lines } = laid(text)
    expect(lines[0].endsWith('…')).toBe(false)
    expect(text.startsWith(`${lines[0]} `)).toBe(true)
    expect(text.startsWith(`${lines[0]} ${lines[1].replace(/…$/, '')}`)).toBe(true)
    expect(lines[1].endsWith('…')).toBe(true)
  })

  it('breaks a name with no spaces between letters when it is wider than a line', () => {
    const text = 'Kräutergartenfensterbankbalkongeländerecke'.repeat(2)
    const laidOut = laid(text)
    expect(laidOut.lines[0].length).toBeGreaterThan(0)
    expect(text.startsWith(laidOut.lines[0])).toBe(true)
    expect(laidOut.lines[1].endsWith('…')).toBe(true)
    expect(fits(laidOut)).toBe(true)
  })
})
