import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { AlertTriangle, ClipboardPen, Gauge, Home, LayoutGrid, Menu, MonitorPlay, Settings2, Timer, Trophy, Users, Wifi, X } from 'lucide-react'
import type { Category, Match, RobotState } from '../lib/types'
import { elapsedMs, useLookups, useTick } from '../lib/data'
import { fmtClock, stageLabel } from '../lib/logic'

type L = ReturnType<typeof useLookups>

const NAV = [
  { to: '/register', label: 'Register', icon: ClipboardPen },
  { to: '/groups', label: 'Groups', icon: LayoutGrid },
  { to: '/live', label: 'Live', icon: MonitorPlay },
  { to: '/next', label: 'My next match', icon: Users },
  { to: '/bracket', label: 'Knockout', icon: Trophy },
  { to: '/referee', label: 'Referee', icon: Timer },
  { to: '/admin', label: 'Admin', icon: Settings2 },
]

export function TopBar({ online }: { online: boolean }) {
  return (
    <header className="topbar">
      <NavLink to="/" className="brand" aria-label="STEM4U home">STEM<b>4U</b></NavLink>
      <nav className="nav" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} title={label}><Icon aria-hidden /><span>{label}</span></NavLink>
        ))}
      </nav>
      <div className={'net' + (online ? '' : ' off')} role="status"><i />{online ? 'Live' : 'Offline · retrying'}</div>
    </header>
  )
}

/** Phone-only bottom tab bar with the pages parents use most, plus a More sheet. */
const TABS = [
  { to: '/live', label: 'Live', icon: MonitorPlay },
  { to: '/next', label: 'My match', icon: Users },
  { to: '/groups', label: 'Groups', icon: LayoutGrid },
  { to: '/bracket', label: 'Knockout', icon: Trophy },
]
const MORE = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/register', label: 'Register teams', icon: ClipboardPen },
  { to: '/referee', label: 'Referee console', icon: Timer },
  { to: '/admin', label: 'Admin', icon: Settings2 },
]
export function MobileTabBar() {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  const moreActive = MORE.some((m) => m.to === loc.pathname)
  return (
    <>
      {open && (
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <nav className="sheet" aria-label="More pages" onClick={(e) => e.stopPropagation()}>
            {MORE.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end className="sheet-row"><Icon aria-hidden /><span>{label}</span></NavLink>
            ))}
          </nav>
        </div>
      )}
      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to}><Icon aria-hidden /><span>{label}</span></NavLink>
        ))}
        <button className={moreActive || open ? 'active' : ''} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X aria-hidden /> : <Menu aria-hidden />}<span>More</span>
        </button>
      </nav>
    </>
  )
}

export function PageHead({ title, tone = '', children, actions }: { title: string; tone?: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1 className={'ribbon ' + tone}><span>{title}</span></h1>
        {children && <p>{children}</p>}
      </div>
      {actions}
    </div>
  )
}

export function CatChips({ cat }: { cat?: Category }) {
  if (!cat) return null
  return (
    <>
      <span className={'chip ' + cat.sport}>{cat.sport === 'sumo' ? 'Sumo' : 'Soccer'}</span>
      <span className={'chip ' + cat.motor}>{cat.motor === 'yellow' ? 'Yellow Motor' : 'Advanced Motor'}</span>
    </>
  )
}

export function CategoryTabs({ cats, value, onChange, counts }: {
  cats: Category[]; value: string; onChange: (c: string) => void; counts?: Record<string, number>
}) {
  return (
    <div className="tabs" role="group" aria-label="Category">
      {cats.map((c) => (
        <button key={c.code} className={c.sport} aria-pressed={value === c.code} onClick={() => onChange(c.code)}>
          <i className={'dot ' + c.sport} />{c.name}{counts ? <span className="count">{counts[c.code] ?? 0}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function StatusChip({ m }: { m: Match }) {
  if (m.status === 'live') return <span className="chip solid-live">Live</span>
  if (m.status === 'called') return <span className="chip solid-called">Called</span>
  if (m.status === 'done') return <span className="chip">{m.walkover ? 'Walkover' : 'Full time'}</span>
  return <span className="chip">Waiting</span>
}

export function stageText(m: Match, L: L) {
  return m.stage === 'group' ? `Group ${L.group.get(m.group_id ?? '')?.name ?? ''}` : stageLabel(m.stage)
}

export function MatchMeta({ m, L }: { m: Match; L: L }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <CatChips cat={L.category.get(m.category)} />
      <span className="chip">{stageText(m, L)}</span>
    </span>
  )
}

/** Scoreboard rows: one line per team, score on the right. Used on station cards and the TV. */
export function ScoreRows({ m, L }: { m: Match; L: L }) {
  const done = m.status === 'done'
  return (
    <div className="srows">
      {(['a', 'b'] as const).map((s) => {
        const id = s === 'a' ? m.team_a : m.team_b
        const lead = done ? m.winner === s : (s === 'a' ? m.score_a > m.score_b : m.score_b > m.score_a)
        return (
          <div key={s} className={'srow ' + s + (lead ? ' lead' : '')}>
            <i className={'corner ' + s} aria-hidden />
            <div className="who"><b>{L.teamName(id)}</b><small>{L.schoolOf(id)}</small></div>
            <span className="score">{m.status === 'pending' ? '' : s === 'a' ? m.score_a : m.score_b}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Blue corner (team A) vs red corner (team B). */
export function Matchup({ m, L, compact = false }: { m: Match; L: L; compact?: boolean }) {
  const done = m.status === 'done'
  const side = (s: 'a' | 'b') => {
    const id = s === 'a' ? m.team_a : m.team_b
    const cls = 'team' + (s === 'b' ? ' right' : '') + (done && m.winner === s ? ' win' : '') + (done && m.winner && m.winner !== 'draw' && m.winner !== s ? ' lose' : '')
    return (
      <div className={cls}>
        <div className="nm"><i className={'corner ' + s} aria-hidden /><span>{L.teamName(id)}</span></div>
        {!compact && <small>{L.schoolOf(id)}</small>}
      </div>
    )
  }
  return (
    <div className={'vs' + (compact ? ' compact' : '')}>
      {side('a')}
      {m.status === 'pending'
        ? <span className="vs-word">vs</span>
        : <span className="score">{m.score_a}<span className="sep">–</span>{m.score_b}</span>}
      {side('b')}
    </div>
  )
}

/** Live clock. Counts down from the target, then shows overtime in red. Reference only. */
export function Clock({ m, offset, className = '' }: { m: Match; offset: number; className?: string }) {
  useTick(m.timer_running ? 200 : 1000)
  const el = elapsedMs(m, offset)
  const shown = m.timer_target_ms > 0 ? m.timer_target_ms - el : el
  const cls = m.timer_target_ms > 0 ? (shown < 0 ? 'over' : shown < 30000 ? 'low' : '') : ''
  return <span className={`clock ${cls} ${className}`} aria-live="off">{fmtClock(shown)}</span>
}

export function Loading() {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 4000); return () => window.clearTimeout(t) }, [])
  return (
    <div className="page">
      <div className="empty">
        {slow ? <Wifi aria-hidden /> : <Gauge aria-hidden />}
        <b>{slow ? 'Still connecting…' : 'Loading…'}</b>
        {slow && <span className="small">Check this device's internet. The page will update by itself once it's back.</span>}
      </div>
    </div>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty">{icon}<b>{title}</b>{children && <span className="small">{children}</span>}</div>
}

export function ErrorBox({ error }: { error: string | null }) {
  return error ? <div className="alert err" role="alert"><AlertTriangle aria-hidden /><span>{error}</span></div> : null
}

export function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="panel modal" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  )
}

/** Wraps an async action with busy + error state. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null)
    try { await fn(); return true } catch (e) { setError((e as Error).message); return false } finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}

export const ROBOTS = { a: ['a1', 'a2', 'a3'], b: ['b1', 'b2', 'b3'] } as const

/** Milliseconds left in a robot's 1-minute timeout (0 when not in timeout). */
export function penaltyLeft(r: RobotState | undefined, offset: number) {
  if (!r?.until) return 0
  return Math.max(0, new Date(r.until).getTime() - (Date.now() + offset))
}

/** Countdown for a robot in timeout. */
export function PenaltyClock({ r, offset }: { r?: RobotState; offset: number }) {
  useTick(250)
  return <span className="tnum">{fmtClock(penaltyLeft(r, offset))}</span>
}

/** Chips for robots currently sitting out (soccer). Shown on live screens. */
export function RobotsOut({ m, offset }: { m: Match; offset: number }) {
  useTick(500)
  const out = [...ROBOTS.a, ...ROBOTS.b].filter((k) => penaltyLeft(m.robots?.[k], offset) > 0)
  if (!out.length) return null
  return (
    <div className="row" style={{ gap: 6 }}>
      {out.map((k) => (
        <span key={k} className="chip penalty"><i className={'corner ' + k[0]} />{k[0] === 'a' ? 'Blue' : 'Red'} robot {k[1]} out · {fmtClock(penaltyLeft(m.robots[k], offset))}</span>
      ))}
    </div>
  )
}
