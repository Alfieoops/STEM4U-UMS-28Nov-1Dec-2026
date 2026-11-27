import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Shuffle } from 'lucide-react'
import type { PageProps } from '../App'
import { useLookups } from '../lib/data'
import { standings } from '../lib/logic'
import { CategoryTabs, Empty, Loading, PageHead } from '../components/ui'
import type { Db, Group } from '../lib/types'

export function GroupTable({ db, g, qualify, schoolOf }: { db: Db; g: Group; qualify: number; schoolOf: (id: string) => string }) {
  const teams = db.teams.filter((t) => t.group_id === g.id)
  const gm = db.matches.filter((m) => m.group_id === g.id)
  const rows = standings(teams, gm)
  const played = gm.filter((m) => m.status === 'done').length
  return (
    <div className="panel">
      <div className="spread" style={{ marginBottom: 10 }}>
        <h3 className="panel-title" style={{ margin: 0 }}>Group {g.name}</h3>
        <span className="small faint tnum">{played} of {gm.length} played</span>
      </div>
      <table className="tbl">
        <thead><tr><th style={{ width: 30 }}></th><th>Team</th><th className="n hide-c">P</th><th className="n hide-c">W</th><th className="n hide-s hide-c">D</th><th className="n hide-s hide-c">L</th><th className="n hide-s hide-c">+/−</th><th className="n">Pts</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team.id} className={i < qualify ? 'q' : ''}>
              <td><span className="pos">{i + 1}</span></td>
              <td className="team-cell">
                <b style={{ textDecoration: r.team.status === 'withdrawn' ? 'line-through' : undefined }}>{r.team.name}{r.tied && played > 0 && <span className="chip warn" style={{ marginLeft: 6 }}>Tied</span>}</b>
                <span className="school">{schoolOf(r.team.id)}</span>
              </td>
              <td className="n hide-c">{r.p}</td><td className="n hide-c">{r.w}</td><td className="n hide-s hide-c">{r.d}</td><td className="n hide-s hide-c">{r.l}</td>
              <td className="n hide-s hide-c">{r.diff > 0 ? '+' : ''}{r.diff}</td><td className="pts">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Groups({ db, loading }: PageProps) {
  const [cat, setCat] = useState('sumo_yellow')
  const L = useLookups(db)
  const gridRef = useRef<HTMLDivElement>(null)
  const counts = useMemo(() => Object.fromEntries(db.categories.map((c) => [c.code, db.teams.filter((t) => t.category === c.code && t.status === 'active').length])), [db])
  // 2 rows of groups: start with large text and shrink only until both rows fit on screen.
  const groupCount = db.groups.filter((g) => g.category === cat).length
  useLayoutEffect(() => {
    const grid = gridRef.current
    const box = grid?.parentElement
    if (!grid || !box) return
    const fit = () => {
      if (!window.matchMedia('(min-width: 900px)').matches || groupCount < 6) { grid.style.removeProperty('--g-fs'); return }
      let fs = 17
      grid.style.setProperty('--g-fs', fs + 'px')
      while (fs > 10 && box.scrollHeight > box.clientHeight + 1) { fs -= 0.5; grid.style.setProperty('--g-fs', fs + 'px') }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [cat, groupCount, db.teams.length, loading])

  if (loading) return <Loading />
  const category = L.category.get(cat)
  const groups = db.groups.filter((g) => g.category === cat)
  const teams = db.teams.filter((t) => t.category === cat && t.status === 'active')
  const qualify = groups.length === 1 ? Math.max(2, category?.advance_per_group ?? 1) : category?.advance_per_group ?? 1
  const unassigned = teams.filter((t) => !t.group_id)

  return (
    <div className="page wide">
      <PageHead title="Groups & standings" tone="blue">
        3 points for a win, 1 for a draw. Ties are broken by head to head. {groups.length === 1 ? 'The top 2 play the Final.' : 'Teams with a yellow position number go through to the knockout.'}
      </PageHead>
      <CategoryTabs cats={db.categories} value={cat} onChange={setCat} counts={counts} />

      {!category?.groups_drawn ? (
        <div className="stack fill scroll">
          <Empty icon={<Shuffle aria-hidden />} title="The group draw hasn't happened yet">
            {teams.length} team{teams.length === 1 ? '' : 's'} registered so far. Groups appear here as soon as the referee runs the draw.
          </Empty>
          {teams.length > 0 && (
            <div className="panel flat">
              <div className="grid g3" style={{ gap: 8 }}>
                {teams.map((t) => <div key={t.id} className="team-cell"><b>{t.name}</b><span>{L.schoolOf(t.id)}</span></div>)}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="stack fill scroll">
          {unassigned.length > 0 && <div className="alert info"><span>Waiting to be placed in a group: {unassigned.map((t) => t.name).join(', ')}</span></div>}
          <div ref={gridRef} className={'grid groups-grid' + (groups.length >= 6 ? ' two-rows' : '')} style={{ '--gcols': Math.ceil(groups.length / 2) } as React.CSSProperties}>
            {groups.map((g) => <GroupTable key={g.id} db={db} g={g} qualify={qualify} schoolOf={L.schoolOf} />)}
          </div>
        </div>
      )}
    </div>
  )
}
