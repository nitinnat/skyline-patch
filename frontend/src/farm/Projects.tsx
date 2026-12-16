import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, keys, useProjects } from '../api/queries'
import type { ClaimOut, Project } from '../api/types'
import { CheckIcon, CoinIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { onDay } from '../garden/Journal'
import { GardenYear } from './GardenYear'

type State = 'going' | 'ready' | 'done' | 'resting'

// A seasonal project between its seasons rests: it fails nothing and comes back with its season.
export const stateOf = ({ claimed, complete, in_season }: Project): State =>
  claimed ? 'done' : complete ? 'ready' : in_season ? 'going' : 'resting'

export const readyToClaim = (project: Project) => stateOf(project) === 'ready'

const resting = (project: Project) => Number(stateOf(project) === 'resting')

export function ProjectCard({
  project,
  claiming = false,
  onClaim,
}: {
  project: Project
  claiming?: boolean
  onClaim: (from: HTMLElement) => void
}) {
  const state = stateOf(project)
  return (
    <li
      aria-label={project.name}
      data-state={state}
      className={
        'grid gap-2.5 rounded-card p-3.5 shadow-chip ' +
        (state === 'ready'
          ? 'bg-cream ring-2 ring-coin shadow-[0_0_0_3px_rgb(244_189_63/0.25)]'
          : state === 'done'
            ? 'bg-leaf-soft/60 ring-1 ring-leaf/20'
            : 'bg-cream/90 ring-1 ring-line')
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-display text-lg leading-tight font-semibold">{project.name}</h3>
          <p className="text-sm text-pretty text-ink-soft">{project.blurb}</p>
        </div>
        {state === 'done' && project.claimed_on ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-leaf px-2.5 py-1 text-xs font-extrabold text-cream">
            <CheckIcon size={13} strokeWidth={2.6} />
            Done {onDay(project.claimed_on, { month: 'short', day: 'numeric' })}
          </span>
        ) : (
          <span
            className={
              'tabular inline-flex shrink-0 items-center gap-1 rounded-full py-1 pr-2.5 pl-1 text-sm font-extrabold ' +
              (state === 'resting' ? 'bg-ink/[0.06] text-ink-soft' : 'bg-coin-soft text-[#7a5408] ring-1 ring-coin/40')
            }
          >
            <CoinIcon size={18} />
            {project.purse}
          </span>
        )}
      </div>
      {state === 'resting' && project.season ? (
        <p className="text-sm font-bold text-ink-soft">Comes back next {project.season}</p>
      ) : (
        <ul className="grid gap-2">
          {project.steps.map(({ label, have, need }) => (
            <li key={label} className="grid gap-1">
              <span className="flex justify-between gap-2 text-xs font-extrabold text-ink-soft">
                <span>{label}</span>
                <span className="tabular">
                  {have} of {need}
                </span>
              </span>
              <span
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={need}
                aria-valuenow={have}
                className="h-1.5 overflow-hidden rounded-full bg-ink/[0.07]"
              >
                <span
                  className={`block h-full origin-left rounded-full ${have === need ? 'bg-leaf' : 'bg-leaf/60'}`}
                  style={{ transform: `scaleX(${have / need})` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {state === 'ready' && (
        <Button
          look="coin"
          aria-label={`Claim ${project.purse} coins`}
          className="justify-self-start"
          disabled={claiming}
          onClick={(event) => onClaim(event.currentTarget)}
        >
          Claim
          <span className="tabular inline-flex items-center gap-1">
            <CoinIcon size={18} />
            {project.purse}
          </span>
        </Button>
      )}
    </li>
  )
}

// What the garden is working towards: each project moves with what really happens, and is claimed once it is done.
export function ProjectsPage({ onClaimed }: { onClaimed: (paid: ClaimOut, from: HTMLElement) => void }) {
  const projects = useProjects()
  const client = useQueryClient()
  const claim = useMutation({
    mutationFn: ({ key }: { key: string; from: HTMLElement }) => api.claimProject(key),
    onSuccess: (paid, { from }) => {
      client.setQueryData<Project[]>(keys.projects, (listed) =>
        listed?.map((project) => (project.key === paid.project.key ? paid.project : project)),
      )
      void invalidateCoinsAndQuests(client)
      onClaimed(paid, from)
    },
    onError: () => play('deny'),
  })
  return (
    <div className="grid gap-3">
      <p className="text-sm font-semibold text-ink-soft">
        Goals your garden reaches as it grows. Each one moves with what really happens, with no hurry.
      </p>
      <ErrorText error={projects.error ?? claim.error} />
      <GardenYear />
      <ul className="grid gap-2.5">
        {[...(projects.data ?? [])].sort((a, b) => resting(a) - resting(b)).map((project) => (
          <ProjectCard
            key={project.key}
            project={project}
            claiming={claim.isPending}
            onClaim={(from) => claim.mutate({ key: project.key, from })}
          />
        ))}
      </ul>
    </div>
  )
}
