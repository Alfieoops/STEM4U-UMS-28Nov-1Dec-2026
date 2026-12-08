import type { Match, NewMatch, Team, Group } from './types'

const uuid = () => crypto.randomUUID()

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const groupLetter = (i: number) =>
  i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26))

// ---------------------------------------------------------------- draw

/**
 * Randomly splits teams into n groups of near-equal size, keeping teams
 * from the same school apart wherever possible.
 */
export function drawGroups(teams: Team[], n: number): Team[][] {
  const groups: Team[][] = Array.from({ length: n }, () => [])
  const cap = groups.map((_, i) => Math.floor(teams.length / n) + (i < teams.length % n ? 1 : 0))
  const bySchool = new Map<string, Team[]>()
  for (const t of shuffle(teams)) bySchool.set(t.school_id, [...(bySchool.get(t.school_id) ?? []), t])
  const schools = shuffle([...bySchool.values()]).sort((a, b) => b.length - a.length)
  for (const list of schools) {
    for (const t of list) {
      const options = shuffle(groups.map((_, i) => i).filter((i) => groups[i].length < cap[i]))
      options.sort((a, b) => {
        const sa = groups[a].filter((x) => x.school_id === t.school_id).length
        const sb = groups[b].filter((x) => x.school_id === t.school_id).length
        return sa - sb || groups[a].length / cap[a] - groups[b].length / cap[b]
      })
      groups[options[0]].push(t)
    }
  }
  return groups
}

/** Round-robin rounds using the circle method. Each round is a list of [a, b] pairs. */
export function roundRobin(ids: string[]): [string, string][][] {
  const list: (string | null)[] = [...ids]
  if (list.length % 2) list.push(null)
  const n = list.length
  const rounds: [string, string][][] = []
  for (let r = 0; r < n - 1; r++) {
    const round: [string, string][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i]
      if (a && b) round.push(r % 2 ? [b, a] : [a, b])
    }
    rounds.push(round)
    list.splice(1, 0, list.pop()!)
  }
  return rounds
}

/**
 * Builds all group matches, interleaving groups round by round so teams get
 * a rest between matches and every group progresses at the same pace.
 */
export function buildGroupMatches(groups: { id: string; teamIds: string[] }[]): NewMatch[] {
  const rounds = groups.map((g) => roundRobin(g.teamIds))
  const maxR = Math.max(0, ...rounds.map((r) => r.length))
  const out: NewMatch[] = []
  for (let r = 0; r < maxR; r++) {
    groups.forEach((g, gi) => {
      for (const [a, b] of rounds[gi][r] ?? []) {
        out.push({ id: uuid(), stage: 'group', group_id: g.id, round_level: 0, slot: 0, queue_order: out.length + 1, team_a: a, team_b: b })
      }
    })
  }
  return out
}

// ---------------------------------------------------------------- standings

export interface Row {
  team: Team
  p: number; w: number; d: number; l: number
  pts: number; f: number; a: number; diff: number
  tied: boolean
}

function tally(teamIds: string[], matches: Match[]) {
  const map = new Map(teamIds.map((id) => [id, { p: 0, w: 0, d: 0, l: 0, pts: 0, f: 0, a: 0 }]))
  for (const m of matches) {
    if (m.status !== 'done' || !m.team_a || !m.team_b) continue
    const A = map.get(m.team_a), B = map.get(m.team_b)
    if (!A || !B) continue
    A.p++; B.p++
    A.f += m.score_a; A.a += m.score_b; B.f += m.score_b; B.a += m.score_a
    if (m.winner === 'a') { A.w++; B.l++; A.pts += 3 }
    else if (m.winner === 'b') { B.w++; A.l++; B.pts += 3 }
    else { A.d++; B.d++; A.pts++; B.pts++ }
  }
  return map
}

/** Group table: 3 pts win, 1 draw. Ties broken by head to head, then score difference, then score for. */
export function standings(teams: Team[], matches: Match[]): Row[] {
  const ids = teams.map((t) => t.id)
  const base = tally(ids, matches)
  const rows: Row[] = teams.map((team) => {
    const s = base.get(team.id)!
    return { team, ...s, diff: s.f - s.a, tied: false }
  })
  rows.sort((x, y) => y.pts - x.pts)
  // resolve each cluster of equal points
  const out: Row[] = []
  let i = 0
  while (i < rows.length) {
    let j = i
    while (j < rows.length && rows[j].pts === rows[i].pts) j++
    const cluster = rows.slice(i, j)
    if (cluster.length > 1) {
      const cids = cluster.map((r) => r.team.id)
      const h2h = tally(cids, matches.filter((m) => m.team_a && m.team_b && cids.includes(m.team_a) && cids.includes(m.team_b)))
      const key = (r: Row) => { const h = h2h.get(r.team.id)!; return [h.pts, h.f - h.a, r.diff, r.f] }
      cluster.sort((x, y) => {
        const kx = key(x), ky = key(y)
        for (let k = 0; k < kx.length; k++) if (kx[k] !== ky[k]) return ky[k] - kx[k]
        return x.team.name.localeCompare(y.team.name)
      })
      for (let k = 0; k < cluster.length; k++) {
        const same = (o?: Row) => o && key(o).join() === key(cluster[k]).join()
        if (same(cluster[k - 1]) || same(cluster[k + 1])) cluster[k].tied = true
      }
    }
    out.push(...cluster)
    i = j
  }
  return out
}

// ---------------------------------------------------------------- knockout

export function stageName(teamsInRound: number) {
  return ({ 2: 'Final', 4: 'SF', 8: 'QF', 16: 'R16', 32: 'R32', 64: 'R64' } as Record<number, string>)[teamsInRound] ?? `R${teamsInRound}`
}

export const stageLabel = (stage: string) =>
  ({ group: 'Group', SF: 'Semi Final', QF: 'Quarter Final', R16: 'Round of 16', R32: 'Round of 32', R64: 'Round of 64', '3rd': '3rd Place', Final: 'Final' } as Record<string, string>)[stage] ?? stage

function seedOrder(size: number): number[] {
  let seeds = [1, 2]
  while (seeds.length < size) {
    const n = seeds.length * 2
    seeds = seeds.flatMap((s) => [s, n + 1 - s])
  }
  return seeds
}

/**
 * Single-elimination bracket from qualifiers in seed order. Byes go to top seeds.
 * Adds a 3rd place match when there are semi finals.
 */
export function buildKnockout(qualifiers: string[]): NewMatch[] {
  const N = qualifiers.length
  if (N < 2) return []
  let size = 2
  while (size < N) size *= 2
  const levels = Math.log2(size)
  const rounds: NewMatch[][] = []
  for (let l = 1; l <= levels; l++) {
    const count = size / 2 ** l
    rounds.push(Array.from({ length: count }, (_, k) => ({
      id: uuid(), stage: stageName(count * 2), round_level: l, slot: k, queue_order: l * 1000 + k + (l === levels ? 10 : 0),
      team_a: null, team_b: null,
    })))
  }
  // links
  rounds.forEach((r, li) => r.forEach((m, k) => {
    const next = rounds[li + 1]?.[Math.floor(k / 2)]
    if (next) { m.next_match_id = next.id; m.next_slot = k % 2 ? 'b' : 'a' }
  }))
  let third: NewMatch | null = null
  if (size >= 4 && N >= 4) {
    third = { id: uuid(), stage: '3rd', round_level: levels, slot: 1, queue_order: levels * 1000 + 5, team_a: null, team_b: null }
    rounds[levels - 2].forEach((m, k) => { m.loser_next_match_id = third!.id; m.loser_next_slot = k % 2 ? 'b' : 'a' })
  }
  // seed first round, push byes straight through
  const order = seedOrder(size)
  const first = rounds[0]
  const drop = new Set<string>()
  first.forEach((m, k) => {
    const a = qualifiers[order[2 * k] - 1] ?? null
    const b = qualifiers[order[2 * k + 1] - 1] ?? null
    if (a && b) { m.team_a = a; m.team_b = b; return }
    const through = a ?? b
    const next = rounds[1]?.find((x) => x.id === m.next_match_id)
    if (next && through) { if (m.next_slot === 'a') next.team_a = through; else next.team_b = through }
    drop.add(m.id)
  })
  return [...rounds.flat().filter((m) => !drop.has(m.id)), ...(third ? [third] : [])]
}

/** Proposed qualifiers in seed order: all group winners (A, B, ...), then runners-up in reverse group order, etc. */
export function proposedQualifiers(groups: Group[], tables: Map<string, Row[]>, perGroup: number): string[][] {
  // returns per group the list of qualifying team ids in finishing order
  return groups.map((g) => (tables.get(g.id) ?? []).slice(0, perGroup).map((r) => r.team.id))
}

export function seedFromGroups(perGroupPicks: string[][]): string[] {
  const out: string[] = []
  const depth = Math.max(0, ...perGroupPicks.map((p) => p.length))
  for (let pos = 0; pos < depth; pos++) {
    const tier = perGroupPicks.map((p) => p[pos]).filter(Boolean) as string[]
    out.push(...(pos % 2 ? tier.reverse() : tier))
  }
  return out
}

// ---------------------------------------------------------------- queue

/**
 * Matches waiting for a station of this sport, in the order they will be called.
 * CR-001: a match only joins the queue when both teams have checked in (same rule as call_next).
 */
export function queueFor(sport: string, matches: Match[], sportOf: (cat: string) => string | undefined, isIn: (team: string) => boolean = () => true) {
  return matches
    .filter((m) => m.status === 'pending' && m.team_a && m.team_b && sportOf(m.category) === sport && isIn(m.team_a) && isIn(m.team_b))
    .sort((a, b) => a.round_level - b.round_level || a.queue_order - b.queue_order)
}

/** CR-001: matches of this sport that are ready except that a team has not checked in yet. */
export function awaitingCheckIn(sport: string, matches: Match[], sportOf: (cat: string) => string | undefined, isIn: (team: string) => boolean) {
  return matches.filter((m) => m.status === 'pending' && m.team_a && m.team_b && sportOf(m.category) === sport && (!isIn(m.team_a) || !isIn(m.team_b)))
}

export function busyTeams(matches: Match[]) {
  const s = new Set<string>()
  for (const m of matches) if (m.status === 'called' || m.status === 'live') { if (m.team_a) s.add(m.team_a); if (m.team_b) s.add(m.team_b) }
  return s
}

export function fmtClock(ms: number) {
  const neg = ms < 0
  const t = Math.floor(Math.abs(ms) / 1000)
  const s = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
  return neg ? `+${s}` : s
}
