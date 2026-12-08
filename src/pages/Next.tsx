import { useMemo, useState } from 'react'
import { BellRing, Clock3, Search, X } from 'lucide-react'
import type { PageProps } from '../App'
import { useLookups } from '../lib/data'
import { queueFor, standings } from '../lib/logic'
import { Loading, Matchup, PageHead, stageText } from '../components/ui'
import { QueueList } from '../components/QueueList'
import { MatchMeta, StatusChip } from '../components/ui'

const MIN_PER_MATCH = 7

export default function Next({ db, loading }: PageProps) {
  const L = useLookups(db)
  const [q, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [teamId, setTeamId] = useState<string>(() => localStorage.getItem('stem4u_myteam') ?? '')
  const pick = (id: string) => { setTeamId(id); localStorage.setItem('stem4u_myteam', id); setQ(''); setSearching(false) }

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    return db.teams.filter((t) => t.name.toLowerCase().includes(s) || L.schoolOf(t.id).toLowerCase().includes(s)).slice(0, 12)
  }, [q, db.teams, L])

  if (loading) return <Loading />
  const team = L.team.get(teamId)
  const cat = team ? L.category.get(team.category) : undefined
  const mine = team ? db.matches.filter((m) => m.team_a === team.id || m.team_b === team.id) : []
  const current = mine.find((m) => m.status === 'called' || m.status === 'live')
  const queue = cat ? queueFor(cat.sport, db.matches, (c) => L.category.get(c)?.sport, L.checkedIn) : []
  const upcoming = mine.filter((m) => m.status === 'pending').sort((a, b) => a.round_level - b.round_level || a.queue_order - b.queue_order)
  const stationsOfSport = db.stations.filter((s) => s.active && s.sport === cat?.sport).length || 1
  const done = mine.filter((m) => m.status === 'done')
  const group = team?.group_id ? L.group.get(team.group_id) : undefined
  const rank = group ? standings(db.teams.filter((t) => t.group_id === group.id), db.matches.filter((m) => m.group_id === group.id)).findIndex((r) => r.team.id === team!.id) + 1 : 0
  const opp = (m: typeof mine[number]) => (m.team_a && m.team_b ? L.teamName(m.team_a === team!.id ? m.team_b : m.team_a) : 'Winner of another match')

  return (
    <div className="page wide">
      <PageHead title="My next match" tone="green">Search for your team once. This device remembers it.</PageHead>

      <div className="split fill" style={{ '--split': 'minmax(360px, 1fr) 2fr' } as React.CSSProperties}>
      <div className={'panel stack scroll ' + (cat?.sport ?? 'soccer')}>
        {!team || searching || q ? (
          <div className="stack-s">
            <label className="field"><span>Team or school name</span>
              <div style={{ position: 'relative' }}>
                <Search aria-hidden style={{ position: 'absolute', left: 13, top: 14, width: 18, height: 18, color: 'var(--text-3)' }} />
                <input type="search" autoFocus={!team || searching} style={{ paddingLeft: 40 }} placeholder="e.g. Tobobon" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </label>
            {q && results.length === 0 && <div className="small muted">No team matches “{q}”. Try the school name.</div>}
            {results.length > 0 && (
              <div className="row" style={{ gap: 6 }}>{results.map((t) => <button key={t.id} className="btn sm" onClick={() => pick(t.id)}>{t.name}</button>)}</div>
            )}
          </div>
        ) : null}

        {team && !searching && !q && (
          <div className="stack">
            <div className="spread">
              <div>
                <div className="display" style={{ fontSize: 28 }}>{team.name}</div>
                <div className="small muted" style={{ marginTop: 4 }}>{L.schoolOf(team.id)} · {cat?.name}{group ? ` · Group ${group.name}${rank ? `, position ${rank}` : ''}` : ''}</div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm" onClick={() => setSearching(true)}><Search aria-hidden />Change team</button>
                <button className="btn sm ghost" onClick={() => pick('')} aria-label="Forget team"><X aria-hidden /></button>
              </div>
            </div>

            {current ? (
              <div className="alert go" style={{ fontSize: 18 }}>
                <BellRing aria-hidden style={{ width: 24, height: 24, color: 'var(--yellow)' }} />
                <span><b>{current.status === 'called' ? 'Go now' : 'Playing now'}</b> at <b>{L.station.get(current.station_id ?? 0)?.name}</b> against {opp(current)}</span>
              </div>
            ) : upcoming[0] ? (() => {
              const m = upcoming[0]
              const pos = queue.findIndex((x) => x.id === m.id)
              return (
                <div className="alert info">
                  <Clock3 aria-hidden />
                  <span>
                    <span className="small">Next · {stageText(m, L)}</span>
                    <b style={{ display: 'block', fontSize: 18, margin: '2px 0' }}>vs {opp(m)}</b>
                    {!team.checked_in_at && team.status === 'active' && <span className="small" style={{ display: 'block', marginBottom: 4 }}><span className="chip warn">Not checked in</span> Report to the registration desk. You won't be called until you check in.</span>}
                    {pos >= 0
                      ? <span className="small">Number {pos + 1} in the {cat?.sport} queue, roughly {Math.max(0, Math.round((pos / stationsOfSport) * MIN_PER_MATCH))} min away. Stay near the mats.</span>
                      : <span className="small">Not in the queue yet. It joins once both teams are known and checked in.</span>}
                  </span>
                </div>
              )
            })() : (
              <div className="alert ok"><span>No more matches scheduled for this team right now.</span></div>
            )}

            {upcoming.length > 1 && <div className="small muted">After that: {upcoming.slice(1).map(opp).join(' · ')}</div>}
            {done.length > 0 && (
              <div className="stack-s">
                <div className="small faint">Played</div>
                {done.map((m) => <Matchup key={m.id} m={m} L={L} compact />)}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="col">
        <div className="panel blue">
          <h3>On the stations now</h3>
          <div className="stack-s">
            {db.stations.filter((s) => s.active).map((s) => {
              const m = db.matches.find((x) => x.station_id === s.id && (x.status === 'called' || x.status === 'live'))
              return (
                <div key={s.id} className="station-line">
                  <b>{s.name}</b>
                  {m ? <><div><MatchMeta m={m} L={L} /><Matchup m={m} L={L} compact /></div><StatusChip m={m} /></> : <><span className="small faint">Free</span><span /></>}
                </div>
              )
            })}
          </div>
        </div>
        <div className="split fill" style={{ '--split': '1fr 1fr' } as React.CSSProperties}>
          <QueueList sport="sumo" db={db} L={L} limit={30} />
          <QueueList sport="soccer" db={db} L={L} limit={12} />
        </div>
      </div>
      </div>
    </div>
  )
}
