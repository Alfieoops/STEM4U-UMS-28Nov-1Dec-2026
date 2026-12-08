export type Sport = 'sumo' | 'soccer'

export interface Category {
  code: string
  name: string
  sport: Sport
  motor: 'yellow' | 'advanced'
  target_groups: number
  advance_per_group: number
  groups_drawn: boolean
  sort: number
}

export interface Station {
  id: number
  name: string
  sport: Sport
  active: boolean
  sort: number
}

export interface School {
  id: string
  name: string
}

export interface Group {
  id: string
  category: string
  name: string
  sort: number
}

export interface Team {
  id: string
  school_id: string
  registration_id: string | null
  name: string
  category: string
  group_id: string | null
  status: 'active' | 'withdrawn'
  created_at: string
  /** CR-001: time the crew checked the team in on the day; null = not checked in. */
  checked_in_at: string | null
}

/** Soccer robot: c = collisions since last penalty, n = penalties so far, until = end of current 1-minute timeout. */
export interface RobotState { c?: number; n?: number; until?: string | null }

export type MatchStatus = 'pending' | 'called' | 'live' | 'done'

export interface Match {
  id: string
  category: string
  stage: string
  group_id: string | null
  round_level: number
  slot: number
  queue_order: number
  team_a: string | null
  team_b: string | null
  score_a: number
  score_b: number
  round_results: string[]
  warnings_a: number
  warnings_b: number
  robots: Record<string, RobotState>
  status: MatchStatus
  station_id: number | null
  winner: 'a' | 'b' | 'draw' | null
  walkover: boolean
  timer_running: boolean
  timer_started_at: string | null
  timer_elapsed_ms: number
  timer_target_ms: number
  timer_label: string | null
  next_match_id: string | null
  next_slot: 'a' | 'b' | null
  loser_next_match_id: string | null
  loser_next_slot: 'a' | 'b' | null
  called_at: string | null
  finished_at: string | null
}

/** Match row as sent to the server when creating matches. */
export interface NewMatch {
  id: string
  stage: string
  group_id?: string | null
  round_level: number
  slot: number
  queue_order: number
  team_a: string | null
  team_b: string | null
  next_match_id?: string | null
  next_slot?: 'a' | 'b' | null
  loser_next_match_id?: string | null
  loser_next_slot?: 'a' | 'b' | null
}

export interface Db {
  categories: Category[]
  stations: Station[]
  schools: School[]
  groups: Group[]
  teams: Team[]
  matches: Match[]
}
