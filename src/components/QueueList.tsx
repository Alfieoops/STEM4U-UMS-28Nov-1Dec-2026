import type { PageProps } from '../App'
import type { useLookups } from '../lib/data'
import { awaitingCheckIn, queueFor } from '../lib/logic'
import { Matchup } from './ui'

type L = ReturnType<typeof useLookups>

// Waiting-match list for one sport. Used by the Live page and the Next page.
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
