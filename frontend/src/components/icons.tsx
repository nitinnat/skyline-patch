import { type ComponentProps, type ReactNode, useId } from 'react'
import type { Stage } from '../api/types'
import type { Mark } from '../labels'

type IconProps = Omit<ComponentProps<'svg'>, 'children'> & { size?: number }

function Line({ size = 24, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  )
}

export const CloseIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Line>
)

export const PlusIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 5v14M5 12h14" />
  </Line>
)

export const MinusIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M5 12h14" />
  </Line>
)

export const FindIcon = (p: IconProps) => (
  <Line {...p}>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
  </Line>
)

export const OverviewIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M3.5 8.5v-5h5M15.5 3.5h5v5M20.5 15.5v5h-5M8.5 20.5h-5v-5" />
  </Line>
)

export const CheckIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Line>
)

export const AlertIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 6.5v7M12 17.5v.01" />
  </Line>
)

export const ChevronIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M9 5l7 7-7 7" />
  </Line>
)

export const SearchIcon = (p: IconProps) => (
  <Line {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </Line>
)

export const CameraIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.4-2h5.8l1.4 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
    <circle cx="12" cy="12.5" r="3.5" />
  </Line>
)

export const PlayIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </Line>
)

export const PauseIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth={3} />
  </Line>
)

export const PostcardIcon = (p: IconProps) => (
  <Line {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3.5 16l5-4.5 3.5 3 2.5-2 6 4.5" />
    <rect x="15" y="7.5" width="3.5" height="3.5" rx="0.6" />
  </Line>
)

export const SaveIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />
  </Line>
)

export const NoteIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M14.5 4.5l5 5L9 20H4v-5z" />
    <path d="M12.5 6.5l5 5" />
  </Line>
)

export const JournalIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 6.5C10 5 7.5 4.5 4.5 4.8v13c3-.3 5.5.2 7.5 1.7 2-1.5 4.5-2 7.5-1.7v-13c-3-.3-5.5.2-7.5 1.7z" />
    <path d="M12 6.5v13" />
  </Line>
)

export const MoveIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5" />
  </Line>
)

export const TurnIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4" />
  </Line>
)

export const LayoutIcon = (p: IconProps) => (
  <Line {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
    <path d="M3.5 12h17M12 3.5v17" strokeDasharray="2 2.6" />
  </Line>
)

export const PinIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </Line>
)

export const WindIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7" />
  </Line>
)

export const RainIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M7 15a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17 15z" />
    <path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5" />
  </Line>
)

export const ShelterIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M6 18V12a6 6 0 0 1 12 0v6M4 18h16M12 4.5V6" />
    <path d="M9 11.5a3.2 3.2 0 0 1 2-2.3" />
  </Line>
)

export const LockIcon = (p: IconProps) => (
  <Line {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2" />
  </Line>
)

export const ShopIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M4 9.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5" />
    <path d="M3 9.5l1.6-5h14.8l1.6 5a2.6 2.6 0 0 1-4.5 1.7 2.7 2.7 0 0 1-4.5 0 2.7 2.7 0 0 1-4.5 0A2.6 2.6 0 0 1 3 9.5z" />
    <path d="M10 20v-5h4v5" />
  </Line>
)

export const LandIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M2.5 19.5h19" />
    <path d="M3 19.5c2.5-3.9 5.6-5.8 9-5.8s6.5 1.9 9 5.8" />
    <path d="M7.5 4.5l-3.4 6.4h6.8zM7.5 10.9v2.6" />
    <path d="M16.5 13.8V10M14 6.2h5v3.6h-5z" />
  </Line>
)

export const ShedIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M3.5 10L12 4l8.5 6M5.5 9v11h13V9" />
    <path d="M9 20v-7h6v7M9 13l6 7M15 13l-6 7" />
  </Line>
)

export const PawIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 12.5c-2.8 0-5 2.6-5 4.8 0 1.6 1.3 2.2 2.7 2.2 1 0 1.5-.5 2.3-.5s1.3.5 2.3.5c1.4 0 2.7-.6 2.7-2.2 0-2.2-2.2-4.8-5-4.8z" />
    <ellipse cx="6" cy="10.5" rx="1.6" ry="2" />
    <ellipse cx="9.6" cy="6.5" rx="1.6" ry="2.1" />
    <ellipse cx="14.4" cy="6.5" rx="1.6" ry="2.1" />
    <ellipse cx="18" cy="10.5" rx="1.6" ry="2" />
  </Line>
)

export const GreenhouseIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M3.5 11L12 5l8.5 6M5 10v10h14V10" />
    <path d="M9.5 20v-5.5h5V20M5 14.5h4.5M14.5 14.5H19M12 5v4.5" />
  </Line>
)

export const HomeIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M3.5 11L12 4l8.5 7M5.5 9.5V20h13V9.5" />
    <path d="M10 20v-5h4v5M15.5 6.5V4.5h2v3.6" />
  </Line>
)

export const ArmchairIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M6.5 11V7.5A2.5 2.5 0 0 1 9 5h6a2.5 2.5 0 0 1 2.5 2.5V11" />
    <path d="M4 11.5a2 2 0 0 1 4 0V14h8v-2.5a2 2 0 0 1 4 0V17H4z" />
    <path d="M6 17v2M18 17v2" />
  </Line>
)

export const BuildIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M14.5 4.2l5.3 5.3-2.2 2.2-5.3-5.3z" />
    <path d="M13.4 8.6L4.6 17.4a1.6 1.6 0 0 0 2.3 2.3l8.8-8.8" />
  </Line>
)

export const SkyIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M8.5 6.5V4.5M4.3 8.3l-1.4-1.4M12.7 8.3l1.4-1.4" />
    <path d="M5.6 12.4a3.4 3.4 0 1 1 6.3-2.6" />
    <path d="M8 19.5a3.5 3.5 0 0 1-.3-7 4.6 4.6 0 0 1 8.9 1.1 2.9 2.9 0 0 1-.2 5.9z" />
  </Line>
)

export const MeteorIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M4 4l9 9M9 3.5l6 6M3.5 9l6 6" />
    <circle cx="17" cy="17" r="2.8" />
  </Line>
)

export const CalendarIcon = (p: IconProps) => (
  <Line {...p}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
  </Line>
)

export const GuideIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 6.6c-1.9-1.3-4.4-1.9-8-1.9v12.7c3.6 0 6.1.6 8 1.9 1.9-1.3 4.4-1.9 8-1.9V4.7c-3.6 0-6.1.6-8 1.9z" />
    <path d="M12 6.6v12.7" />
  </Line>
)

export const WingIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 8.5v9" />
    <path d="M12 10.5C11 7.4 8 5.4 5 5.9c-.5 3 1 6 4.5 6.4-2 .6-3 2.6-2.5 4.6 2 .3 4-1 5-3.6" />
    <path d="M12 10.5c1-3.1 4-5.1 7-4.6.5 3-1 6-4.5 6.4 2 .6 3 2.6 2.5 4.6-2 .3-4-1-5-3.6" />
  </Line>
)

export const QuestsIcon = (p: IconProps) => (
  <Line {...p}>
    <rect x="4.5" y="4" width="15" height="16.5" rx="3" />
    <path d="M8.5 9.5l1.5 1.5 3-3M8.5 15.5h7" />
  </Line>
)

const STAGE_PATHS: Record<Stage, ReactNode> = {
  seedling: (
    <>
      <path d="M12 20v-6" />
      <path d="M12 14c0-2.6-1.8-4.2-4.6-4 0 2.6 1.8 4.2 4.6 4zM12 14c0-2.6 1.8-4.2 4.6-4 0 2.6-1.8 4.2-4.6 4z" />
      <path d="M8 20h8" />
    </>
  ),
  growing: (
    <>
      <path d="M12 20V7" />
      <path d="M12 12c0-3-2.2-5-5.4-4.8 0 3 2.2 5 5.4 4.8zM12 9.5c0-3 2.2-5 5.4-4.8 0 3-2.2 5-5.4 4.8zM12 16c0-2.4 1.8-4 4.4-3.8 0 2.4-1.8 4-4.4 3.8z" />
    </>
  ),
  blooming: (
    <>
      <path d="M12 20v-7" />
      <circle cx="12" cy="8" r="1.7" />
      <path d="M12 6.3a2.4 2.4 0 1 1 3.3 1.9 2.4 2.4 0 1 1-1.3 3.9 2.4 2.4 0 1 1-4 0 2.4 2.4 0 1 1-1.3-3.9A2.4 2.4 0 1 1 12 6.3z" />
      <path d="M12 17c-1.2-1.8-3-2.4-4.8-2 .6 1.8 2.4 2.6 4.8 2z" />
    </>
  ),
  dormant: (
    <>
      <path d="M12 20v-9M12 14l-3.5-3M12 12.5l3-2.5M8.5 11l-1-2M15 10l1.5-1.5" />
      <path d="M17.5 4.5a3 3 0 1 0 2 4.6 2.4 2.4 0 0 1-2-4.6z" />
    </>
  ),
}

export const StageIcon = ({ stage, ...p }: IconProps & { stage: Stage }) => <Line {...p}>{STAGE_PATHS[stage]}</Line>

export const FruitIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 8.5c-3.8-1.6-7.5.6-7.5 5 0 4 3.2 7 7.5 7s7.5-3 7.5-7c0-4.4-3.7-6.6-7.5-5z" />
    <path d="M12 8.5c0-2 .6-3.6 2-4.8" />
    <path d="M13 6c1.4-1.6 3.6-2 5.4-1.4-.6 1.8-2.6 3-5.4 1.4z" />
  </Line>
)

export const MothIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 7.5v11" />
    <path d="M11.5 8c-1.8-2.6-6.4-3.6-7.6-1.8-1 1.6.6 5 4 5.6-2.4.8-3.2 3.6-1.6 4.8 1.6 1.1 4.2-.6 5.2-3.6" />
    <path d="M12.5 8c1.8-2.6 6.4-3.6 7.6-1.8 1 1.6-.6 5-4 5.6 2.4.8 3.2 3.6 1.6 4.8-1.6 1.1-4.2-.6-5.2-3.6" />
    <path d="M11.4 7.2L9.6 4.2M12.6 7.2l1.8-3" />
  </Line>
)

export const EggIcon = (p: IconProps) => (
  <Line {...p}>
    <path d="M12 3.5c-3.6 0-6.5 5.4-6.5 9.6 0 4.1 2.9 7.4 6.5 7.4s6.5-3.3 6.5-7.4c0-4.2-2.9-9.6-6.5-9.6z" />
    <path d="M9 9.5c.6-1.4 1.5-2.6 2.4-3.1" />
  </Line>
)

function Game({ size = 24, children, ...props }: IconProps & { children: (id: string) => ReactNode }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden {...props}>
      {children(id)}
    </svg>
  )
}

export const CoinIcon = (p: IconProps) => (
  <Game {...p}>
    {(id) => (
      <>
        <defs>
          <radialGradient id={`${id}c`} cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#fff2b8" />
            <stop offset="0.45" stopColor="#f6c64a" />
            <stop offset="1" stopColor="#c98a12" />
          </radialGradient>
        </defs>
        <circle cx="12" cy="12.6" r="9.4" fill="#a8700c" />
        <circle cx="12" cy="11.6" r="9.4" fill={`url(#${id}c)`} />
        <circle cx="12" cy="11.6" r="6.6" fill="none" stroke="#c98a12" strokeOpacity="0.55" strokeWidth="1.2" />
        <path
          d="M12 15.6V10.6M12 11.8c0-2-1.5-3.2-3.5-3 0 2 1.5 3.2 3.5 3zM12 11c0-1.8 1.3-2.9 3.2-2.8 0 1.8-1.3 2.9-3.2 2.8z"
          fill="#fff6d2"
          stroke="#b47a10"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <path
          d="M6.2 8.4a7 7 0 0 1 4-3.4"
          stroke="#fff"
          strokeOpacity="0.8"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
        />
      </>
    )}
  </Game>
)

export const DropIcon = (p: IconProps) => (
  <Game {...p}>
    {(id) => (
      <>
        <defs>
          <linearGradient id={`${id}d`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fd0ff" />
            <stop offset="1" stopColor="#1f78d1" />
          </linearGradient>
        </defs>
        <path d="M12 2.8c3.4 4.4 6.6 8.2 6.6 11.6a6.6 6.6 0 0 1-13.2 0C5.4 11 8.6 7.2 12 2.8z" fill={`url(#${id}d)`} />
        <path
          d="M8.6 14.2a3.6 3.6 0 0 0 2.6 3.6"
          stroke="#fff"
          strokeOpacity="0.85"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </>
    )}
  </Game>
)

export const GemIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <path d="M7 4h10l4 5.2L12 21 3 9.2z" fill="#9a5ce6" />
        <path d="M3 9.2h18L12 21z" fill="#7a3fc8" />
        <path d="M7 4l1.8 5.2L12 4l3.2 5.2L17 4z" fill="#c9a2ff" />
        <path d="M8.8 9.2L12 21l3.2-11.8z" fill="#a874f0" />
        <path d="M5.4 8.4L7.6 5.2" stroke="#fff" strokeOpacity="0.8" strokeWidth="1.2" strokeLinecap="round" />
      </>
    )}
  </Game>
)

export const ShieldIcon = (p: IconProps) => (
  <Game {...p}>
    {(id) => (
      <>
        <defs>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6f97e4" />
            <stop offset="1" stopColor="#3459a8" />
          </linearGradient>
        </defs>
        <path d="M12 2.6l7.6 2.8v5.8c0 4.8-3.2 8.4-7.6 10.2-4.4-1.8-7.6-5.4-7.6-10.2V5.4z" fill="#f0c34a" />
        <path d="M12 4.6l5.8 2.1v4.5c0 3.8-2.4 6.6-5.8 8.1-3.4-1.5-5.8-4.3-5.8-8.1V6.7z" fill={`url(#${id}s)`} />
        <path d="M8.4 8.2v2.6" stroke="#fff" strokeOpacity="0.8" strokeWidth="1.4" strokeLinecap="round" />
      </>
    )}
  </Game>
)

export const SunIcon = (p: IconProps) => (
  <Game {...p}>
    {(id) => (
      <>
        <defs>
          <radialGradient id={`${id}u`} cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#fff1a8" />
            <stop offset="1" stopColor="#f5a90f" />
          </radialGradient>
        </defs>
        <g stroke="#f2b01e" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8" />
        </g>
        <circle cx="12" cy="12" r="5.4" fill={`url(#${id}u)`} />
      </>
    )}
  </Game>
)

export const LeafIcon = (p: IconProps) => (
  <Game {...p}>
    {(id) => (
      <>
        <defs>
          <linearGradient id={`${id}l`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#3f8a3a" />
            <stop offset="1" stopColor="#8fcf6a" />
          </linearGradient>
        </defs>
        <path d="M4.5 19.5C4 11 9 4.6 20 4c.2 10.6-6 15.8-15.5 15.5z" fill={`url(#${id}l)`} />
        <path
          d="M4.5 19.5C8 14.5 11.5 11 16 8.2"
          stroke="#2f6a2c"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
      </>
    )}
  </Game>
)

export const MoonIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <path d="M15.5 3.2a8.6 8.6 0 1 0 5.3 13.2A7.2 7.2 0 0 1 15.5 3.2z" fill="#c9c3f2" />
        <circle cx="10" cy="14" r="1.2" fill="#a59dde" />
        <circle cx="13.5" cy="17.5" r="0.8" fill="#a59dde" />
      </>
    )}
  </Game>
)

export const CloudIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <path d="M7 18.5a4.5 4.5 0 0 1-.7-8.9 6 6 0 0 1 11.6 1.6 3.7 3.7 0 0 1-.4 7.3z" fill="#e9eef5" />
        <path d="M7 18.5a4.5 4.5 0 0 1-2.9-1.1h15.2a3.7 3.7 0 0 1-1.8 1.1z" fill="#c8d2df" />
      </>
    )}
  </Game>
)

const cloudPath = 'M7 18.5a4.5 4.5 0 0 1-.7-8.9 6 6 0 0 1 11.6 1.6 3.7 3.7 0 0 1-.4 7.3z'

function Cloud({ dark, dy = 0 }: { dark?: boolean; dy?: number }) {
  return (
    <g transform={`translate(0 ${dy})`}>
      <path d={cloudPath} fill={dark ? '#aab4c4' : '#eef2f7'} />
      <path d="M7 18.5a4.5 4.5 0 0 1-2.9-1.1h15.2a3.7 3.7 0 0 1-1.8 1.1z" fill={dark ? '#8794a8' : '#c8d2df'} />
    </g>
  )
}

export const PartlyCloudyIcon = ({ night, ...p }: IconProps & { night?: boolean }) => (
  <Game {...p}>
    {() => (
      <>
        {night ? (
          <path d="M13 2.5a6 6 0 1 0 6.4 8.4A5 5 0 0 1 13 2.5z" fill="#c9c3f2" />
        ) : (
          <>
            <g stroke="#f2b01e" strokeWidth="1.8" strokeLinecap="round">
              <path d="M15 1.6v1.8M20.6 4l-1.3 1.3M22.4 9.4h-1.8M9.4 4l1.3 1.3" />
            </g>
            <circle cx="15" cy="9.4" r="4.2" fill="#f7b928" />
          </>
        )}
        <g transform="translate(-2 2) scale(0.95)">
          <Cloud />
        </g>
      </>
    )}
  </Game>
)

export const FogIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <Cloud dy={-3} />
        <g stroke="#b5bfcc" strokeWidth="2" strokeLinecap="round">
          <path d="M4 19h12M8 22h12" />
        </g>
      </>
    )}
  </Game>
)

function Drops({ heavy }: { heavy?: boolean }) {
  return (
    <g stroke="#3f9be8" strokeWidth={heavy ? 2.2 : 1.8} strokeLinecap="round">
      <path d={heavy ? 'M8 18.5l-1.2 3M12 18.5l-1.2 3M16 18.5l-1.2 3' : 'M9 19l-.8 2M15 19l-.8 2'} />
    </g>
  )
}

export const RainCloudIcon = ({ heavy, light, ...p }: IconProps & { heavy?: boolean; light?: boolean }) => (
  <Game {...p}>
    {() => (
      <>
        <Cloud dark={heavy} dy={-3} />
        <Drops heavy={heavy && !light} />
      </>
    )}
  </Game>
)

export const SnowIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <Cloud dy={-3} />
        <g fill="#9fd0f5">
          <circle cx="8.5" cy="19.8" r="1.3" />
          <circle cx="12.5" cy="21.6" r="1.3" />
          <circle cx="16.5" cy="19.8" r="1.3" />
        </g>
      </>
    )}
  </Game>
)

export const StormIcon = (p: IconProps) => (
  <Game {...p}>
    {() => (
      <>
        <Cloud dark dy={-3} />
        <path
          d="M12.5 15.5l-3 4.5h2.6l-1.6 3.6 4.6-5.3h-2.7l1.6-2.8z"
          fill="#f7c331"
          stroke="#c98a12"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      </>
    )}
  </Game>
)

export function ConditionIcon({ condition, night, ...p }: IconProps & { condition: string; night?: boolean }) {
  if (condition === 'partly_cloudy') return <PartlyCloudyIcon night={night} {...p} />
  if (condition === 'cloudy') return <CloudIcon {...p} />
  if (condition === 'fog') return <FogIcon {...p} />
  if (condition === 'drizzle') return <RainCloudIcon light {...p} />
  if (condition === 'rain') return <RainCloudIcon {...p} />
  if (condition === 'heavy_rain') return <RainCloudIcon heavy {...p} />
  if (condition === 'snow') return <SnowIcon {...p} />
  if (condition === 'storm') return <StormIcon {...p} />
  return night ? <MoonIcon {...p} /> : <SunIcon {...p} />
}

const MARK_ICONS = { water: DropIcon, look_in: GemIcon, protect: ShieldIcon, bring_out: SunIcon, rest: LeafIcon }

export const MARK_TINTS: Record<Mark, string> = {
  water: 'bg-water-soft',
  look_in: 'bg-gem-soft',
  protect: 'bg-shield-soft',
  bring_out: 'bg-sun-soft',
  rest: 'bg-rest-soft',
}

export function MarkIcon({ mark, ...p }: IconProps & { mark: Mark }) {
  const Icon = MARK_ICONS[mark]
  return <Icon {...p} />
}

// A vegetable bed seen from above: cedar frame, dark soil and the square-foot lattice, a crop in some squares.
function vegetableBed(columns: number, rows: number) {
  const scale = 18 / Math.max(columns, rows)
  const [w, h] = [columns * scale, rows * scale]
  const [x, y] = [12 - w / 2, 12 - h / 2]
  const crops = ['#8ab356', '#d8322a', '#6fae4a', '#e0892f']
  return (
    <>
      <rect x={x - 1.4} y={y - 1.4} width={w + 2.8} height={h + 2.8} rx="1.2" fill="#b47c4d" stroke="#7a5236" />
      <rect x={x} y={y} width={w} height={h} fill="#5a3e2b" />
      {Array.from({ length: columns * rows }, (_, i) =>
        (i * 7) % 3 === 0 ? null : (
          <circle key={i} cx={x + (i % columns + 0.5) * scale} cy={y + (Math.floor(i / columns) + 0.5) * scale} r={scale * 0.3} fill={crops[i % crops.length]} />
        ),
      )}
      <path
        d={[
          ...Array.from({ length: columns - 1 }, (_, i) => `M${x + (i + 1) * scale} ${y}v${h}`),
          ...Array.from({ length: rows - 1 }, (_, j) => `M${x} ${y + (j + 1) * scale}h${w}`),
        ].join('')}
        stroke="#e2cfa6"
        strokeWidth={0.6}
      />
    </>
  )
}

// The Garden Year's pavilion at each of its stages: footings and deck, then posts, roof and the finished rails.
const pavilion = (stage: number) => (
  <>
    <path d="M3.5 20.3h2.5v1.4H3.5zM10.8 20.3h2.4v1.4h-2.4zM18 20.3h2.5v1.4H18z" fill="#a9a49a" stroke="#6f695f" />
    {stage >= 2 && <path d="M5 18.5V9.8M19 18.5V9.8M4 9.8h16" stroke="#9a6d44" strokeWidth="1.8" />}
    {stage >= 3 && (
      <>
        <path d="M1.8 11L12 3.2 22.2 11z" fill="#6f7f62" stroke="#4a5640" />
        <path d="M7 9.8L12 6l5 3.8z" fill="#e8dcc2" stroke="#6b4a2c" />
      </>
    )}
    {stage === 4 && (
      <>
        <path d="M5 14.5h14M8 14.5v4M10.7 14.5v4M13.3 14.5v4M16 14.5v4" stroke="#9a6d44" />
        <circle cx="12" cy="12.3" r="1.1" fill="#ffd97a" stroke="#3b3a3e" />
        <circle cx="4.2" cy="13" r="1" fill="#c0392b" />
        <circle cx="19.8" cy="15" r="1" fill="#c0392b" />
      </>
    )}
    <path d="M3 18.3h18v2H3z" fill="#b08458" stroke="#6b4a2c" />
    {stage === 1 && <path d="M7.5 16.6h9v1.7h-9z" fill="#9a6d44" stroke="#6b4a2c" />}
  </>
)

const DECORATIONS: Record<string, ReactNode> = {
  veg_bed_4x4: vegetableBed(2, 2),
  veg_bed_4x8: vegetableBed(4, 2),
  veg_bed_8x8: vegetableBed(4, 4),
  veg_plot_16x16: vegetableBed(6, 6),
  window_boxes: (
    <>
      <path d="M8 4.5h8v9H8z" fill="#9fb8c8" stroke="#5a4130" />
      <path d="M12 4.5v9M8 9h8" stroke="#5a4130" />
      <path d="M4 4.5h3.2v9H4zM16.8 4.5H20v9h-3.2z" fill="#7b9478" stroke="#4f6550" />
      <circle cx="8" cy="14" r="1.6" fill="#e8645a" />
      <circle cx="12" cy="13.6" r="1.6" fill="#f6d04d" />
      <circle cx="16" cy="14" r="1.6" fill="#e8645a" />
      <path d="M5 15h14l-1 4.5H6z" fill="#7b9478" stroke="#4f6550" />
    </>
  ),
  porch: (
    <>
      <path d="M2.5 9.5L12 5l9.5 4.5z" fill="#b8553e" stroke="#7a3424" />
      <path d="M5 10v10M19 10v10" stroke="#6b4a2f" strokeWidth="1.8" />
      <path d="M3.5 20h17" stroke="#a9814f" strokeWidth="2" />
      <path d="M8 16h8" stroke="#a9814f" strokeWidth="1.8" />
      <path d="M8.5 16v3M15.5 16v3M12 9.5V12" stroke="#3c434d" />
      <rect x="10.8" y="12" width="2.4" height="2.8" rx="0.6" fill="#ffd97a" stroke="#3c434d" />
    </>
  ),
  chimney: (
    <>
      <path d="M16 4.5c-1-1.2.6-2 0-3" stroke="#bdb8b0" strokeWidth="1.4" />
      <path d="M14 6.5h4.5V18H14z" fill="#a39d92" stroke="#6f6a62" />
      <path d="M14 9.5h4.5M14 12.5h4.5M16.2 6.5v3M15.2 9.5v3" stroke="#6f6a62" strokeWidth="1" />
      <path d="M13.4 5.4h5.7v1.4h-5.7z" fill="#77716a" stroke="#5c5751" />
      <path d="M3 20l9-7 9 7z" fill="#b8553e" stroke="#7a3424" />
    </>
  ),
  loft: (
    <>
      <path d="M3 12L12 4l9 8z" fill="#b8553e" stroke="#7a3424" />
      <path d="M5 12h14v8H5z" fill="#f1e4cc" stroke="#8a7a62" />
      <path d="M9 11.5V7.6l3-2.2 3 2.2v3.9z" fill="#f1e4cc" stroke="#8a7a62" />
      <circle cx="12" cy="9" r="1.5" fill="#ffd97a" stroke="#6b4a2f" />
      <path d="M10.5 20v-4.5h3V20z" fill="#6b4a2f" />
    </>
  ),
  fence: (
    <>
      <path d="M5 20V7l2-2.5L9 7v13M15 20V7l2-2.5L19 7v13" fill="#f6efe2" stroke="#8a6a4f" />
      <path d="M2.5 10h19M2.5 16h19" stroke="#8a6a4f" strokeWidth="2.2" />
    </>
  ),
  stepping_stone: (
    <>
      <ellipse cx="9" cy="15" rx="6" ry="4" fill="#b9b2a6" stroke="#7c7468" />
      <ellipse cx="16.5" cy="8.5" rx="4.5" ry="3" fill="#cfc8bc" stroke="#7c7468" />
    </>
  ),
  flower_bed: (
    <>
      <path d="M3 16h18l-1.5 4.5h-15z" fill="#8a5a3c" />
      <path d="M7 16v-4M12 16v-6M17 16v-4" stroke="#3f8a3a" />
      <circle cx="7" cy="10.5" r="2" fill="#ef7aa5" />
      <circle cx="12" cy="8.5" r="2.2" fill="#f4c64f" />
      <circle cx="17" cy="10.5" r="2" fill="#a77ae8" />
    </>
  ),
  signpost: (
    <>
      <path d="M11 21V4" stroke="#7a5236" strokeWidth="2.2" />
      <path d="M5 6h12l2.5 2.2L17 10.5H5z" fill="#c99a6a" stroke="#7a5236" />
      <path d="M19 12H8l-2.5 2.2L8 16.5h11z" fill="#d9b080" stroke="#7a5236" />
    </>
  ),
  barrel: (
    <>
      <path d="M6.5 4h11c1.6 5.4 1.6 10.6 0 16h-11c-1.6-5.4-1.6-10.6 0-16z" fill="#b27646" stroke="#6e4527" />
      <path d="M5.4 8.5h13.2M5.4 15.5h13.2" stroke="#5c5f66" strokeWidth="1.8" />
      <path d="M12 4v16" stroke="#8c5a33" strokeOpacity="0.6" />
    </>
  ),
  lantern: (
    <>
      <path d="M12 2.5v2M9 4.5h6" stroke="#3b3a3e" />
      <path d="M8 7h8l-1 10H9z" fill="#ffd97a" stroke="#3b3a3e" />
      <path d="M7 7h10M7.5 17h9v2.5h-9z" fill="#3b3a3e" stroke="#3b3a3e" />
      <circle cx="12" cy="12" r="2" fill="#fff4c4" />
    </>
  ),
  bench: (
    <>
      <path d="M3 10h18v3H3z" fill="#c38a58" stroke="#6e4527" />
      <path d="M4 6h16v2.5H4z" fill="#d49d6a" stroke="#6e4527" />
      <path d="M5.5 13v6M18.5 13v6M5.5 8.5V10M18.5 8.5V10" stroke="#3b3a3e" strokeWidth="2" />
    </>
  ),
  harvest_cairn: (
    <>
      <path d="M5 20.5h12.5l-1.4-2.6H6.6z" fill="#a8a194" stroke="#6f695f" />
      <path d="M6.4 17.9h10l-1.3-2.5H7.6zM7.8 15.4h7.4l-1.1-2.3H8.8zM9 13.1h5l-.9-2.1H9.8zM10 11h3l-.5-1.8h-2z" fill="#b7b0a2" stroke="#6f695f" />
      <path d="M15.5 21h5.5l.6-2.6h-6.7z" fill="#b08550" stroke="#6e4f2c" />
      <circle cx="17" cy="17.6" r="1.3" fill="#c4392b" stroke="#7a2119" />
      <circle cx="19.5" cy="17.7" r="1.2" fill="#e8a531" stroke="#8c5f14" />
    </>
  ),
  herb_drying_frame: (
    <>
      <path d="M3 5h18" stroke="#6b4a2c" strokeWidth="1.8" />
      <path d="M5 5.5l-1 15.5M19 5.5l1 15.5M4.5 15h15" stroke="#93683f" strokeWidth="1.5" />
      <path d="M7.5 6v1.5M12 6v1.5M16.5 6v1.5" stroke="#c9b07a" />
      <path d="M7.5 7.5c-1.6 1.8-1.8 3.9-.3 5.5.4-.6.8-.6 1.2 0 1.2-1.6.9-3.7-.9-5.5z" fill="#6f9a48" stroke="#3e5f36" />
      <path d="M12 7.5c-1.6 1.8-1.8 3.9-.3 5.5.4-.6.8-.6 1.2 0 1.2-1.6.9-3.7-.9-5.5z" fill="#9fb38a" stroke="#55704a" />
      <path d="M16.5 7.5c-1.6 1.8-1.8 3.9-.3 5.5.4-.6.8-.6 1.2 0 1.2-1.6.9-3.7-.9-5.5z" fill="#8aa86a" stroke="#4a6a3a" />
    </>
  ),
  skep_plinth: (
    <>
      <path d="M6.5 13h11v6h-11z" fill="#b2aa9a" stroke="#6f695f" />
      <path d="M5 19h14v2H5zM5.5 12h13v1.2h-13z" fill="#948c7d" stroke="#6f695f" />
      <path d="M7 12c0-4.4 2.2-7.5 5-7.5s5 3.1 5 7.5z" fill="#e2bd6a" stroke="#8a5a2a" />
      <path d="M7.5 10h9M8.3 7.7h7.4" stroke="#b5863a" />
      <path d="M10.8 12v-1.4h2.4V12z" fill="#231609" />
    </>
  ),
  perch_post: (
    <>
      <path d="M10.8 7h2.4v14h-2.4z" fill="#8a6a48" stroke="#5e4630" />
      <path d="M13.2 11.5h5.3M5.5 15.5h5.3" stroke="#8a6a48" strokeWidth="1.4" />
      <path d="M16 11.3c0-1.2 2.6-1.2 2.6 0z" fill="#a88a5a" stroke="#6b5236" />
      <path d="M10 7h4l-.4-1h-3.2z" fill="#9c7a52" stroke="#5e4630" />
      <path d="M9 5.6c.4-1.8 2.6-2.4 4-1.4l.6-1 .9 1-.7.4c.2 1.4-1 2.2-2.6 2.2-1 0-1.8-.2-2.2-.6z" fill="#c9a274" stroke="#5e4630" />
    </>
  ),
  keepers_lamp: (
    <>
      <path d="M7 21l-.5-10.5C6.5 6 8.3 3 11.5 3s5 3 5 7.5L16 21z" fill="#9d978d" stroke="#5f5a54" />
      <path d="M8.3 6.2C9 4.5 10 3.6 11.5 3.6s2.6.9 3.3 2.6" stroke="#e4ecf0" strokeWidth="1.3" />
      <path d="M12 9.5h4.5v1.6" stroke="#2f3236" strokeWidth="1.1" />
      <path d="M15.2 11.2h2.6v3.4h-2.6z" fill="#f4d27a" stroke="#2f3236" />
      <circle cx="11.5" cy="16.5" r="2" fill="none" stroke="#3f6b45" strokeWidth="1.4" />
      <circle cx="10.2" cy="17.9" r=".5" fill="#b8282a" />
    </>
  ),
  milestone: (
    <>
      <path d="M7 20V9a5 5 0 0110 0v11z" fill="#d6bf98" stroke="#7d6a4f" />
      <path d="M5.5 20h13v1.5h-13z" fill="#b39c78" stroke="#7d6a4f" />
      <path d="M12 13.5V9M12 11c-1.4 0-2.2-.6-2.4-1.6M12 10.4c1.4 0 2.2-.6 2.4-1.6" stroke="#7d6a4f" />
      <path d="M10 16v2M12 16v2M14 16v2" stroke="#7d6a4f" />
    </>
  ),
  meadow_stile: (
    <>
      <path d="M3.5 21V6.5M12 21V5.5M20.5 21V6.5" stroke="#6b4f33" strokeWidth="2" />
      <path d="M3.5 9h17M3.5 12.5h17M3.5 16h17" stroke="#8c6a46" strokeWidth="1.5" />
      <path d="M5 15.2h5.5v1.6H5z" fill="#b59b74" stroke="#6b4f33" />
      <path d="M2 21c1-2 1.5-4 1.2-6M6 21c.4-2.2 1.4-3.6 2.4-4.4M15.5 21c.2-2 1-3.4 2-4.2M21.5 21c-.6-2-1.4-3.2-2.4-4" stroke="#5d7a3c" />
      <circle cx="8.6" cy="16.4" r="1.3" fill="#c77ab8" stroke="#7a3a6c" />
      <circle cx="17.6" cy="16.6" r="1.3" fill="#f2c444" stroke="#8c5f14" />
    </>
  ),
  seed_chest: (
    <>
      <path d="M3 20h18v1.5H3z" fill="#a49c8e" stroke="#6f695f" />
      <path d="M4 13.5h11V20H4z" fill="#9a6e48" stroke="#5e412a" />
      <path d="M4 13.5l1.2-7h11l-1.2 7z" fill="#b08258" stroke="#5e412a" />
      <path d="M6 13.5v-2.6h2v2.6M9 13.5v-3.2h2v3.2M12 13.5v-2.4h2v2.4" fill="#e9dcc0" stroke="#8a7a5a" strokeWidth=".8" />
      <path d="M8.7 16h1.6v1.4H8.7z" fill="#b8913c" />
      <path d="M16.5 20l.4-4.5h3.2l.4 4.5z" fill="#8a6a4a" stroke="#5e412a" />
      <path d="M17.6 15.5l-.6-6M19.4 15.5l.8-5.5" stroke="#9c9a6a" />
      <circle cx="17" cy="8.8" r="1.1" fill="#bdb88a" stroke="#6f6a44" />
      <circle cx="20.3" cy="9.4" r="1.1" fill="#bdb88a" stroke="#6f6a44" />
    </>
  ),
  trial_board: (
    <>
      <path d="M4 21V4M20 21V4" stroke="#6b4f33" strokeWidth="2" />
      <path d="M5 4.5h14v9H5z" fill="#3e464e" stroke="#6b4f33" strokeWidth="1.4" />
      <path d="M7 7h6M7 9.5h5M7 12h4" stroke="#e8e6dc" strokeWidth=".9" />
      <path d="M15 7.2l.8.8 1.6-1.8M15 9.7l.8.8 1.6-1.8" stroke="#e8e6dc" strokeWidth=".9" />
      <path d="M2.5 19h19v2.5h-19z" fill="#6a4c34" stroke="#4a3424" />
      <path d="M8 19v-2.5M12 19v-4M16 19v-5.5" stroke="#3f6b35" strokeWidth="1.2" />
      <path d="M8 17c-1.4-.2-2-1-2-1.8 1.2 0 1.9.6 2 1.8zM12 15.5c1.4-.2 2.2-1 2.3-2-1.4 0-2.2.8-2.3 2zM16 14c-1.5-.3-2.3-1.3-2.2-2.4 1.4.1 2.2 1 2.2 2.4z" fill="#7fa65a" stroke="#3f6b35" strokeWidth=".7" />
    </>
  ),
  willow_obelisk: (
    <>
      <path d="M6 21.5L11.2 4M18 21.5L12.8 4M9.5 21.5L11.6 4M14.5 21.5L12.4 4" stroke="#6e5743" strokeWidth="1.5" />
      <path d="M6.8 17.5h10.4M7.9 13.6h8.2M8.9 10h6.2" stroke="#9a7a52" strokeWidth="1.6" />
      <path d="M10.6 5.2h2.8" stroke="#c2a46a" strokeWidth="1.8" />
      <circle cx="12" cy="3.2" r="1.3" fill="#8c6a44" stroke="#5c4736" strokeWidth=".8" />
    </>
  ),
  bean_tepee: (
    <>
      <path d="M3.5 21.5L13.6 2.5M20.5 21.5L10.4 2.5M8.5 21.5l3.8-19M15.5 21.5l-3.8-19" stroke="#6e5743" strokeWidth="1.5" />
      <path d="M10.6 6.4h2.8" stroke="#c2a46a" strokeWidth="2" />
      <path d="M6.2 16.5h11.6M8.6 12h6.8" stroke="#c2a46a" strokeWidth=".9" />
    </>
  ),
  rustic_bench: (
    <>
      <path d="M3 13.5h18" stroke="#7d6650" strokeWidth="3" strokeLinecap="round" />
      <path d="M4.5 21l1.3-7M7.5 21l-1.2-7M16.5 21l1.2-7M19.5 21l-1.3-7" stroke="#5c4736" strokeWidth="1.6" />
      <path d="M5 13V7M12 13V6.8M19 13V7" stroke="#6e5743" strokeWidth="1.4" />
      <path d="M3 7.2c3-.6 6 .3 9-.3s6 .2 9-.2" stroke="#7d6650" strokeWidth="2" strokeLinecap="round" />
      <path d="M4.2 7.2h1.6M11.2 6.9h1.6M18.2 7.1h1.6" stroke="#c2a46a" strokeWidth="1.8" />
    </>
  ),
  pavilion_1: pavilion(1),
  pavilion_2: pavilion(2),
  pavilion_3: pavilion(3),
  pavilion_4: pavilion(4),
  well: (
    <>
      <path d="M4 9l8-5.5L20 9z" fill="#b5523a" stroke="#6e3122" />
      <path d="M6 9v6M18 9v6" stroke="#6e4527" strokeWidth="1.8" />
      <path d="M4.5 14h15v6.5h-15z" fill="#bdb6aa" stroke="#7c7468" />
      <path d="M4.5 17h15M9.5 14v3M14.5 14v3M7 17v3.5M12 17v3.5M17 17v3.5" stroke="#7c7468" />
      <path d="M12 9v3" stroke="#6e4527" />
      <path d="M10.5 12h3v2h-3z" fill="#8c5a33" />
    </>
  ),
  bird_bath: (
    <>
      <path d="M3.5 10.5h17c-.6 2.6-3.2 4-8.5 4s-7.9-1.4-8.5-4z" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M5.5 10.5c1.8-.7 4-1 6.5-1s4.7.3 6.5 1" fill="#7fb0bd" stroke="#7c7468" />
      <path d="M10.6 14.4h2.8l-.5 4.2h-1.8z" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M8 21h8l-1.2-2.4H9.2z" fill="#bdb6aa" stroke="#7c7468" />
      <path d="M14.6 9.2l.9-1.5c.4-1.4 2.3-1.8 3.2-.7l1.4.3-1.2.7c-.1 1.3-1.2 2-2.8 1.9z" fill="#9a7450" stroke="#5f4632" />
    </>
  ),
  wind_chime: (
    <>
      <path d="M5 21V3M5 4.5h11" stroke="#6e4527" strokeWidth="2" />
      <path d="M14.5 4.5v2.5M14.5 8v10" stroke="#3b3a3e" strokeWidth="0.8" />
      <path d="M11.5 7.5h6" stroke="#8c5a33" strokeWidth="1.8" />
      <path d="M12 8.5v7.5M13.4 8.5v9.5M15.6 8.5v8.5M17 8.5v6.5" stroke="#c4a364" strokeWidth="1.2" />
      <path d="M13.6 18.5h1.8v2.5h-1.8z" fill="#a37a4f" />
    </>
  ),
  trellis_arch: (
    <>
      <path d="M5 21V10a7 7 0 0 1 14 0v11" fill="none" stroke="#7f6c58" strokeWidth="2.2" />
      <path d="M3.8 13.5h2.4M3.8 17.5h2.4M17.8 13.5h2.4M17.8 17.5h2.4M7.3 6.2l1.5 1.4M16.7 6.2l-1.5 1.4M12 3v2" stroke="#7f6c58" />
      <g fill="#4d7d3c">
        <ellipse cx="6.3" cy="9" rx="1.6" ry="1" transform="rotate(-40 6.3 9)" />
        <ellipse cx="9.5" cy="4.4" rx="1.6" ry="1" transform="rotate(-15 9.5 4.4)" />
        <ellipse cx="15" cy="4.6" rx="1.6" ry="1" transform="rotate(20 15 4.6)" />
        <ellipse cx="18.4" cy="11" rx="1.6" ry="1" transform="rotate(60 18.4 11)" />
        <ellipse cx="4.2" cy="15.5" rx="1.5" ry=".9" transform="rotate(70 4.2 15.5)" />
        <ellipse cx="19.6" cy="16.5" rx="1.5" ry=".9" transform="rotate(-70 19.6 16.5)" />
      </g>
      <circle cx="12.3" cy="3.4" r="1.1" fill="#e9dff0" />
      <circle cx="5.6" cy="12" r="1" fill="#c9b3e0" />
      <circle cx="18.8" cy="8" r="1" fill="#e9dff0" />
    </>
  ),
  sundial: (
    <>
      <path d="M4 9.5C4 8.1 7.6 7 12 7s8 1.1 8 2.5-3.6 2.5-8 2.5-8-1.1-8-2.5z" fill="#b08a55" stroke="#6e4f2c" />
      <path d="M12 9.5l-4.8 1.1" stroke="#5c4426" strokeWidth="1.6" />
      <path d="M11.2 9.6l4.6-4.8v4.6z" fill="#8a6a42" stroke="#5c4426" />
      <path d="M9 12h6l-.8 6h-4.4z" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M6.5 21h11l-1-3h-9z" fill="#bdb6aa" stroke="#7c7468" />
    </>
  ),
  lamp_post: (
    <>
      <path d="M12 9v11" stroke="#2e3236" strokeWidth="1.8" />
      <path d="M8.5 21h7l-1-2h-5z" fill="#2e3236" />
      <path d="M8.8 13h6.4" stroke="#2e3236" />
      <path d="M9.5 3h5L16 4.8H8z" fill="#2e3236" stroke="#2e3236" />
      <path d="M8.8 5h6.4l-1 4h-4.4z" fill="#ffd97a" stroke="#2e3236" />
      <circle cx="12" cy="7" r="1.2" fill="#fff4c4" />
    </>
  ),
  pond: (
    <>
      <path d="M3 14.5c0-3 4-5.5 9-5.5s9 2 9 5-4 5.5-9 5.5-9-2-9-5z" fill="#4f7f84" stroke="#8e877b" strokeWidth="1.8" />
      <path d="M7 13.6c1.4-.9 2.9-1.1 4.3-.7" stroke="#a9cfd4" />
      <path d="M13.5 16a2.3 1.3 0 1 0 2.8-1.6L14.7 16z" fill="#6a9a50" />
      <path d="M5.5 11.5V5.5M7 11V7M4.2 12.3V8.2" stroke="#4d7d3c" />
      <path d="M7 7.2V4.6" stroke="#6b4a2e" strokeWidth="1.8" />
    </>
  ),
  blossom_planter: (
    <>
      <path d="M12 15v-3.5" stroke="#6b4a2f" strokeWidth="1.6" />
      <circle cx="12" cy="8.2" r="5.2" fill="#f2b5c6" stroke="#c9789a" />
      <circle cx="9.4" cy="7.2" r="1.1" fill="#fff7f9" />
      <circle cx="13.9" cy="6" r="1.1" fill="#fff7f9" />
      <circle cx="12.8" cy="10.2" r="1.1" fill="#fff7f9" />
      <circle cx="15.4" cy="9.4" r=".8" fill="#e58aa8" />
      <path d="M6 14.5h12l-1.3 6.5H7.3z" fill="#a6764b" stroke="#6b4a2f" />
      <path d="M5.5 14h13v2h-13z" fill="#c08c5d" stroke="#6b4a2f" />
    </>
  ),
  beehive: (
    <>
      <path d="M6.5 17.5v4M17.5 17.5v4" stroke="#6b4a2f" strokeWidth="1.6" />
      <path d="M5 16.3h14v1.5H5z" fill="#a37a4f" stroke="#6b4a2f" />
      <path d="M6 11.5h12v4.8H6z" fill="#e6b84e" stroke="#8a6a3a" />
      <path d="M6 7.4h12v4.1H6z" fill="#8fb47c" stroke="#4f6e44" />
      <path d="M6 5h12v2.4H6z" fill="#8db8cc" stroke="#4d7385" />
      <path d="M5 3.5h14v1.7H5z" fill="#a9b0b4" stroke="#5f6669" />
      <path d="M9 15.4h6" stroke="#1c130b" strokeWidth="1.1" />
      <path d="M10.6 9.2h2.8M10.6 13.2h2.8" stroke="#5a4632" strokeWidth="1.2" />
    </>
  ),
  henhouse: (
    <>
      <path d="M3 21h18" stroke="#8a7152" strokeWidth="1.2" />
      <path d="M4.5 13.5V20M8.5 13.5V20" stroke="#7a5a3c" strokeWidth="1.3" />
      <path d="M3.5 8.5h6v5h-6z" fill="#9c4134" stroke="#6b2a22" />
      <path d="M2.5 9L6.5 4.5l4 4.5z" fill="#6f7d6d" stroke="#4f5c52" />
      <path d="M8.2 11.2h1.3v2.3H8.2z" fill="#1e1410" />
      <path d="M9.5 13.5l4 6.5" stroke="#a37a4f" strokeWidth="1.4" />
      <path d="M11 14h10v6.5H11z" fill="none" stroke="#8d9296" strokeWidth=".8" />
      <path d="M13.5 14v6.5M16 14v6.5M18.5 14v6.5M11 17.2h10" stroke="#8d9296" strokeWidth=".6" />
      <path d="M11 14v6.8M21 14v6.8" stroke="#7a5a3c" strokeWidth="1.2" />
      <ellipse cx="16.2" cy="19" rx="1.6" ry="1.1" fill="#a64b20" />
      <path d="M17.4 17.6l.5-.7.4.6" fill="#d2312a" stroke="#d2312a" strokeWidth=".6" />
    </>
  ),
  birdhouse: (
    <>
      <path d="M12 21v-6.5" stroke="#6b4a2f" strokeWidth="2" />
      <path d="M7.2 10h9.6v5.5H7.2z" fill="#e3c08c" stroke="#7a5236" />
      <path d="M5 10.6L12 4.5l7 6.1z" fill="#5f8a9e" stroke="#3c5f70" />
      <circle cx="12" cy="12.2" r="1.5" fill="#3b2a1e" />
      <path d="M12 14.6h1.8" stroke="#6b4a2f" strokeWidth="1.2" />
    </>
  ),
  bulb_basket: (
    <>
      <path d="M5.8 13.5c0-6.5 12.4-6.5 12.4 0" fill="none" stroke="#a37a4f" strokeWidth="1.3" />
      <path d="M8.5 13V8.7M12 13V7.2M15.5 13V9.2" stroke="#3f8a3a" strokeWidth="1.4" />
      <path d="M7.3 8.9c0-1.7.5-2.7 1.2-2.7s1.2 1 1.2 2.7z" fill="#ef6b7a" stroke="#b8424f" strokeWidth=".8" />
      <circle cx="12" cy="6.6" r="1.7" fill="#f6cf3a" stroke="#c49a14" strokeWidth=".8" />
      <circle cx="12" cy="6.6" r=".7" fill="#f08a24" />
      <path d="M14.3 9.4c0-1.7.5-2.7 1.2-2.7s1.2 1 1.2 2.7z" fill="#a77ae8" stroke="#7650b8" strokeWidth=".8" />
      <path d="M4.5 13h15l-1.8 7.5H6.3z" fill="#cf9f5e" stroke="#7a5236" />
      <path d="M5.1 15.5h13.8M5.7 18h12.6M8.5 13l-.6 7.5M12 13v7.5M15.5 13l.6 7.5" stroke="#8c6236" strokeOpacity=".55" />
    </>
  ),
  deck_chair: (
    <>
      <path d="M7 4.2l9 16.8M17.6 13.6L9 21" stroke="#8a6a4f" strokeWidth="1.6" />
      <path d="M7.7 5.5c1.2 6.5 3.5 9.1 9.7 8" fill="none" stroke="#3f7fb5" strokeWidth="3.6" strokeLinecap="butt" />
      <path
        d="M7.7 5.5c1.2 6.5 3.5 9.1 9.7 8"
        fill="none"
        stroke="#f6efe2"
        strokeWidth="3.6"
        strokeDasharray="1.6 1.6"
        strokeLinecap="butt"
      />
    </>
  ),
  hammock: (
    <>
      <path d="M3.5 21V5.5M20.5 21V5.5" stroke="#7a5236" strokeWidth="2" />
      <path d="M3.5 7.5l2 2.6M20.5 7.5l-2 2.6" stroke="#c4a364" />
      <path d="M5.5 10c2.6 6 10.4 6 13 0" fill="none" stroke="#e0664c" strokeWidth="3.4" strokeLinecap="butt" />
      <path
        d="M5.5 10c2.6 6 10.4 6 13 0"
        fill="none"
        stroke="#f6efe2"
        strokeWidth="3.4"
        strokeDasharray="1.8 1.8"
        strokeLinecap="butt"
      />
    </>
  ),
  citrus_crate: (
    <>
      <circle cx="8" cy="11" r="2.7" fill="#f08a24" stroke="#c4661a" />
      <circle cx="12.6" cy="10.4" r="2.7" fill="#f6a12e" stroke="#c4661a" />
      <ellipse cx="17" cy="11.2" rx="2.5" ry="2.1" fill="#f2d33c" stroke="#c4a31a" />
      <path d="M12.6 7.7c.8-1.3 2-1.5 2.7-1.1-.4 1-1.5 1.5-2.7 1.1z" fill="#4d7d3c" />
      <path d="M4 12.5h16v8H4z" fill="#d1a26e" stroke="#7a5236" />
      <path d="M4 15.2h16M4 17.9h16" stroke="#7a5236" strokeOpacity=".55" />
      <path d="M9 13.8h6" stroke="#7a5236" strokeWidth="1.4" />
    </>
  ),
  pumpkin_stack: (
    <>
      <ellipse cx="12" cy="16.6" rx="7.6" ry="4.4" fill="#e07a2a" stroke="#a3501a" />
      <path d="M12 12.3v8.6M8.2 13c-1 2.4-1 5 0 7.3M15.8 13c1 2.4 1 5 0 7.3" fill="none" stroke="#a3501a" strokeOpacity=".7" />
      <ellipse cx="12.4" cy="9.6" rx="4.3" ry="3" fill="#f0a443" stroke="#a3501a" />
      <path d="M10.6 7c-.5 1.6-.5 3.5 0 5.2M14.2 7c.5 1.6.5 3.5 0 5.2" fill="none" stroke="#a3501a" strokeOpacity=".6" />
      <path d="M12.4 6.8V4.9l1.3-.9" stroke="#5c6b35" strokeWidth="1.4" />
      <path d="M13.6 5.6c1.2-.8 2.5-.6 3 .2-.9.7-2.1.6-3-.2z" fill="#6a8a3a" />
    </>
  ),
  leaf_pile: (
    <>
      <path d="M2.5 19.8c1-4.2 4.6-7.6 9.5-7.6s8.5 3.4 9.5 7.6z" fill="#c8662e" stroke="#8a3e1a" />
      <g stroke="none">
        <ellipse cx="7.5" cy="16.6" rx="1.8" ry="1" fill="#e9a23b" transform="rotate(-25 7.5 16.6)" />
        <ellipse cx="11.6" cy="14.3" rx="1.8" ry="1" fill="#d9472e" transform="rotate(20 11.6 14.3)" />
        <ellipse cx="15.8" cy="16.2" rx="1.8" ry="1" fill="#f0c04a" transform="rotate(-10 15.8 16.2)" />
        <ellipse cx="12.4" cy="18.2" rx="1.8" ry="1" fill="#a8452a" transform="rotate(35 12.4 18.2)" />
        <ellipse cx="18" cy="18.8" rx="1.5" ry=".9" fill="#e9a23b" transform="rotate(15 18 18.8)" />
        <ellipse cx="5.4" cy="19" rx="1.5" ry=".9" fill="#d9472e" transform="rotate(-40 5.4 19)" />
      </g>
      <ellipse cx="17.5" cy="7.5" rx="1.9" ry="1" fill="#e9a23b" transform="rotate(30 17.5 7.5)" />
      <ellipse cx="6.5" cy="9" rx="1.6" ry=".9" fill="#d9472e" transform="rotate(-30 6.5 9)" />
    </>
  ),
  wheelbarrow: (
    <>
      <circle cx="9.4" cy="9.6" r="2.2" fill="#e07a2a" stroke="#a3501a" strokeWidth=".9" />
      <circle cx="13.3" cy="9.9" r="2" fill="#e8c14a" stroke="#b08a1a" strokeWidth=".9" />
      <ellipse cx="6.4" cy="10.3" rx="1.9" ry="1.5" fill="#6f8f3f" stroke="#4a6a2a" strokeWidth=".9" />
      <path d="M3.8 11h13.4l-2.2 5H6.4z" fill="#4f7f84" stroke="#2f5254" />
      <path d="M16.3 12.2l5 2.6M13.8 16l1.6 4.6" stroke="#7a5236" strokeWidth="1.6" />
      <circle cx="6.8" cy="18" r="2.7" fill="#5c5f66" stroke="#3b3a3e" />
      <circle cx="6.8" cy="18" r=".8" fill="#c4c0b8" />
    </>
  ),
  frosted_evergreen: (
    <>
      <path d="M12 2.8l4.8 5.8h-2l3.4 4.8h-3l2.2 3.4H6.6l2.2-3.4h-3l3.4-4.8h-2z" fill="#3f6b45" stroke="#2a4a30" />
      <path d="M10 7.4l2-1.6 2 1.6M8.6 12.3l3.4-1.5 3.4 1.5M7.6 15.9l4.4-1.5 4.4 1.5" fill="none" stroke="#f4f8fb" strokeWidth="1.4" />
      <circle cx="12" cy="3.3" r=".9" fill="#f4f8fb" />
      <path d="M8.2 16.8h7.6l-1 4.4H9.2z" fill="#b5523a" stroke="#6e3122" />
      <path d="M7.8 16.8h8.4" stroke="#6e3122" strokeWidth="1.4" />
    </>
  ),
  brazier: (
    <>
      <path d="M12 3.6c2.6 3 3.6 5.2 2.6 8.6H9.4c-1-3.4 0-5.6 2.6-8.6z" fill="#f4a02c" />
      <path d="M8.4 6.8c1.1 1.4 1.4 3 .8 5.4M15.8 7.2c-.9 1.3-1.2 2.8-.7 5" fill="none" stroke="#f08a24" strokeWidth="1.4" />
      <path d="M12 7.2c1.2 1.6 1.6 3 1 5h-2c-.6-2 0-3.4 1-5z" fill="#ffe08a" />
      <path d="M7.4 20.8l2-5.6M16.6 20.8l-2-5.6M12 20.8v-5.6" stroke="#3b3a3e" strokeWidth="1.4" />
      <path d="M5 12h14c-.5 2.6-3 4-7 4s-6.5-1.4-7-4z" fill="#4a4f57" stroke="#2e3236" />
      <path d="M4.6 12h14.8" stroke="#2e3236" strokeWidth="1.6" />
    </>
  ),
  woodpile: (
    <>
      <g fill="#c99a6a" stroke="#7a5236">
        <circle cx="6.5" cy="18" r="2.6" />
        <circle cx="12" cy="18" r="2.6" />
        <circle cx="17.5" cy="18" r="2.6" />
        <circle cx="9.25" cy="13.4" r="2.6" />
        <circle cx="14.75" cy="13.4" r="2.6" />
        <circle cx="12" cy="8.8" r="2.6" />
      </g>
      <g fill="none" stroke="#a37a4f" strokeWidth=".9">
        <circle cx="6.5" cy="18" r="1.2" />
        <circle cx="12" cy="18" r="1.2" />
        <circle cx="17.5" cy="18" r="1.2" />
        <circle cx="9.25" cy="13.4" r="1.2" />
        <circle cx="14.75" cy="13.4" r="1.2" />
        <circle cx="12" cy="8.8" r="1.2" />
      </g>
    </>
  ),
  mailbox: (
    <>
      <path d="M11 21V12.5" stroke="#7a5236" strokeWidth="2.2" />
      <path d="M4.5 12.5V8a3.5 3.5 0 0 1 3.5-3.5h8A3.5 3.5 0 0 1 19.5 8v4.5z" fill="#5f7a68" stroke="#3f5446" />
      <path d="M8 4.5A3.5 3.5 0 0 1 11.5 8v4.5" fill="none" stroke="#3f5446" />
      <path d="M16.5 10V2.8h3v2.6h-3" fill="#b5583c" stroke="#7e3a26" strokeWidth="1" />
      <path d="M7 21c0-2 1.6-3 4-3s4 1 4 3" fill="#5b8a45" />
      <circle cx="8" cy="18.5" r="1" fill="#f6f1e4" />
      <circle cx="14" cy="18.2" r="1" fill="#f6f1e4" />
    </>
  ),
  garden_chair: (
    <>
      <path d="M7 21V3.5M17 21V3.5" stroke="#8a5f3a" strokeWidth="1.8" />
      <path d="M7 4.5h10v3H7zM10 7.5v4.5M14 7.5v4.5" fill="#c08a58" stroke="#8a5f3a" />
      <path d="M5.5 12.5h13v2.5h-13z" fill="#e2d6bd" stroke="#a89978" />
      <path d="M7 18h10" stroke="#8a5f3a" />
    </>
  ),
  garden_table: (
    <>
      <ellipse cx="12" cy="9.5" rx="9" ry="3.2" fill="#c08a58" stroke="#7a5236" />
      <path d="M7 10.5L5.5 21M17 10.5l1.5 10.5M10 12.5l-.5 8.5M14 12.5l.5 8.5" stroke="#7a5236" strokeWidth="1.6" />
      <path d="M10.5 9.2h3l-.4-2.2h-2.2z" fill="#bf6f48" />
      <circle cx="12" cy="6" r="1.8" fill="#5f7f45" />
    </>
  ),
  picnic_blanket: (
    <>
      <path d="M2.5 15.5L8 9.5h13.5L16 15.5z" fill="#f3ecdc" stroke="#7d9a7f" />
      <path d="M5.2 12.5h13.6M11 9.5l-3.2 6M15.5 9.5L12 15.5M7 9.5l2-2" stroke="#7d9a7f" strokeWidth="1.6" />
      <path d="M12.5 6.5h6.5v4.5h-6.5z" fill="#cf9f5e" stroke="#7a5236" />
      <path d="M13.5 6.5c0-2.4 4.5-2.4 4.5 0" fill="none" stroke="#7a5236" />
    </>
  ),
  moth_sheet: (
    <>
      <path d="M4 4.5v16M20 4.5v16" stroke="#a87e50" strokeWidth="1.5" />
      <path d="M4 5.5c5.3 1 10.7 1 16 0" fill="none" stroke="#b8a27c" />
      <path d="M5.5 6.3c4.3.6 8.7.6 13 0V17l-6.5 3-6.5-3z" fill="#f3ecdc" stroke="#9c9480" />
      <path d="M10 10.5l-1.6-1 .4 2.2zM10 10.5l1.6-1-.4 2.2zM14 13.5l-1.4-.9.3 1.9zM14 13.5l1.4-.9-.3 1.9z" fill="#8a6442" />
      <circle cx="17" cy="9.5" r="1.4" fill="#ffd98a" stroke="#c8a04a" />
    </>
  ),
  beeswax_candles: (
    <>
      <path d="M4 17.5h16v3.5H4z" fill="#8a6440" stroke="#4e3b2b" />
      <path d="M5.5 17.5c2-.8 11-.8 13 0" fill="none" stroke="#b48a5c" />
      <path d="M3.5 16.5h17l-1 1.6h-15z" fill="#3c434d" stroke="#2f3236" />
      <path d="M6.5 16.5V9.5h3.4v7zM10.6 16.5v-5h3v5zM14.4 16.5v-3.4h2.8v3.4z" fill="#d9a441" stroke="#8c6420" />
      <path d="M7.4 9.5v2M13 11.5v1.4M16 13.1v1.2" stroke="#edc66a" strokeWidth="1.1" />
      <path d="M8.2 9.3c-1-1.2-.4-2.6 0-3.6.5 1 1.1 2.4 0 3.6zM12.1 11.3c-.9-1-.3-2.2 0-3 .4.8 1 2 0 3zM15.8 12.9c-.8-.9-.3-1.9 0-2.6.4.7.8 1.7 0 2.6z" fill="#ffd36a" stroke="#e0441a" strokeWidth=".8" />
    </>
  ),
  sky_watch: (
    <>
      <path d="M1.5 18.5L6 13h10l-3.5 5.5z" fill="#3a4b7c" stroke="#e8dcc0" />
      <path d="M4.5 16h9.5M9 13l-2.6 5.5" stroke="#26304f" strokeWidth="1.2" />
      <path d="M18 13l-3 8M18 13l3 8M18 13v8" stroke="#a87e50" strokeWidth="1.3" />
      <path d="M14.5 12.5l7-8" stroke="#24324f" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M15.6 11.3l1 .9M19.8 6.4l1 .9" stroke="#c8a04a" strokeWidth="1.2" />
    </>
  ),
  raised_bed: (
    <>
      <path d="M2.5 13.5h19v6h-19z" fill="#c08a58" stroke="#7a5236" />
      <path d="M2.5 16.5h19" stroke="#7a5236" strokeOpacity=".6" />
      <path d="M3.5 13.5h17" stroke="#4a3426" strokeWidth="1.6" />
      <circle cx="6.5" cy="11.2" r="2.4" fill="#8ab356" stroke="#5f8a3a" />
      <circle cx="12" cy="11" r="2.4" fill="#7b4a5a" stroke="#5a3240" />
      <path d="M16.5 13V8.5M18.5 13l1-4.2M14.8 13l-.8-4" stroke="#3a6a32" strokeWidth="1.4" />
    </>
  ),
  watering_can_stand: (
    <>
      <path d="M4 21l3-14M20 21L17 7M5 16h14M6.2 10.5h11.6" stroke="#8a6a4f" strokeWidth="1.6" />
      <path d="M8 10.5V5.5h5.5v5" fill="#a9b1b5" stroke="#6f777b" />
      <path d="M13.5 9L17 5" stroke="#6f777b" strokeWidth="1.3" />
      <path d="M9 5.5c0-1.8 3.5-1.8 3.5 0" fill="none" stroke="#6f777b" />
      <path d="M10 16v-3.5h4.5V16" fill="#7d9a86" stroke="#55705d" />
    </>
  ),
  adirondack_chair: (
    <>
      <path d="M7 14.5l1.5-11M10 14l.6-11.5M13 14l.3-11.8M16 14.5l-.2-11.3" stroke="#7c957f" strokeWidth="2.6" />
      <path d="M3 13h18" stroke="#8aa38c" strokeWidth="2.4" />
      <path d="M5 13v8M19 13v8M6 17.5h12" stroke="#6f8a72" strokeWidth="1.8" />
    </>
  ),
  large_planter: (
    <>
      <circle cx="12" cy="8" r="5.5" fill="#3f6b35" stroke="#2f5228" />
      <path d="M9.5 6.5c.8-.9 2-1.3 3.2-1" stroke="#5b8a45" fill="none" />
      <path d="M12 13.5v1.5" stroke="#5e4632" strokeWidth="1.6" />
      <path d="M6 15h12v6H6z" fill="#7d8f84" stroke="#55665b" />
      <path d="M5.5 14.5h13M9 15v6M12 15v6M15 15v6" stroke="#55665b" strokeOpacity=".7" />
    </>
  ),
  bird_feeder: (
    <>
      <path d="M12 21V4M12 5c-2-1.6-4.5-1.6-6 0M12 5c2-1.6 4.5-1.6 6 0" fill="none" stroke="#2e3236" strokeWidth="1.5" />
      <path d="M6 5.5v2.5M18 5.5v3" stroke="#2e3236" strokeWidth=".8" />
      <path d="M4.6 8h2.8v7H4.6z" fill="#c9a46a" stroke="#5f7a68" />
      <path d="M4 15h4" stroke="#5f7a68" strokeWidth="1.4" />
      <path d="M15.8 11h4.4v3.5h-4.4z" fill="#e2d1aa" stroke="#7a5236" />
      <path d="M15 11.2l3-2.6 3 2.6" fill="#5f7a68" stroke="#3f5446" />
    </>
  ),
  nest_box: (
    <>
      <path d="M12 21V15" stroke="#8a9096" strokeWidth="1.6" />
      <path d="M7 16.5l5-2.5 5 2.5" fill="#c7ccd1" stroke="#7d848a" strokeWidth=".9" />
      <path d="M8 6.5h8v8H8z" fill="#c08a58" stroke="#7a5236" />
      <path d="M6.5 6.8l11-2.3" stroke="#6a4a30" strokeWidth="1.9" />
      <circle cx="12" cy="9.3" r="1.5" fill="#24180f" />
    </>
  ),
  bee_hotel: (
    <>
      <path d="M12 21v-6" stroke="#8a6646" strokeWidth="1.8" />
      <path d="M6 9h12v6H6z" fill="#c9a26e" stroke="#7a5236" />
      <path d="M5 9.4L12 4l7 5.4" fill="#7c6552" stroke="#55402f" />
      <path d="M12 9v6" stroke="#7a5236" />
      <g fill="#3a2a1e">
        <circle cx="7.9" cy="10.9" r=".75" />
        <circle cx="10.1" cy="10.9" r=".75" />
        <circle cx="7.9" cy="13.1" r=".75" />
        <circle cx="10.1" cy="13.1" r=".75" />
        <circle cx="13.9" cy="10.9" r=".75" />
        <circle cx="16.1" cy="13.1" r=".75" />
      </g>
      <g fill="#7a6048">
        <circle cx="16.1" cy="10.9" r=".75" />
        <circle cx="13.9" cy="13.1" r=".75" />
      </g>
    </>
  ),
  log_pile: (
    <>
      <path d="M5 11h14M6 15.5h12" stroke="#5f7a34" strokeWidth="5" strokeLinecap="round" />
      <circle cx="6.2" cy="17.4" r="2.6" fill="#e0cfae" stroke="#5a4434" />
      <circle cx="11.8" cy="17.4" r="2.6" fill="#e0cfae" stroke="#5a4434" />
      <circle cx="17.4" cy="17.4" r="2.6" fill="#e0cfae" stroke="#5a4434" />
      <circle cx="9" cy="12.6" r="2.4" fill="#e0cfae" stroke="#5a4434" />
      <circle cx="14.6" cy="12.6" r="2.4" fill="#e0cfae" stroke="#5a4434" />
    </>
  ),
  winter_feeder: (
    <>
      <path d="M12 21V11" stroke="#7f6247" strokeWidth="1.8" />
      <path d="M6.5 10.5h11" stroke="#9c7650" strokeWidth="1.8" />
      <path d="M8 10V6.5M16 10V6.5" stroke="#7f6247" strokeWidth="1.1" />
      <path d="M5.5 7L12 3.5 18.5 7" fill="#67766a" stroke="#465247" />
      <path d="M9 9.4h6" stroke="#c9a46a" strokeWidth="1.2" />
      <path d="M10.6 13.5h2.8v3h-2.8z" fill="#e6d6a8" stroke="#6e747c" strokeWidth=".8" />
    </>
  ),
  garden_barrow: (
    <>
      <path d="M3.5 10h12l-2 5.5h-8z" fill="#c08a58" stroke="#7a5236" />
      <path d="M5 10c1-2 4.5-2.5 7-1.5l1.5 1.5" fill="#5a3f2c" />
      <path d="M15 12.5l6 1.5M12.5 15.5l1.5 5" stroke="#7a5236" strokeWidth="1.6" />
      <circle cx="6" cy="17.5" r="3" fill="none" stroke="#8a5f3a" strokeWidth="1.6" />
      <path d="M6 14.5v6M3 17.5h6" stroke="#8a5f3a" strokeWidth=".9" />
      <circle cx="10" cy="8" r="1.7" fill="#bf6f48" />
    </>
  ),
  bistro_set: (
    <>
      <ellipse cx="12" cy="11" rx="4.5" ry="1.6" fill="#5f7a68" stroke="#3f5446" />
      <path d="M12 12.5V20M9.5 21h5" stroke="#3f5446" strokeWidth="1.4" />
      <path d="M3 6v15M3 14.5h3.5V21M3 8h2M3 10.5h2" stroke="#5f7a68" strokeWidth="1.4" />
      <path d="M21 6v15M21 14.5h-3.5V21M21 8h-2M21 10.5h-2" stroke="#5f7a68" strokeWidth="1.4" />
      <path d="M11 9.4h1.8V8h-1.8z" fill="#efe6d2" />
    </>
  ),
  trough_planter: (
    <>
      <path d="M2.5 13h19l-1 5h-17z" fill="#a98762" stroke="#6e5236" />
      <path d="M4.5 18v3M19.5 18v3" stroke="#6e5236" strokeWidth="1.6" />
      <path d="M5 13l-.5-5M7 13V6.5M9 13l.6-5.5M13 13l-.4-6M15 13V6M17 13l.6-5.5M19.5 13l.4-4.5" stroke="#7d8f62" />
      <g fill="#8a72b8">
        <ellipse cx="4.5" cy="7.5" rx=".8" ry="1.6" />
        <ellipse cx="7" cy="6" rx=".8" ry="1.6" />
        <ellipse cx="9.7" cy="7" rx=".8" ry="1.6" />
        <ellipse cx="12.5" cy="6.5" rx=".8" ry="1.6" />
        <ellipse cx="15" cy="5.5" rx=".8" ry="1.6" />
        <ellipse cx="17.7" cy="7" rx=".8" ry="1.6" />
        <ellipse cx="19.9" cy="8" rx=".8" ry="1.6" />
      </g>
    </>
  ),
  lantern_trio: (
    <>
      <path d="M3 21h18" stroke="#a59d8c" strokeWidth="1.6" />
      <path d="M5 9h6v11.5H5z" fill="#ffd97a" stroke="#2e3236" />
      <path d="M4.5 9L8 6l3.5 3z" fill="#2e3236" stroke="#2e3236" />
      <circle cx="8" cy="4.6" r="1.3" fill="none" stroke="#2e3236" />
      <path d="M13 13h5v7.5h-5z" fill="#ffd97a" stroke="#8a5f3a" />
      <path d="M12.5 13l3-2.5 3 2.5z" fill="#8a5f3a" stroke="#8a5f3a" />
      <path d="M8 9v11.5M15.5 13v7.5" stroke="#2e3236" strokeOpacity=".5" />
    </>
  ),
  parasol: (
    <>
      <path d="M2.5 10.5L12 3.5l9.5 7z" fill="#ece3cd" stroke="#a89978" />
      <path d="M12 3.5l-3 7M12 3.5l3 7" stroke="#a89978" />
      <path d="M2.5 10.5h19l-.4 1.5H2.9z" fill="#86a08a" stroke="#5f7a68" />
      <path d="M12 11v9" stroke="#b88a5a" strokeWidth="1.6" />
      <path d="M8.5 21h7" stroke="#2e3236" strokeWidth="2" />
    </>
  ),
  fire_pit: (
    <>
      <path d="M12 4c2.4 2.8 3.2 4.8 2.2 8H9.8c-1-3.2-.2-5.2 2.2-8z" fill="#f4a02c" />
      <path d="M12 7.5c1 1.4 1.4 2.8.8 4.5h-1.6c-.6-1.7-.2-3.1.8-4.5z" fill="#ffe08a" />
      <path d="M8 13l8-2.5M8 10.5l8 2.5" stroke="#3a2a1e" strokeWidth="1.6" />
      <path d="M3 15.5c0-1.8 4-3 9-3s9 1.2 9 3v2c0 1.8-4 3-9 3s-9-1.2-9-3z" fill="#a39a88" stroke="#6f6a5e" />
      <path d="M3 15.5c0 1.8 4 3 9 3s9-1.2 9-3M7 13.2v6.7M12 12.5v8M17 13.2v6.7" fill="none" stroke="#6f6a5e" />
    </>
  ),
  potting_bench: (
    <>
      <path d="M4 3.5v17.5M20 3.5v17.5" stroke="#7a5f42" strokeWidth="1.8" />
      <path d="M4 4.5h16v6H4z" fill="#a98762" stroke="#7a5f42" />
      <path d="M2.5 12h19v2h-19zM4 18.5h16" stroke="#7a5f42" strokeWidth="1.4" fill="#b8956d" />
      <path d="M6 10.2h2.6l-.3-2H6.3zM15.4 10.2H18l-.3-2h-2z" fill="#bf6f48" />
      <path d="M10 18.3h3l-.4-2.5h-2.2z" fill="#bf6f48" />
      <circle cx="16.7" cy="7.2" r="1.4" fill="#5b8a45" />
    </>
  ),
  bird_table: (
    <>
      <path d="M12 21V13M8.5 21h7" stroke="#8a6a4f" strokeWidth="1.8" />
      <path d="M5 11.5h14v1.8H5z" fill="#b08a62" stroke="#7a5f42" />
      <path d="M6.5 11.5V7M17.5 11.5V7" stroke="#7a5f42" strokeWidth="1.3" />
      <path d="M3.5 7.5L12 2.5l8.5 5z" fill="#6f8a76" stroke="#4d6354" />
      <circle cx="10" cy="10.6" r="1" fill="#b8402e" />
      <path d="M12.5 10.8h3" stroke="#c9a46a" strokeWidth="1.4" strokeDasharray=".6 .8" />
    </>
  ),
  string_lights: (
    <>
      <path d="M4 21V3.5M20 21V3.5" stroke="#8a6a4f" strokeWidth="1.8" />
      <path d="M4 5c4 5.5 12 5.5 16 0" fill="none" stroke="#2e3236" strokeWidth="1" />
      <g fill="#ffd97a" stroke="#b08a2a" strokeWidth=".7">
        <circle cx="7" cy="8.6" r="1.2" />
        <circle cx="10.2" cy="10.3" r="1.2" />
        <circle cx="13.8" cy="10.3" r="1.2" />
        <circle cx="17" cy="8.6" r="1.2" />
      </g>
      <path d="M2 21c0-2 1-3 2-3s2 1 2 3M18 21c0-2 1-3 2-3s2 1 2 3" fill="#8f6440" />
    </>
  ),
  sundial_planter: (
    <>
      <path d="M3 12.5h18c-.5 4-3.2 6.5-6 7v1.5H9V19.5c-2.8-.5-5.5-3-6-7z" fill="#cfc7b8" stroke="#7c7468" />
      <circle cx="6.5" cy="11.5" r="2.2" fill="#5f7f45" />
      <circle cx="17.5" cy="11.5" r="2.2" fill="#7a8f62" />
      <ellipse cx="12" cy="9" rx="4" ry="1.4" fill="#b08a55" stroke="#6e4f2c" />
      <path d="M11.4 9l3-3.5V9z" fill="#8a6a42" stroke="#5c4426" />
      <path d="M12 10.4v2" stroke="#a39a88" strokeWidth="1.8" />
      <circle cx="5.5" cy="10.5" r=".6" fill="#c9b3e0" />
      <circle cx="18.2" cy="10.8" r=".6" fill="#f4f0e6" />
    </>
  ),
  porch_swing: (
    <>
      <path d="M2.5 21l3-17.5L8.5 21M15.5 21l3-17.5 3 17.5M3 3.5h18" stroke="#a77a4c" strokeWidth="1.6" fill="none" />
      <path d="M7.5 3.5v9M16.5 3.5v9" stroke="#c4a364" />
      <path d="M7 9h10v4.5H7z" fill="#c99a66" stroke="#8a5f3a" />
      <path d="M6.5 13.5h11v2h-11z" fill="#dccfb4" stroke="#a89978" />
      <path d="M8 10.5h2.5v2.5H8z" fill="#86a08a" />
    </>
  ),
  heron_statue: (
    <>
      <path d="M7.5 17h9v4.5h-9z" fill="#a59d8c" stroke="#6f6a5e" />
      <path d="M11 17l.6-3.5M13 17l-.4-3.5" stroke="#8a867c" />
      <path d="M8.5 11c0-2 2-3 4-3 2.2 0 3.5 1.5 3.5 3s-1.5 2.6-3.5 2.6c-2 0-3-.6-4-2.6z" fill="#cfcabd" stroke="#8a867c" />
      <path d="M10.5 9c-.8-1.8-.2-3.4 1-4.5s1-2.3.3-2.8" fill="none" stroke="#cfcabd" strokeWidth="1.8" />
      <path d="M11.8 1.8l4.5.9-4.3.6" fill="#8a867c" stroke="#8a867c" strokeWidth=".8" />
    </>
  ),
  hammock_stand: (
    <>
      <path d="M2.5 5c1 9 4 14 9.5 14s8.5-5 9.5-14" fill="none" stroke="#b07c4f" strokeWidth="1.8" />
      <path d="M2.5 5L5.5 11M21.5 5l-3 6" stroke="#c4a364" />
      <path d="M5.5 11c2.5 4 10.5 4 13 0" fill="#efe6d2" stroke="#c4a364" strokeWidth="1.2" />
      <path d="M8 13.6v1.4M11 14.6V16M14 14.6V16M17 13.2v1.4" stroke="#c4a364" strokeWidth=".8" />
      <path d="M6 21h3M15 21h3" stroke="#b07c4f" strokeWidth="1.8" />
    </>
  ),
  armillary: (
    <>
      <circle cx="12" cy="8" r="5.5" fill="none" stroke="#8a6a42" strokeWidth="1.3" />
      <ellipse cx="12" cy="8" rx="5.5" ry="1.8" fill="none" stroke="#8a6a42" />
      <ellipse cx="12" cy="8" rx="5.4" ry="1.9" fill="none" stroke="#7d8a6a" strokeWidth="1.4" transform="rotate(-25 12 8)" />
      <path d="M8.4 12.2l7.2-8.4" stroke="#5c4426" />
      <path d="M15.6 3.8l-1.8.4M15.6 3.8l-.3 1.8" stroke="#5c4426" />
      <path d="M10 15h4l-.6 3.5h-2.8zM8 21h8l-1-2.5H9z" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M12 13.5V15" stroke="#8a6a42" strokeWidth="1.4" />
    </>
  ),
  pergola: (
    <>
      <path d="M5 21V7M19 21V7" stroke="#a2734a" strokeWidth="2" />
      <path d="M2.5 7h19" stroke="#a2734a" strokeWidth="2.2" />
      <path d="M4 4.5v2.5M8 4.5v2.5M12 4.5v2.5M16 4.5v2.5M20 4.5v2.5" stroke="#b08356" strokeWidth="1.6" />
      <g fill="#4d7d3c">
        <ellipse cx="6.5" cy="5" rx="1.6" ry="1" />
        <ellipse cx="10" cy="4.3" rx="1.6" ry="1" />
        <ellipse cx="14.5" cy="5.2" rx="1.6" ry="1" />
        <ellipse cx="4" cy="11" rx="1" ry="1.6" />
        <ellipse cx="6" cy="15" rx="1" ry="1.6" />
        <ellipse cx="18" cy="12.5" rx="1" ry="1.6" />
      </g>
      <circle cx="12" cy="5.8" r=".9" fill="#f6e4dc" />
      <circle cx="4.6" cy="13" r=".9" fill="#eec2b6" />
    </>
  ),
  fountain: (
    <>
      <path d="M2.5 16h19v2.5c0 1.5-4.3 2.5-9.5 2.5s-9.5-1-9.5-2.5z" fill="#cfc7b8" stroke="#7c7468" />
      <ellipse cx="12" cy="16" rx="9.5" ry="2" fill="#4f7f84" stroke="#7c7468" />
      <path d="M11 16V9.5h2V16" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M6.5 9.5h11c-.5 1.5-2.5 2.2-5.5 2.2s-5-.7-5.5-2.2z" fill="#cfc7b8" stroke="#7c7468" />
      <path d="M7 10.5c-.8 1.5-1.2 3-1.2 5M17 10.5c.8 1.5 1.2 3 1.2 5M12 3.5c-2.4.4-3.6 2.5-3.6 6M12 3.5c2.4.4 3.6 2.5 3.6 6" fill="none" stroke="#7fb0bd" />
    </>
  ),
  gazebo: (
    <>
      <path d="M2.5 9.5L12 3l9.5 6.5z" fill="#5b7262" stroke="#3f5446" />
      <path d="M12 3V1.5" stroke="#8a6a42" strokeWidth="1.4" />
      <path d="M4.5 9.5V19M9 9.5V19M15 9.5V19M19.5 9.5V19" stroke="#ece5d6" strokeWidth="1.6" />
      <path d="M4.5 9.5V19M19.5 9.5V19" stroke="#b5ab98" strokeWidth=".6" />
      <path d="M4.5 14.5H9M15 14.5h4.5M5.8 14.5V19M7.5 14.5V19M16.5 14.5V19M18 14.5V19" stroke="#b5ab98" />
      <path d="M2.5 19h19v2h-19z" fill="#b88a5a" stroke="#7a5236" />
    </>
  ),
}

export function DecorationIcon({ item, size = 40, ...props }: IconProps & { item: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {DECORATIONS[item] ?? <circle cx="12" cy="12" r="7" fill="#c99a6a" />}
    </svg>
  )
}
