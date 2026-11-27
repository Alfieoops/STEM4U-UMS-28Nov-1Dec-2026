import { useLayoutEffect, useRef, useState } from 'react'
import { GitFork, Trophy } from 'lucide-react'
import type { PageProps } from '../App'
import { useLookups } from '../lib/data'
import { stageLabel } from '../lib/logic'
import { CategoryTabs, Empty, Loading, PageHead } from '../components/ui'
import type { Match } from '../lib/types'

export default function Bracket({ db, loading }: PageProps) {
  const [cat, setCat] = useState('sumo_yellow')
  const L = useLookups(db)
  const ref = useRef<HTMLDivElement>(null)
  const [pick, setPick] = useState<string>('')
  const ko = db.matches.filter((m) => m.category === cat && m.stage !== 'group')
  const levels = [...new Set(ko.filter((m) => m.stage !== '3rd').map((m) => m.round_level))].sort((a, b) => a - b)
  const third = ko.find((m) => m.stage === '3rd')
  const final = ko.find((m) => m.stage === 'Final')
  const winnerOf = (m?: Match) => (m?.status === 'done' ? (m.winner === 'a' ? m.team_a : m.team_b) : null)
  const champion = winnerOf(final)
  // Small brackets (8 teams or fewer) sit at the top instead of stretching over the whole screen.
  const firstRound = ko.filter((m) => m.round_level === levels[0] && m.stage !== '3rd').length
  const compact = firstRound <= 4

  // Start big; shrink only as much as needed so the whole bracket fits one screen.
  const shape = ko.map((m) => m.id + (m.team_a ?? '') + (m.team_b ?? '')).join()
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const page = el.closest('.page') as HTMLElement | null
      if (!window.matchMedia('(min-width: 900px)').matches || !page) { el.style.setProperty('--bm-fs', '14px'); return }
      let fs = 28
      el.style.setProperty('--bm-fs', fs + 'px')
      const over = () => page.scrollHeight > page.clientHeight + 1 || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
      while (fs > 11 && over()) { fs -= 0.5; el.style.setProperty('--bm-fs', fs + 'px') }
    }
    fit()
    const ro = new ResizeObserver(() => fit())
    ro.observe(el.closest('.page') ?? el)
    return () => ro.disconnect()
  }, [cat, shape, loading])

  if (loading) return <Loading />

  // Phones: one round at a time, picked from a strip of buttons.
  const roundKeys = [...levels.map((lv) => String(lv)), ...(third ? ['3rd'] : [])]
  const roundMatches = (k: string) => (k === '3rd' ? (third ? [third] : []) : ko.filter((m) => m.round_level === Number(k) && m.stage !== '3rd').sort((a, b) => a.slot - b.slot))
  const roundName = (k: string) => (k === '3rd' ? '3rd place' : stageLabel(roundMatches(k)[0]?.stage ?? ''))
  const current = roundKeys.find((k) => roundMatches(k).some((m) => m.status !== 'done' && m.team_a && m.team_b)) ?? roundKeys[roundKeys.length - 1]
  const active = roundKeys.includes(pick) ? pick : current
  const MobileRounds = () => (
    <div className="ko-mobile">
      <div className="tabs" role="group" aria-label="Round">
        {roundKeys.map((k) => <button key={k} aria-pressed={active === k} ref={active === k ? (el) => { el?.parentElement?.scrollTo({ left: el.offsetLeft - 14 }) } : undefined} onClick={() => setPick(k)}>{roundName(k)}</button>)}
      </div>
      <div className="round-list">
        {roundMatches(active ?? '').map((m, i) => (
          <div key={m.id}><div className="bm-label">{roundName(active!)}{roundMatches(active!).length > 1 ? ` · match ${i + 1}` : ''}</div><Box m={m} /></div>
        ))}
      </div>
    </div>
  )

  const Box = ({ m }: { m: Match }) => (
    <div className={'bm' + (m.status === 'live' || m.status === 'called' ? ' live' : '') + (m.stage === 'Final' ? ' final' : '')}>
      {(['a', 'b'] as const).map((side) => {
        const id = side === 'a' ? m.team_a : m.team_b
        return (
          <div key={side} className={'r' + (m.winner === side ? ' win' : '') + (!id ? ' tbd' : '')}>
            <i className={'corner ' + side} aria-hidden />
            <span title={id ? L.teamName(id) : undefined}>{id ? L.teamName(id) : 'To be decided'}</span>
            <b>{m.status === 'pending' ? '' : side === 'a' ? m.score_a : m.score_b}</b>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="page wide">
      <PageHead title="Knockout" tone="yellow" />
      <CategoryTabs cats={db.categories} value={cat} onChange={setCat} />
      {ko.length === 0 ? (
        <Empty icon={<GitFork aria-hidden />} title="No bracket yet">The bracket is created once the group stage finishes.</Empty>
      ) : (
        <div className="col fill">
          {champion && (
            <div className="panel yellow row" style={{ gap: 16 }}>
              <Trophy aria-hidden style={{ width: 40, height: 40, color: 'var(--yellow)' }} />
              <div>
                <div className="small muted">Champion · {L.category.get(cat)?.name}</div>
                <div className="display" style={{ fontSize: 34 }}>{L.teamName(champion)}</div>
                <div className="muted">{L.schoolOf(champion)}</div>
              </div>
            </div>
          )}
          <MobileRounds />
          <div ref={ref} className={'bracket scroll ' + (compact ? 'compact' : 'fill')} style={{ '--n1': Math.max(firstRound, 1) } as React.CSSProperties}>
            {levels.map((lv) => {
              const ms = ko.filter((m) => m.round_level === lv && m.stage !== '3rd').sort((a, b) => a.slot - b.slot)
              return (
                <div key={lv} className="col">
                  <h4>{stageLabel(ms[0]?.stage ?? '')}</h4>
                  {ms.map((m) => <Box key={m.id} m={m} />)}
                  {lv === levels[levels.length - 1] && third && (
                    <div><h4 style={{ marginTop: 18 }}>3rd place</h4><Box m={third} /></div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
