import { useEffect, useMemo, useState } from 'react'
import type { PageProps } from '../App'
import { useLookups } from '../lib/data'
import { buildGroupMatches, buildKnockout, drawGroups, groupLetter, seedFromGroups, stageLabel, standings } from '../lib/logic'
import { pinRpc } from '../lib/supabase'
import { CatChips, CategoryTabs, Empty, ErrorBox, Loading, Modal, PageHead, StatusChip, useAction } from '../components/ui'
import { Download, Lock } from 'lucide-react'
import { PinGate } from '../components/PinGate'
import type { Db, Match, NewMatch, Team } from '../lib/types'

type L = ReturnType<typeof useLookups>
interface Reg { id: string; school: string; coach_name: string; coach_role: string; coach_phone: string; created_at: string }
interface Private { registrations: Reg[]; teams: Record<string, { registration_id: string | null; members: string[] }> }

export default function Admin(props: PageProps) {
  return <PinGate title="Admin">{(logout) => <AdminInner {...props} logout={logout} />}</PinGate>
}

function AdminInner({ db, loading, refresh, logout }: PageProps & { logout: () => void }) {
  const [tab, setTab] = useState<'teams' | 'draw' | 'knockout' | 'matches' | 'settings'>('teams')
  const L = useLookups(db)
  if (loading) return <Loading />
  return (
    <div className="page">
      <PageHead title="Admin" tone="blue" actions={<button className="btn sm ghost" onClick={logout}><Lock aria-hidden />Lock</button>} />
      <div className="tabs">
        {([['teams', 'Teams'], ['draw', 'Draw & Groups'], ['knockout', 'Knockout'], ['matches', 'Matches'], ['settings', 'Settings']] as const).map(([k, t]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>
        ))}
      </div>
      <div className="col fill">
      {tab === 'teams' && <TeamsTab db={db} L={L} refresh={refresh} />}
      {tab === 'draw' && <DrawTab db={db} L={L} refresh={refresh} />}
      {tab === 'knockout' && <KnockoutTab db={db} L={L} refresh={refresh} />}
      {tab === 'matches' && <MatchesTab db={db} L={L} refresh={refresh} />}
      {tab === 'settings' && <SettingsTab db={db} refresh={refresh} />}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ teams

function TeamsTab({ db, L, refresh }: { db: Db; L: L; refresh: () => void }) {
  const [priv, setPriv] = useState<Private | null>(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [edit, setEdit] = useState<Team | null>(null)
  const { busy, error, run } = useAction()
  const load = () => run(async () => setPriv(await pinRpc<Private>('admin_data')))
  // CR-001: crew check teams in on the day; only checked-in teams are called to a station
  const checkIn = (t: Team, on: boolean) => run(async () => { await pinRpc('admin_check_in', { p_team: t.id, p_in: on }); refresh() })
  const active = db.teams.filter((t) => t.status === 'active' && (cat === 'all' || t.category === cat))
  const nIn = active.filter((t) => t.checked_in_at).length
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [db.teams.length])

  const regs = useMemo(() => new Map((priv?.registrations ?? []).map((r) => [r.id, r])), [priv])
  const list = db.teams.filter((t) => (cat === 'all' || t.category === cat) &&
    (!q || (t.name + ' ' + L.schoolOf(t.id)).toLowerCase().includes(q.toLowerCase())))

  const csv = () => {
    const rows = [['Team', 'School', 'Category', 'Group', 'Status', 'Leader', 'Members', 'Teacher/Guardian', 'Role', 'Phone']]
    for (const t of db.teams) {
      const p = priv?.teams[t.id]; const r = p?.registration_id ? regs.get(p.registration_id) : undefined
      rows.push([t.name, L.schoolOf(t.id), L.category.get(t.category)?.name ?? '', t.group_id ? L.group.get(t.group_id)?.name ?? '' : '', t.status, p?.members[0] ?? '', (p?.members ?? []).join('; '), r?.coach_name ?? '', r?.coach_role ?? '', r?.coach_phone ?? ''])
    }
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'stem4u-teams.csv'; a.click()
  }

  return (
    <div className="col fill">
      <ErrorBox error={error} />
      <div className="row">
        <input type="search" placeholder="Search team or school" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 280 }} />
        <select value={cat} onChange={(e) => setCat(e.target.value)} style={{ maxWidth: 240 }}>
          <option value="all">All categories</option>
          {db.categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <span className="muted small">{list.length} teams · {nIn}/{active.length} checked in</span>
        <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={csv} disabled={!priv}><Download aria-hidden />Download CSV</button>
      </div>
      <div className="panel flat fill scroll">
        <table className="tbl cards">
          <thead className="sticky"><tr><th>Team</th><th>Category</th><th>Group</th><th>Leader</th><th>Members</th><th>Teacher / Guardian</th><th>Check-in</th><th></th></tr></thead>
          <tbody>
            {list.map((t) => {
              const p = priv?.teams[t.id]; const r = p?.registration_id ? regs.get(p.registration_id) : undefined
              return (
                <tr key={t.id} style={{ opacity: t.status === 'withdrawn' ? 0.5 : 1 }}>
                  <td className="card-main"><b>{t.name}</b><div className="muted small">{L.schoolOf(t.id)}</div></td>
                  <td><span className="row" style={{ gap: 4 }}><CatChips cat={L.category.get(t.category)} /></span></td>
                  <td data-label="Group">{t.group_id ? L.group.get(t.group_id)?.name : <span className="muted">–</span>}{t.status === 'withdrawn' && <span className="chip warn" style={{ marginLeft: 4 }}>Withdrawn</span>}</td>
                  <td data-label="Leader"><b>{p?.members[0] ?? '–'}</b></td>
                  <td className="small" data-label="Members">{p?.members.join(', ')}</td>
                  <td className="small" data-label="Contact">{r ? <>{r.coach_name} <span className="muted">({r.coach_role})</span><div className="muted">{r.coach_phone}</div></> : ''}</td>
                  <td data-label="Check-in">{t.status === 'withdrawn' ? <span className="muted">–</span> : t.checked_in_at
                    ? <button className="btn sm" disabled={busy} title="Undo check-in" onClick={() => checkIn(t, false)}><span className="chip ok">Checked in {new Date(t.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></button>
                    : <button className="btn sm primary" disabled={busy} onClick={() => checkIn(t, true)}>Check in</button>}</td>
                  <td className="card-action"><button className="btn sm" onClick={() => setEdit(t)}>Edit</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {edit && <EditTeam team={edit} members={priv?.teams[edit.id]?.members ?? []} db={db} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); load() }} />}
    </div>
  )
}

function EditTeam({ team, members, db, onClose, onSaved }: { team: Team; members: string[]; db: Db; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(team.name)
  const [category, setCategory] = useState(team.category)
  const [status, setStatus] = useState(team.status)
  const [mem, setMem] = useState(members.join('\n'))
  const { busy, error, run } = useAction()
  return (
    <Modal label="Edit" onClose={onClose}>
      <div className="stack">
        <h3>Edit team</h3>
        <label className="field"><span>Team name</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>{db.categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
        </label>
        {category !== team.category && team.group_id && <div className="alert info small">Moving category removes the team from its group and its unplayed matches. Add it to a group in the new category from Draw & Groups.</div>}
        <label className="field"><span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as Team['status'])}><option value="active">Active</option><option value="withdrawn">Withdrawn (opponents get walkovers)</option></select>
        </label>
        <label className="field"><span>Members (one per line, the first is the team leader)</span><textarea value={mem} onChange={(e) => setMem(e.target.value)} /></label>
        <ErrorBox error={error} />
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => run(async () => {
            await pinRpc('admin_update_team', { p_team: team.id, p_name: name, p_category: category, p_status: status, p_members: mem.split('\n').map((s) => s.trim()).filter(Boolean) })
            onSaved()
          })}>Save</button>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn sm danger" style={{ marginLeft: 'auto' }} disabled={busy} onClick={() => {
            if (confirm(`Delete ${team.name} completely? Only works if it has no matches.`)) run(async () => { await pinRpc('admin_delete_team', { p_team: team.id }); onSaved() })
          }}>Delete</button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ draw

function DrawTab({ db, L, refresh }: { db: Db; L: L; refresh: () => void }) {
  const [cat, setCat] = useState('sumo_yellow')
  const category = L.category.get(cat)!
  const teams = db.teams.filter((t) => t.category === cat && t.status === 'active')
  const groups = db.groups.filter((g) => g.category === cat)
  const started = db.matches.some((m) => m.category === cat && m.status !== 'pending')
  const [n, setN] = useState(category.target_groups)
  useEffect(() => setN(L.category.get(cat)!.target_groups), [cat, L])
  const { busy, error, run } = useAction()
  const unassigned = teams.filter((t) => !t.group_id)
  const sizes = n > 0 && teams.length ? `${teams.length} teams → ${n} group${n > 1 ? 's' : ''} of ${Math.floor(teams.length / n)}${teams.length % n ? `–${Math.ceil(teams.length / n)}` : ''}` : ''
  const matchCount = (() => {
    if (!n || !teams.length) return 0
    let total = 0
    for (let i = 0; i < n; i++) { const s = Math.floor(teams.length / n) + (i < teams.length % n ? 1 : 0); total += (s * (s - 1)) / 2 }
    return total
  })()

  const doDraw = () => run(async () => {
    if (teams.length < 2) throw new Error('Need at least 2 teams to draw.')
    if (n < 1 || n > teams.length / 2) throw new Error('Each group needs at least 2 teams.')
    const drawn = drawGroups(teams, n)
    const gs = drawn.map((list, i) => ({ id: crypto.randomUUID(), name: groupLetter(i), sort: i, team_ids: list.map((t) => t.id) }))
    const matches = buildGroupMatches(gs.map((g) => ({ id: g.id, teamIds: g.team_ids })))
    await pinRpc('save_draw', { p_category: cat, p_groups: gs, p_matches: matches })
    refresh()
  })

  const addLate = (team: Team) => run(async () => {
    if (!groups.length) throw new Error('Draw the groups first.')
    // smallest group, avoiding the team's own school where possible
    const scored = groups.map((g) => {
      const members = db.teams.filter((t) => t.group_id === g.id)
      return { g, members, size: members.length, same: members.filter((t) => t.school_id === team.school_id).length }
    }).sort((a, b) => a.size - b.size || a.same - b.same)
    const target = scored[0]
    const maxQ = Math.max(0, ...db.matches.filter((m) => m.category === cat && m.stage === 'group').map((m) => m.queue_order))
    const matches: NewMatch[] = target.members.filter((t) => t.status === 'active').map((o, i) => ({
      id: crypto.randomUUID(), stage: 'group', group_id: target.g.id, round_level: 0, slot: 0, queue_order: maxQ + i + 1,
      team_a: i % 2 ? o.id : team.id, team_b: i % 2 ? team.id : o.id,
    }))
    if (!confirm(`Add ${team.name} to Group ${target.g.name} (${target.size} teams)? This adds ${matches.length} matches at the end of the queue.`)) return
    await pinRpc('admin_add_to_group', { p_team: team.id, p_group: target.g.id, p_matches: matches })
    refresh()
  })

  return (
    <div className="col fill">
      <CategoryTabs cats={db.categories} value={cat} onChange={setCat} />
      <ErrorBox error={error} />
      <div className="split fill" style={{ '--split': 'minmax(300px, 360px) 1fr' } as React.CSSProperties}>
      <div className="col scroll">
      <div className={'panel stack ' + category.sport}>
        <div className="spread">
          <h3 style={{ margin: 0 }}>{category.name}</h3>
          <span className="chip">{category.groups_drawn ? `${groups.length} group${groups.length === 1 ? '' : 's'} drawn` : 'Not drawn yet'}</span>
        </div>
        <label className="field"><span>Number of groups</span>
          <input type="number" min={1} max={64} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </label>
        <div className="muted small">{sizes}{matchCount ? ` · ${matchCount} group matches` : ''}</div>
        <div className="small faint">Teams are placed randomly. Teams from the same school are kept in different groups wherever possible.</div>
        <button className="btn yellow lg block" disabled={busy || started || teams.length < 2} onClick={() => {
          if (confirm(category.groups_drawn ? 'Redraw? This replaces the current groups and all their matches.' : `Draw ${n} groups for ${category.name} now? Groups become public immediately.`)) doDraw()
        }}>{category.groups_drawn ? 'Redraw groups' : 'Draw groups'}</button>
        {started && <div className="small faint">Matches have started, so the draw is locked. Late teams can still be added.</div>}
      </div>

      {category.groups_drawn && unassigned.length > 0 && (
        <div className="panel yellow stack">
          <h3 style={{ margin: 0 }}>Late teams ({unassigned.length})</h3>
          {unassigned.map((t) => (
            <div key={t.id} className="stack-s">
              <div className="team-cell"><b>{t.name}</b><span>{L.schoolOf(t.id)}</span></div>
              <button className="btn sm" disabled={busy} onClick={() => addLate(t)}>Add to smallest group</button>
            </div>
          ))}
          <div className="small faint">Or press Redraw (only before matches start) to reshuffle everyone.</div>
        </div>
      )}
      </div>

      {groups.length > 0 ? (
        <div className="grid scroll" style={{ alignContent: 'start', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
          {groups.map((g) => {
            const members = db.teams.filter((t) => t.group_id === g.id)
            return (
              <div key={g.id} className="panel flat">
                <h3>Group {g.name} <span className="faint small" style={{ fontStyle: 'normal', fontFamily: 'var(--body)', fontWeight: 500 }}>{members.length} teams</span></h3>
                <div className="stack-s">
                  {members.map((t) => <div key={t.id} className="team-cell"><b>{t.name}</b><span>{L.schoolOf(t.id)}</span></div>)}
                </div>
              </div>
            )
          })}
        </div>
      ) : <Empty title="No groups yet">Set the number of groups and press Draw groups.</Empty>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ knockout

function KnockoutTab({ db, L, refresh }: { db: Db; L: L; refresh: () => void }) {
  const [cat, setCat] = useState('sumo_yellow')
  const category = L.category.get(cat)!
  const groups = db.groups.filter((g) => g.category === cat)
  const perGroup = groups.length === 1 ? Math.max(2, category.advance_per_group) : category.advance_per_group
  const groupMatches = db.matches.filter((m) => m.category === cat && m.stage === 'group')
  const left = groupMatches.filter((m) => m.status !== 'done').length
  const ko = db.matches.filter((m) => m.category === cat && m.stage !== 'group')
  const koStarted = ko.some((m) => m.status !== 'pending')
  const { busy, error, run } = useAction()

  const tables = useMemo(() => new Map(groups.map((g) => [g.id, standings(db.teams.filter((t) => t.group_id === g.id), db.matches.filter((m) => m.group_id === g.id))])), [db, groups])
  const defaults = useMemo(() => groups.map((g) => (tables.get(g.id) ?? []).slice(0, perGroup).map((r) => r.team.id)), [groups, tables, perGroup])
  const [picks, setPicks] = useState<string[][]>(defaults)
  useEffect(() => setPicks(defaults), [defaults])

  const qualifiers = seedFromGroups(picks)
  const preview = buildKnockout(qualifiers)

  return (
    <div className="col fill">
      <CategoryTabs cats={db.categories} value={cat} onChange={setCat} />
      <ErrorBox error={error} />
      {!groups.length ? <Empty title="Draw the groups first">Knockout picks come from the group tables.</Empty> : (
        <>
          <div className={'panel stack fill scroll ' + category.sport}>
            <div className="spread">
              <h3 style={{ margin: 0 }}>Qualifiers · top {perGroup} per group</h3>
              <span className={'chip ' + (left ? 'warn' : '')}>{left ? `${left} group matches left` : 'Group stage complete'}</span>
            </div>
            <div className="muted small">Taken from the standings. Change a pick if a tie needs a referee decision.</div>
            <div className="spread">
            <div className="muted small">{qualifiers.length} teams → {preview.filter((m) => m.round_level === 1 && m.stage !== '3rd').length ? stageLabel(preview.find((m) => m.round_level === 1)?.stage ?? '') : ''} first. {preview.length} knockout matches including 3rd place.</div>
            <button className="btn yellow lg" disabled={busy || koStarted || qualifiers.length < 2 || new Set(qualifiers).size !== qualifiers.length} onClick={() => {
              if (left && !confirm(`${left} group matches are not finished. Create the bracket anyway?`)) return
              if (ko.length && !confirm('Replace the existing bracket?')) return
              run(async () => { await pinRpc('save_knockout', { p_category: cat, p_matches: buildKnockout(qualifiers) }); refresh() })
            }}>{ko.length ? 'Rebuild bracket' : 'Create knockout bracket'}</button>
            {new Set(qualifiers).size !== qualifiers.length && <div className="alert err small">A team is picked twice.</div>}
            {koStarted && <div className="muted small">Knockout matches have started, so the bracket is locked.</div>}
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
              {groups.map((g, gi) => (
                <div key={g.id} className="panel flat">
                  <b>Group {g.name}</b>
                  {Array.from({ length: perGroup }, (_, pos) => (
                    <label key={pos} className="field" style={{ marginTop: 6 }}><span>{pos === 0 ? 'Winner' : `#${pos + 1}`}{tables.get(g.id)?.find((r) => r.team.id === picks[gi]?.[pos])?.tied ? ' · tie!' : ''}</span>
                      <select value={picks[gi]?.[pos] ?? ''} onChange={(e) => setPicks((p) => p.map((row, i) => (i === gi ? row.map((x, k) => (k === pos ? e.target.value : x)) : row)))}>
                        {(tables.get(g.id) ?? []).map((r) => <option key={r.team.id} value={r.team.id}>{r.team.name} ({r.pts} pts)</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ matches

function MatchesTab({ db, L, refresh }: { db: Db; L: L; refresh: () => void }) {
  const [cat, setCat] = useState('sumo_yellow')
  const [status, setStatus] = useState('active')
  const [fix, setFix] = useState<Match | null>(null)
  const { busy, error, run } = useAction()
  const list = db.matches.filter((m) => m.category === cat && (status === 'all' || (status === 'active' ? m.status === 'called' || m.status === 'live' : m.status === status)))
  return (
    <div className="col fill">
      <CategoryTabs cats={db.categories} value={cat} onChange={setCat} />
      <div className="seg" role="group" aria-label="Match status">
        {[['active', 'On stations'], ['pending', 'Waiting'], ['done', 'Finished'], ['all', 'All']].map(([k, t]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{t}</button>)}
      </div>
      <ErrorBox error={error} />
      <div className="panel flat fill scroll">
        {list.length === 0 ? <div className="muted">No matches</div> : (
          <table className="tbl cards">
            <thead className="sticky"><tr><th>#</th><th>Stage</th><th>Match</th><th>Score</th><th>Status</th><th>Station</th><th></th></tr></thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id}>
                  <td className="faint small tnum" data-label="Queue">{m.queue_order}</td>
                  <td className="small card-main">{m.stage === 'group' ? `Group ${L.group.get(m.group_id ?? '')?.name}` : stageLabel(m.stage)}</td>
                  <td><span style={m.winner === 'a' ? { color: 'var(--yellow)', fontWeight: 700 } : undefined}>{L.teamName(m.team_a)}</span> <span className="muted">vs</span> <span style={m.winner === 'b' ? { color: 'var(--yellow)', fontWeight: 700 } : undefined}>{L.teamName(m.team_b)}</span></td>
                  <td data-label="Score">{m.status === 'pending' ? '' : `${m.score_a}–${m.score_b}`}</td>
                  <td><StatusChip m={m} /></td>
                  <td className="small" data-label="Station">{m.station_id ? L.station.get(m.station_id)?.name : ''}</td>
                  <td className="card-action">
                    {m.status === 'done' && <button className="btn sm" onClick={() => setFix(m)}>Edit result</button>}
                    {(m.status === 'called' || m.status === 'live') && <button className="btn sm" disabled={busy} onClick={() => { if (confirm('Send back to the queue? Scores will be cleared.')) run(async () => { await pinRpc('unassign_match', { p_match: m.id }); refresh() }) }}>Back to queue</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {fix && <FixResult m={fix} L={L} onClose={() => setFix(null)} onSaved={() => { setFix(null); refresh() }} />}
    </div>
  )
}

function FixResult({ m, L, onClose, onSaved }: { m: Match; L: L; onClose: () => void; onSaved: () => void }) {
  const [a, setA] = useState(m.score_a)
  const [b, setB] = useState(m.score_b)
  const [w, setW] = useState(m.winner ?? 'a')
  const { busy, error, run } = useAction()
  return (
    <Modal label="Edit" onClose={onClose}>
      <div className="stack">
        <h3>Edit result</h3>
        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="field"><span>{L.teamName(m.team_a)}</span><input type="number" min={0} value={a} onChange={(e) => setA(Number(e.target.value))} /></label>
          <label className="field"><span>{L.teamName(m.team_b)}</span><input type="number" min={0} value={b} onChange={(e) => setB(Number(e.target.value))} /></label>
        </div>
        <div className="seg">
          <button aria-pressed={w === 'a'} onClick={() => setW('a')}>{L.teamName(m.team_a)} wins</button>
          {m.stage === 'group' && <button aria-pressed={w === 'draw'} onClick={() => setW('draw')}>Draw</button>}
          <button aria-pressed={w === 'b'} onClick={() => setW('b')}>{L.teamName(m.team_b)} wins</button>
        </div>
        <ErrorBox error={error} />
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => run(async () => { await pinRpc('admin_fix_result', { p_match: m.id, p_score_a: a, p_score_b: b, p_winner: w }); onSaved() })}>Save</button>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ settings

function SettingsTab({ db, refresh }: { db: Db; refresh: () => void }) {
  const { busy, error, run } = useAction()
  const [pin, setPin1] = useState('')
  const [msg, setMsg] = useState('')
  return (
    <div className="grid g2">
      <div className="panel stack">
        <h3>Stations</h3>
        <div className="muted small">Turn off a mat that isn't running. Its referee can't call matches while it's off.</div>
        <ErrorBox error={error} />
        {db.stations.map((s) => (
          <div key={s.id} className="spread">
            <span><span className="row" style={{ gap: 8 }}><i className={'dot ' + s.sport} />{s.name}</span></span>
            <button className={'btn sm ' + (s.active ? 'green' : '')} aria-pressed={s.active} disabled={busy} onClick={() => run(async () => { await pinRpc('admin_set_station', { p_station: s.id, p_active: !s.active }); refresh() })}>{s.active ? 'On' : 'Off'}</button>
          </div>
        ))}
      </div>
      <div className="panel stack">
        <h3>Change shared PIN</h3>
        <div className="muted small">Everyone (referees and admin) will need the new PIN. At least 8 characters.</div>
        <input type="text" value={pin} onChange={(e) => setPin1(e.target.value.toUpperCase())} placeholder="New PIN" autoComplete="off" />
        <button className="btn primary" disabled={busy || pin.length < 8} onClick={() => run(async () => {
          await pinRpc('change_pin', { p_new: pin }); localStorage.setItem('stem4u_pin', pin); setPin1(''); setMsg('PIN changed. Tell your referees.')
        })}>Change PIN</button>
        {msg && <div className="alert ok small">{msg}</div>}
      </div>
    </div>
  )
}
