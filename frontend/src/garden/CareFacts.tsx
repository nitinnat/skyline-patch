import { useId, useState } from 'react'
import type { TodayPlant } from '../api/types'
import { ChevronIcon } from '../components/icons'
import { Button } from '../components/ui'
import { count, LIGHT_LABELS } from '../labels'

export function sourceNames(urls: string[]) {
  const hosts = urls.map((url) => new URL(url).hostname.replace(/^www\./, ''))
  return hosts.map((host, i) => {
    const nth = hosts.slice(0, i + 1).filter((other) => other === host).length
    return nth > 1 ? `${host} ${nth}` : host
  })
}

export function CareFacts({ plant, title }: { plant: TodayPlant; title: string }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const names = sourceNames(plant.sources)
  return (
    <div className="grid">
      <Button
        look="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={panel}
        className="-ml-3 justify-self-start"
        onClick={() => setOpen(!open)}
      >
        {title}
        <ChevronIcon
          size={16}
          className={'transition-transform duration-200 ease-(--ease-out) motion-reduce:transition-none ' + (open ? '-rotate-90' : 'rotate-90')}
        />
      </Button>
      <div
        id={panel}
        className={
          'grid transition-[grid-template-rows,opacity] duration-300 ease-(--ease-out) motion-reduce:transition-none ' +
          (open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')
        }
        inert={!open}
      >
        <div className="overflow-hidden">
          <ul aria-label={title} className="grid gap-1 rounded-card bg-cream px-3.5 py-3 text-[0.8125rem] text-ink-soft ring-1 ring-line">
            {plant.scientific_name && <li className="font-semibold text-ink italic">{plant.scientific_name}</li>}
            <li>
              Water about every {plant.water_interval_days === 1 ? 'day' : count(plant.water_interval_days, 'day')} in mild weather
            </li>
            <li>
              Shelter below {plant.min_temp_f}°F, above {plant.max_temp_f}°F, in gusts over {plant.max_wind_mph} mph
            </li>
            {plant.light && <li>{LIGHT_LABELS[plant.light]}</li>}
            {plant.notes && <li>{plant.notes}</li>}
            {names.length > 0 && (
              <li className="pt-1 text-xs">
                Sources:{' '}
                {names.map((name, i) => (
                  <span key={plant.sources[i]}>
                    {i > 0 && ', '}
                    <a
                      href={plant.sources[i]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-leaf-deep underline underline-offset-2"
                    >
                      {name}
                    </a>
                  </span>
                ))}
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  )
}
