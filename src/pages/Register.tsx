import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheckBig, Plus, Trash2 } from 'lucide-react'
import type { PageProps } from '../App'
import { rpc } from '../lib/supabase'
import { ErrorBox, Loading, PageHead, useAction } from '../components/ui'

interface TeamForm { name: string; category: string; members: string[] }

const blankTeam = (category = ''): TeamForm => ({ name: '', category, members: ['', '', ''] })

export default function Register({ db, loading }: PageProps) {
  const [school, setSchool] = useState('')
  const [coach, setCoach] = useState('')
  const [role, setRole] = useState<'Teacher' | 'Guardian'>('Teacher')
  const [phone, setPhone] = useState('')
  const [teams, setTeams] = useState<TeamForm[]>([blankTeam()])
  const [done, setDone] = useState<string[] | null>(null)
  const { busy, error, setError, run } = useAction()

  const setTeam = (i: number, patch: Partial<TeamForm>) => setTeams((ts) => ts.map((t, k) => (k === i ? { ...t, ...patch } : t)))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const noCat = teams.findIndex((t) => !t.category)
    if (noCat >= 0) return setError(`Team ${noCat + 1} needs a category.`)
    const noMem = teams.findIndex((t) => t.members.every((m) => !m.trim()))
    if (noMem >= 0) return setError(`Team ${noMem + 1} needs at least one member name.`)
    await run(async () => {
      const names = await rpc<string[]>('register_teams', {
        payload: {
          school, coach_name: coach, coach_role: role, coach_phone: phone,
          teams: teams.map((t) => ({ name: t.name, category: t.category, members: t.members.filter((m) => m.trim()) })),
        },
      })
      setDone(names)
      window.scrollTo({ top: 0 })
    })
  }

  if (loading) return <Loading />

  if (done) {
    return (
      <div className="page narrow">
        <div className="panel soccer stack">
          <div className="row" style={{ gap: 12 }}>
            <CircleCheckBig aria-hidden style={{ width: 34, height: 34, color: 'var(--green)' }} />
            <h1 className="display" style={{ fontSize: 30 }}>You're registered</h1>
          </div>
          <p className="muted" style={{ margin: 0 }}>{school} · {done.length} team{done.length > 1 ? 's' : ''}. Save these team names; they are how teams are called to the mats.</p>
          <div className="row" style={{ gap: 6 }}>{done.map((n) => <span key={n} className="chip yellow" style={{ fontSize: 14, padding: '7px 11px' }}>{n}</span>)}</div>
          <p className="small faint" style={{ margin: 0 }}>The organisers draw the groups. Your team appears on the Groups page after the draw.</p>
          <div className="row">
            <button className="btn" onClick={() => { setDone(null); setTeams([blankTeam()]) }}>Register more teams</button>
            <Link className="btn primary" to="/groups">See the groups</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHead title="Team registration" tone="yellow">One form per teacher or guardian. Add every team from your school here.</PageHead>

      <form onSubmit={submit} className="reg-form fill">
        <div className="reg-contact scroll">
        <section className="panel stack">
          <h2 className="panel-title" style={{ margin: 0 }}>School and contact</h2>
          <label className="field"><span>School or club</span>
            <input type="text" list="schools" value={school} onChange={(e) => setSchool(e.target.value)} required placeholder="e.g. SK Tobobon" autoComplete="organization" />
            <datalist id="schools">{db.schools.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          </label>
          <div className="field">
            <span className="label">I am the team's</span>
            <div className="choice" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              {(['Teacher', 'Guardian'] as const).map((r) => (
                <button type="button" key={r} aria-pressed={role === r} onClick={() => setRole(r)}>{r}</button>
              ))}
            </div>
          </div>
          <div className="grid g2">
            <label className="field"><span>{role} name</span>
              <input type="text" value={coach} onChange={(e) => setCoach(e.target.value)} required autoComplete="name" />
            </label>
            <label className="field"><span>Phone number</span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="012-345 6789" autoComplete="tel" />
            </label>
          </div>
        </section>
        </div>
        <div className="reg-submit col">
        <div className="panel flat small muted">
          <b style={{ color: 'var(--text)' }}>Robot rules.</b> Max 30 × 30 cm and 25 cm tall, battery power only, remote controlled.
          Yellow Motor robots up to 500 g, Advanced Motor up to 1 kg. Deliberately ramming the other robot is not allowed.
        </div>

        <ErrorBox error={error} />
        <button className="btn yellow xl block" disabled={busy}>{busy ? 'Sending…' : `Register ${teams.length} team${teams.length > 1 ? 's' : ''}`}</button>
        </div>
        <div className="reg-teams stack scroll" style={{ paddingRight: 4 }}>
        {teams.map((t, i) => {
          const cat = db.categories.find((c) => c.code === t.category)
          return (
            <section key={i} className={'panel stack ' + (cat?.sport ?? 'blue')}>
              <div className="spread">
                <h2 className="panel-title" style={{ margin: 0 }}>Team {i + 1}</h2>
                {teams.length > 1 && <button type="button" className="btn sm ghost" onClick={() => setTeams((ts) => ts.filter((_, k) => k !== i))}><Trash2 aria-hidden />Remove</button>}
              </div>
              <div className="field">
                <span className="label">Category</span>
                <div className="choice">
                  {db.categories.map((c) => (
                    <button type="button" key={c.code} className={c.sport} aria-pressed={t.category === c.code} onClick={() => setTeam(i, { category: c.code })}>
                      <i className={'dot ' + c.sport} />
                      <span>{c.sport === 'sumo' ? 'Sumo' : 'Soccer'}<span className="faint small" style={{ display: 'block', fontWeight: 500 }}>{c.motor === 'yellow' ? 'Yellow Motor · 500 g' : 'Advanced Motor · 1 kg'}</span></span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="field"><span>Team name <span className="faint">(optional)</span></span>
                <input type="text" value={t.name} onChange={(e) => setTeam(i, { name: e.target.value })} placeholder={school ? `Leave blank for “${school} A”` : 'Leave blank to name it after your school'} />
              </label>
              <div className="field">
                <span className="label">Members</span>
                <div className="grid g3" style={{ gap: 8 }}>
                  {t.members.map((m, k) => (
                    <input key={k} type="text" value={m} placeholder={`Member ${k + 1}`} aria-label={`Team ${i + 1} member ${k + 1}`}
                      onChange={(e) => setTeam(i, { members: t.members.map((x, j) => (j === k ? e.target.value : x)) })} />
                  ))}
                </div>
                {t.members.length < 6 && (
                  <button type="button" className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setTeam(i, { members: [...t.members, ''] })}><Plus aria-hidden />Add member</button>
                )}
              </div>
            </section>
          )
        })}

        {teams.length < 12 && (
          <button type="button" className="btn lg block" style={{ borderStyle: 'dashed' }} onClick={() => setTeams((ts) => [...ts, blankTeam(ts[ts.length - 1]?.category)])}>
            <Plus aria-hidden />Add another team
          </button>
        )}

        </div>
      </form>
    </div>
  )
}
