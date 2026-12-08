import { useLocation } from 'react-router-dom'
import type { PageProps } from '../App'
import { useLookups, useServerOffset } from '../lib/data'
import { awaitingCheckIn, queueFor } from '../lib/logic'
import { Clock, Loading, MatchMeta, Matchup, PageHead, RobotsOut, ScoreRows, StatusChip } from '../components/ui'
import type { Station } from '../lib/types'

type L = ReturnType<typeof useLookups>

export function StationCard({ s, db, L, offset }: { s: Station; db: PageProps['db']; L: L; offset: number }) {
  const m = db.matches.find((x) => x.station_id === s.id && (x.status === 'called' || x.status === 'live'))
  const last = db.matches.filter((x) => x.station_id === s.id && x.status === 'done').sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''))[0]
  const cat = m ? L.category.get(m.category) : undefined
  const state = m?.status === 'live' ? ' is-live' : m?.status === 'called' ? ' is-called' : ' ' + s.sport
  return (
    <div className={'panel stack' + state}>
      <div className="spread">
        <h3 className="panel-title" style={{ margin: 0 }}>{s.name}</h3>
        {m ? <StatusChip m={m} /> : <span className="chip">Free</span>}
      </div>
      {m ? (
        <>
          <MatchMeta m={m} L={L} />
          <ScoreRows m={m} L={L} />
          {cat?.sport === 'soccer' && <RobotsOut m={m} offset={offset} />}
          {cat?.sport === 'sumo' && m.round_results.length > 0 && (
            <div className="row small" style={{ justifyContent: 'center', gap: 6 }}>
              {m.round_results.map((r, i) => (
                <span key={i} className="chip"><i className={'corner ' + (r === 'd' ? '' : r)} style={r === 'd' ? { background: 'var(--text-3)' } : undefined} />Round {i + 1}{r === 'd' ? ': no result' : ''}</span>
              ))}
            </div>
          )}
          <div className="spread">
            <span className="small muted">{m.status === 'called' ? 'Teams, come to this station now' : m.timer_label}</span>
            <Clock m={m} offset={offset} className="score" />
          </div>
        </>
      ) : (
        <div className="small muted">
          {last ? <>Last result: {L.teamName(last.team_a)} <b className="tnum">{last.score_a}–{last.score_b}</b> {L.teamName(last.team_b)}</> : 'Waiting for the referee to call the next match.'}
        </div>
      )}
    </div>
  )
}

export function QueueList({ sport, db, L, limit }: { sport: 'sumo' | 'soccer'; db: PageProps['db']; L: L; limit: number }) {
  const sportOf = (c: string) => L.category.get(c)?.sport
  const q = queueFor(sport, db.matches, sportOf, L.checkedIn).slice(0, limit)
  const waiting = awaitingCheckIn(sport, db.matches, sportOf, L.checkedIn).length
  return (
    <div className={'panel col ' + sport}>
      <h3>Up next · {sport === 'sumo' ? 'Sumo mats' : 'Soccer field'}</h3>
      {q.length === 0 ? <div className="small muted">Nothing waiting right now.</div> : (
        <ol className="stack-s list-scroll" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {q.map((m, i) => (
            <li key={m.id} style={{ display: 'grid', gridTemplateColumns: '26px 1fr', gap: 10, alignItems: 'center', paddingBottom: 8, borderBottom: '1px solid rgba(120,170,255,.08)' }}>
              <span className="pos">{i + 1}</span>
              <div><div className="faint small" style={{ marginBottom: 2 }}>{L.category.get(m.category)?.name} · {m.stage === 'group' ? `Group ${L.group.get(m.group_id ?? '')?.name}` : m.stage}</div><Matchup m={m} L={L} compact /></div>
            </li>
          ))}
        </ol>
      )}
      {waiting > 0 && <div className="small faint" style={{ marginTop: 8 }}>{waiting} more {waiting === 1 ? 'match' : 'matches'} waiting for check-in</div>}
    </div>
  )
}

export default function Live({ db, loading }: PageProps) {
  const L = useLookups(db)
  const offset = useServerOffset()
  const tv = new URLSearchParams(useLocation().search).has('tv')
  if (loading) return <Loading />
  const stations = db.stations.filter((s) => s.active)
  const recent = db.matches.filter((m) => m.status === 'done').sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? '')).slice(0, 6)

  return (
    <div className={'page wide' + (tv ? ' screen' : '')}>
      <PageHead title="Live scores" actions={tv ? <div className="brand" style={{ fontSize: 44 }}>STEM<b>4U</b></div> : <a className="btn sm desk-only" href="/live?tv">Open full screen</a>} />
      <div className="stations" style={{ '--cols': Math.min(Math.max(stations.length, 1), 5) } as React.CSSProperties}>
        {stations.map((s) => <StationCard key={s.id} s={s} db={db} L={L} offset={offset} />)}
      </div>
      <div className="split fill" style={{ marginTop: 14, '--split': recent.length ? '1.3fr 1fr 1fr' : '1.3fr 1fr' } as React.CSSProperties}>
        <QueueList sport="sumo" db={db} L={L} limit={tv ? 6 : 8} />
        <QueueList sport="soccer" db={db} L={L} limit={4} />
        {recent.length > 0 && (
          <div className="panel col">
            <h3>Latest results</h3>
            <div className="stack-s list-scroll">{recent.map((m) => <Matchup key={m.id} m={m} L={L} compact />)}</div>
          </div>
        )}
      </div>
    </div>
  )
}
