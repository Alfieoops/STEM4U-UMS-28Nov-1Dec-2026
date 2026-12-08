import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, rpc } from './supabase'
import type { Db, Team, Match, Category, Station, Group, School } from './types'

const empty: Db = { categories: [], stations: [], schools: [], groups: [], teams: [], matches: [] }

async function fetchAll(): Promise<Db> {
  const [c, s, sc, g, t, m] = await Promise.all([
    supabase.from('categories').select('*').order('sort'),
    supabase.from('stations').select('*').order('sort'),
    supabase.from('schools').select('*').order('name'),
    supabase.from('groups').select('*').order('sort'),
    supabase.from('teams').select('*').order('created_at'),
    supabase.from('matches').select('*').order('round_level').order('queue_order').limit(5000),
  ])
  const err = c.error || s.error || sc.error || g.error || t.error || m.error
  if (err) throw new Error(err.message)
  return {
    categories: c.data as Category[],
    stations: s.data as Station[],
    schools: sc.data as School[],
    groups: g.data as Group[],
    teams: t.data as Team[],
    matches: m.data as Match[],
  }
}

/** Loads every public table and keeps it live with realtime updates. */
export function useDb() {
  const [db, setDb] = useState<Db>(empty)
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(true)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    let alive = true
    let retry: number | undefined
    const load = (): Promise<void> =>
      fetchAll()
        .then((d) => { if (alive) { setDb(d); setLoading(false); setOnline(true) } })
        .catch(() => {
          if (!alive) return
          setOnline(false)
          // Retry quickly until we have data again (venue wifi can drop).
          window.clearTimeout(retry)
          retry = window.setTimeout(load, 2000)
        })
    const schedule = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(load, 250)
    }
    load()
    const ch = supabase
      .channel('all-changes-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public' }, schedule)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') { setOnline(true); load() }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setOnline(false)
      })
    // Safety net in case a realtime event is missed (e.g. venue wifi drops).
    const poll = window.setInterval(load, 20000)
    return () => { alive = false; window.clearInterval(poll); window.clearTimeout(timer.current); window.clearTimeout(retry); supabase.removeChannel(ch) }
  }, [])

  const refresh = () => fetchAll().then(setDb).catch(() => setOnline(false))
  return { db, loading, online, refresh }
}

/** Lookup helpers built from the db snapshot. */
export function useLookups(db: Db) {
  return useMemo(() => {
    const team = new Map(db.teams.map((t) => [t.id, t]))
    const school = new Map(db.schools.map((s) => [s.id, s]))
    const group = new Map(db.groups.map((g) => [g.id, g]))
    const category = new Map(db.categories.map((c) => [c.code, c]))
    const station = new Map(db.stations.map((s) => [s.id, s]))
    const teamName = (id: string | null) => (id ? team.get(id)?.name ?? '?' : 'TBD')
    const schoolOf = (id: string | null) => (id ? school.get(team.get(id)?.school_id ?? '')?.name ?? '' : '')
    const checkedIn = (id: string | null) => !!(id && team.get(id)?.checked_in_at)
    return { team, school, group, category, station, teamName, schoolOf, checkedIn }
  }, [db])
}

/** Difference between server clock and this device's clock, in ms. */
let offsetPromise: Promise<number> | null = null
export function useServerOffset() {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    if (!offsetPromise) {
      offsetPromise = (async () => {
        const t0 = Date.now()
        const now = await rpc<string>('server_now')
        const t1 = Date.now()
        return new Date(now).getTime() - (t0 + t1) / 2
      })().catch(() => 0)
    }
    offsetPromise.then(setOffset)
  }, [])
  return offset
}

export function elapsedMs(m: Match, offset: number) {
  if (!m.timer_running || !m.timer_started_at) return m.timer_elapsed_ms
  return m.timer_elapsed_ms + (Date.now() + offset - new Date(m.timer_started_at).getTime())
}

export function useTick(ms = 250) {
  const [, set] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => set((x) => x + 1), ms)
    return () => window.clearInterval(id)
  }, [ms])
}
