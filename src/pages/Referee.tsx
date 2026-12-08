import { useState } from 'react'
import { ChevronDown, ChevronUp, CircleDot, Goal, Lock, Megaphone, Pause, Play, RotateCcw, Undo2 } from 'lucide-react'
import type { PageProps } from '../App'
import { useLookups, useServerOffset } from '../lib/data'
import { awaitingCheckIn, busyTeams, queueFor } from '../lib/logic'
import { pinRpc } from '../lib/supabase'
import { Clock, ErrorBox, Loading, MatchMeta, Matchup, Modal, PageHead, PenaltyClock, ROBOTS, penaltyLeft, useAction } from '../components/ui'
import { useTick } from '../lib/data'
import { PinGate } from '../components/PinGate'
import type { Match, Station } from '../lib/types'

const SUMO_ROUND = 150_000
const SOCCER_MATCH = 600_000
const SOCCER_EXTRA = 300_000

export default function Referee(props: PageProps) {
  return <PinGate title="Referee">{(logout) => <Console {...props} logout={logout} />}</PinGate>
}

function Console({ db, loading, refresh, logout }: PageProps & { logout: () => void }) {
  const [stationId, setStationId] = useState<number>(() => Number(localStorage.getItem('stem4u_station')) || 0)
  const choose = (id: number) => { setStationId(id); localStorage.setItem('stem4u_station', String(id)) }
  const station = db.stations.find((s) => s.id === stationId)
  if (loading) return <Loading />

  if (!station) {
    return (
      <div className="page narrow">
        <PageHead title="Pick your station" tone="blue" actions={<button className="btn sm ghost" onClick={logout}><Lock aria-hidden />Lock</button>}>
          This phone remembers it. You only see matches for this station.
        </PageHead>
        <div className="link-list">
          {db.stations.map((s) => (
            <button key={s.id} className="link-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', opacity: s.active ? 1 : 0.5 }} onClick={() => choose(s.id)}>
              <span className={'ic ' + (s.sport === 'sumo' ? 'red' : 'green')}>{s.sport === 'sumo' ? <CircleDot aria-hidden /> : <Goal aria-hidden />}</span>
              <span><b>{s.name}</b><small>{s.active ? (s.sport === 'sumo' ? 'Sumo matches, both motor classes' : 'Soccer matches, both motor classes') : 'Switched off in Admin'}</small></span>
              <span />
            </button>
          ))}
        </div>
      </div>
    )
  }
  return <StationConsole db={db} refresh={refresh} station={station} onChange={() => choose(0)} logout={logout} />
}

function StationConsole({ db, refresh, station, onChange, logout }: { db: PageProps['db']; refresh: () => void; station: Station; onChange: () => void; logout: () => void }) {
  const L = useLookups(db)
  const offset = useServerOffset()
  const { busy, error, run } = useAction()
  const act = (fn: string, args: Record<string, unknown>) => run(async () => { await pinRpc(fn, args); refresh() })

  const match = db.matches.find((m) => m.station_id === station.id && (m.status === 'called' || m.status === 'live'))
  const lastDone = db.matches.filter((m) => m.station_id === station.id && m.status === 'done').sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''))[0]
  const busySet = busyTeams(db.matches)
  const sportOf = (c: string) => L.category.get(c)?.sport
  const queue = queueFor(station.sport, db.matches, sportOf, L.checkedIn)
  const waiting = awaitingCheckIn(station.sport, db.matches, sportOf, L.checkedIn).length
  const ready = queue.filter((m) => !busySet.has(m.team_a!) && !busySet.has(m.team_b!))

  return (
    <div className="page">
      <PageHead title={station.name} tone={station.sport === 'soccer' ? 'green' : ''} actions={
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm" onClick={onChange}>Change station</button>
          <button className="btn sm ghost" onClick={logout} aria-label="Lock this device"><Lock aria-hidden /></button>
        </div>
      } />
      {!station.active && <div className="alert err" style={{ marginBottom: 14 }}><span>This station is switched off in Admin, so it can't call matches.</span></div>}
      <ErrorBox error={error} />

      {match ? (
        <MatchConsole key={match.id} m={match} L={L} offset={offset} busy={busy} act={act} />
      ) : (
        <div className="col fill">
          <button className="btn primary xl block" disabled={busy || ready.length === 0 || !station.active} onClick={() => act('call_next', { p_station: station.id })}>
            <Megaphone aria-hidden style={{ width: 26, height: 26 }} />{ready.length ? 'Call next match' : 'No match ready'}
          </button>
          {lastDone && (
            <div className="panel flat spread">
              <div style={{ flex: 1, minWidth: 220 }}><div className="small faint" style={{ marginBottom: 4 }}>Last result here{lastDone.walkover && ' · walkover'}</div><Matchup m={lastDone} L={L} compact /></div>
              <button className="btn sm" disabled={busy} onClick={() => { if (confirm('Undo this result and reopen the match?')) act('reopen_match', { p_match: lastDone.id }) }}><Undo2 aria-hidden />Undo result</button>
            </div>
          )}
          <div className={'panel col fill ' + station.sport}>
            <h3>Ready to play <span className="faint tnum">({ready.length})</span></h3>
            {ready.length === 0 && <div className="small muted">Every waiting team is playing on another station, or the round isn't finished yet. Check again in a moment.</div>}
            {waiting > 0 && <div className="small"><span className="chip warn">{waiting} {waiting === 1 ? 'match' : 'matches'} waiting for check-in</span> Ask the desk to check those teams in.</div>}
            <div className="stack-s list-scroll">
              {ready.slice(0, 20).map((m, i) => (
                <div key={m.id} className="spread" style={{ paddingBottom: 10, borderBottom: '1px solid rgba(120,170,255,.08)' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ marginBottom: 6 }}><MatchMeta m={m} L={L} /></div>
                    <Matchup m={m} L={L} compact />
                  </div>
                  {i === 0 ? <span className="chip yellow">Next up</span> : <button className="btn sm" disabled={busy || !station.active} onClick={() => act('assign_match', { p_match: m.id, p_station: station.id })}>Play this instead</button>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MatchConsole({ m, L, offset, busy, act }: {
  m: Match; L: ReturnType<typeof useLookups>; offset: number; busy: boolean
  act: (fn: string, args: Record<string, unknown>) => Promise<boolean>
}) {
  const cat = L.category.get(m.category)!
  const sumo = cat.sport === 'sumo'
  const [confirmWin, setConfirmWin] = useState<null | { winner: 'a' | 'b' | 'draw'; walkover: boolean }>(null)
  const [more, setMore] = useState(false)
  const isGroup = m.stage === 'group'
  const set = (patch: Record<string, unknown>) => act('ref_set', { p_match: m.id, p: patch })
  const timer = (action: string, label?: string, target?: number) => act('ref_timer', { p_match: m.id, p_action: action, p_label: label ?? null, p_target_ms: target ?? null })

  const recordRound = async (r: 'a' | 'b' | 'd') => {
    const rr = [...m.round_results, r]
    const ok = await set({ round_results: rr, score_a: rr.filter((x) => x === 'a').length, score_b: rr.filter((x) => x === 'b').length, status: 'live' })
    if (ok) await timer('reset', `Round ${rr.length + 1}`, SUMO_ROUND)
  }
  const undoRound = () => {
    const rr = m.round_results.slice(0, -1)
    return set({ round_results: rr, score_a: rr.filter((x) => x === 'a').length, score_b: rr.filter((x) => x === 'b').length })
  }
  // Sumo: best of 3 (first to 2); Sumo Advanced knockout: best of 5 (first to 3). Soccer: full 10 minutes, no goal limit.
  const winAt = m.category === 'sumo_adv' && m.stage !== 'group' ? 3 : 2
  const leader = sumo ? (m.score_a >= winAt ? 'a' : m.score_b >= winAt ? 'b' : null) : null
  const collide = (robot: string, action: string) => act('ref_collision', { p_match: m.id, p_robot: robot, p_action: action })
  const name = (s: 'a' | 'b') => L.teamName(s === 'a' ? m.team_a : m.team_b)
  const corner = (s: 'a' | 'b') => (s === 'a' ? 'Blue' : 'Red')

  const Side = ({ s }: { s: 'a' | 'b' }) => {
    const score = s === 'a' ? m.score_a : m.score_b
    const warn = s === 'a' ? m.warnings_a : m.warnings_b
    return (
      <div className={'panel ref-side ' + s}>
        <div className="corner-label">{corner(s)} corner</div>
        <div className="tname">{name(s)}</div>
        <div className="small faint">{L.schoolOf(s === 'a' ? m.team_a : m.team_b)}</div>
        <div className="big-score">{score}</div>
        <div className="small muted">{sumo ? 'rounds won' : 'goals'}</div>
        {!sumo && (
          <div className="row" style={{ justifyContent: 'center', marginTop: 12, gap: 8 }}>
            <button className="btn icon-btn" aria-label={`Remove goal from ${name(s)}`} disabled={busy || score === 0} onClick={() => set({ [`score_${s}`]: score - 1 })}>−</button>
            <button className={'btn lg ' + (s === 'a' ? 'primary' : 'red')} style={{ flex: 1, maxWidth: 160 }} disabled={busy} onClick={() => set({ [`score_${s}`]: score + 1, status: 'live' })}>+ Goal</button>
          </div>
        )}
        <hr className="divider" style={{ margin: '14px 0 10px' }} />
        {!sumo ? <RobotCounters s={s} /> : (
        <div className="stepper small" aria-label="Collision warnings">
          <span className="muted">Collision warnings</span>
          <button className="btn sm" aria-label="Remove warning" disabled={busy || warn === 0} onClick={() => set({ [`warnings_${s}`]: warn - 1 })}>−</button>
          <b style={{ color: warn ? 'var(--orange)' : undefined }}>{warn}</b>
          <button className="btn sm" aria-label="Add warning" disabled={busy} onClick={() => set({ [`warnings_${s}`]: warn + 1 })}>+</button>
        </div>
        )}
      </div>
    )
  }

  /** Soccer: 3 robots per team, each with its own collision count. Every 3rd collision = 1 minute outside the field. */
  const RobotCounters = ({ s }: { s: 'a' | 'b' }) => {
    useTick(500)
    return (
      <div className="robots" aria-label={`${corner(s)} robots`}>
        <div className="small muted" style={{ textAlign: 'center' }}>Collisions · 3 = 1 min out</div>
        {ROBOTS[s].map((k) => {
          const r = m.robots?.[k] ?? {}
          const out = penaltyLeft(r, offset) > 0
          const c = r.c ?? 0
          return out ? (
            <div key={k} className="robot out">
              <span className="rname">Robot {k[1]}</span>
              <span><span className="out-clock"><PenaltyClock r={r} offset={offset} /></span><span className="meta"> out of field</span></span>
              <span className="acts">
                <button className="btn sm" disabled={busy} onClick={() => collide(k, 'end_penalty')} title="Robot may return now">Back in</button>
                <button className="btn sm ghost" disabled={busy} aria-label="Undo this penalty" onClick={() => { if (confirm('Undo this penalty? The robot goes back to 2 collisions.')) collide(k, 'cancel_penalty') }}><Undo2 aria-hidden /></button>
              </span>
            </div>
          ) : (
            <div key={k} className="robot">
              <span className="rname">Robot {k[1]}</span>
              <span>
                <span className="pips" aria-label={`${c} of 3 collisions`}>{[0, 1, 2].map((i) => <i key={i} className={i < c ? 'on' : ''} />)}</span>
                {(r.n ?? 0) > 0 && <span className="meta"> · {r.n} penalt{r.n === 1 ? 'y' : 'ies'}</span>}
              </span>
              <span className="acts">
                <button className="btn sm" aria-label={`Remove collision from robot ${k[1]}`} disabled={busy || c === 0} onClick={() => collide(k, 'remove')}>−</button>
                <button className="btn sm yellow" aria-label={`Add collision to robot ${k[1]}`} disabled={busy} onClick={() => collide(k, 'add')}>+</button>
              </span>
            </div>
          )
        })}
      </div>
    )
  }

  const timerPanel = (
      <div className="panel stack">
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div>
            <div className="small muted">{m.timer_label ?? 'Timer'} <span className="faint">· for reference only</span></div>
            <Clock m={m} offset={offset} className="ref-clock" />
          </div>
          {m.timer_running
            ? <button className="btn yellow lg" style={{ minWidth: 130 }} disabled={busy} onClick={() => timer('pause')}><Pause aria-hidden />Pause</button>
            : <button className="btn green lg" style={{ minWidth: 130 }} disabled={busy} onClick={() => timer('start')}><Play aria-hidden />Start</button>}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <RotateCcw aria-hidden style={{ width: 16, height: 16, color: 'var(--text-3)' }} />
          {sumo
            ? <button className="btn sm" disabled={busy} onClick={() => timer('reset', `Round ${m.round_results.length + 1}`, SUMO_ROUND)}>Round · 2:30</button>
            : <>
                <button className="btn sm" disabled={busy} onClick={() => timer('reset', 'Match', SOCCER_MATCH)}>Match · 10:00</button>
                <button className="btn sm" disabled={busy} onClick={() => timer('reset', 'Extra time', SOCCER_EXTRA)}>Extra · 5:00</button>
              </>}
          <button className="btn sm ghost" disabled={busy} onClick={() => timer('reset', 'Stopwatch', 0)}>Stopwatch</button>
        </div>
        {!sumo && <div className="small faint">Play the full 10 minutes; the higher score wins. If it's 0–0, add 5 minutes (20 minutes at most).</div>}
      </div>
  )

  return (
    <div className="col fill">
      <div className="spread">
        <MatchMeta m={m} L={L} />
        {m.status === 'called' ? <span className="chip solid-called">Waiting for teams</span> : <span className="chip solid-live">Live</span>}
      </div>

      <div className="split fill" style={{ '--split': '1.1fr 1fr' } as React.CSSProperties}>
      <div className="col scroll">
      <div className={'grid' + (sumo ? '' : ' soccer-sides')} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <Side s="a" /><Side s="b" />
      </div>

      {sumo && timerPanel}
      </div>
      <div className="col scroll">
      {!sumo && timerPanel}
      {sumo && (
        <div className="panel sumo stack">
          <div className="spread">
            <h3 className="panel-title" style={{ margin: 0 }}>{leader ? 'Rounds done' : `Who won round ${m.round_results.length + 1}?`} <span className="faint small" style={{ fontStyle: 'normal', fontFamily: 'var(--body)', fontWeight: 500 }}>Best of {winAt * 2 - 1}</span></h3>
            {m.round_results.length > 0 && <button className="btn sm ghost" disabled={busy} onClick={undoRound}><Undo2 aria-hidden />Undo round</button>}
          </div>
          {m.round_results.length > 0 && (
            <div className="row" style={{ gap: 6 }}>
              {m.round_results.map((r, i) => <span key={i} className="chip">{r !== 'd' && <i className={'corner ' + r} />}Round {i + 1}: {r === 'd' ? 'no result' : name(r as 'a' | 'b')}</span>)}
            </div>
          )}
          {!leader && (
            <>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <button className="btn primary lg" style={{ minHeight: 72, flexDirection: 'column', gap: 2 }} disabled={busy} onClick={() => recordRound('a')}><span>Blue won</span><span className="small" style={{ fontWeight: 500, opacity: .85 }}>{name('a')}</span></button>
                <button className="btn red lg" style={{ minHeight: 72, flexDirection: 'column', gap: 2 }} disabled={busy} onClick={() => recordRound('b')}><span>Red won</span><span className="small" style={{ fontWeight: 500, opacity: .85 }}>{name('b')}</span></button>
              </div>
              <button className="btn block" disabled={busy} onClick={() => recordRound('d')}>No result this round</button>
              <div className="small faint">A round is won by pushing both of the other team's cones out, or when their robot leaves the ring.</div>
            </>
          )}
        </div>
      )}

      {leader && <div className="alert ok" style={{ fontSize: 16 }}><span><b>{name(leader)}</b> has {m[`score_${leader}`]} {sumo ? 'rounds' : 'goals'}. Confirm the result below.</span></div>}

      <div className={leader || !sumo ? "sticky-finish" : ""}>
        <div className="panel yellow stack-s">
          <div className="grid" style={{ gridTemplateColumns: isGroup ? '1fr auto 1fr' : '1fr 1fr', gap: 8 }}>
            <button className="btn primary lg" disabled={busy} onClick={() => setConfirmWin({ winner: 'a', walkover: false })}>Blue wins</button>
            {isGroup && <button className="btn lg" disabled={busy} onClick={() => setConfirmWin({ winner: 'draw', walkover: false })}>Draw</button>}
            <button className="btn red lg" disabled={busy} onClick={() => setConfirmWin({ winner: 'b', walkover: false })}>Red wins</button>
          </div>
          <button className="btn sm ghost" onClick={() => setMore(!more)} aria-expanded={more}>{more ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}No-show and other options</button>
          {more && (
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm" disabled={busy} onClick={() => setConfirmWin({ winner: 'a', walkover: true })}>Walkover to Blue</button>
              <button className="btn sm" disabled={busy} onClick={() => setConfirmWin({ winner: 'b', walkover: true })}>Walkover to Red</button>
              <button className="btn sm danger" disabled={busy} onClick={() => { if (confirm('Send this match back to the queue? Its scores will be cleared.')) act('unassign_match', { p_match: m.id }) }}>Send back to queue</button>
            </div>
          )}
        </div>
      </div>
      </div>
      </div>

      {confirmWin && (
        <Modal label="Confirm result" onClose={() => setConfirmWin(null)}>
          <div className="stack">
            <h2 className="display" style={{ fontSize: 24 }}>Confirm the result</h2>
            <Matchup m={{ ...m, status: 'done', winner: confirmWin.winner, ...(confirmWin.walkover ? { score_a: confirmWin.winner === 'a' ? 2 : 0, score_b: confirmWin.winner === 'b' ? 2 : 0 } : {}) }} L={L} />
            <p className="muted" style={{ margin: 0 }}>
              {confirmWin.winner === 'draw' ? 'Draw: each team gets 1 point.' : <><b style={{ color: 'var(--text)' }}>{name(confirmWin.winner)}</b> wins{confirmWin.walkover ? ' by walkover' : ''}. {isGroup ? '3 points.' : 'They move on in the bracket.'}</>}
            </p>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className="btn lg" onClick={() => setConfirmWin(null)}>Back</button>
              <button className="btn yellow lg" disabled={busy} onClick={async () => { if (await act('finish_match', { p_match: m.id, p_winner: confirmWin.winner, p_walkover: confirmWin.walkover })) setConfirmWin(null) }}>Confirm</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
