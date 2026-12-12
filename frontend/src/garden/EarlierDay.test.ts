import { expect, test } from 'vitest'
import { earlierDays } from './EarlierDay'

test('the earlier days run back six days from the garden day, across a month', () => {
  expect(earlierDays('2026-03-03')).toEqual(['2026-03-02', '2026-03-01', '2026-02-28', '2026-02-27', '2026-02-26', '2026-02-25'])
})
