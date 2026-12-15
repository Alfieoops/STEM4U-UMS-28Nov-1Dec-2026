# Recovered Architecture of STEM4U

Notes from the program understanding and reverse engineering work (Tasks 1 and 2).
Analysed at Release v1.0 (commit 75b799f, 28 Nov 2026).

## Layer structure

The codebase follows four layers. Every user action passes through them in this order:

1. **View** -- React pages in `src/pages/` (one per route, declared in `src/App.tsx`).
2. **Logic** -- pure TypeScript functions in `src/lib/logic.ts` (draw, standings, knockout, queue).
3. **Data access** -- `src/lib/data.ts` (reads and realtime) and `src/lib/supabase.ts` (writes through RPC).
4. **Persistence** -- Supabase PostgreSQL. Tables in `supabase/migrations/20261126075412_init_schema.sql`, functions in `supabase/migrations/20261126090200_functions.sql`.

Key rule: **the browser never writes to a table directly.** Row Level Security allows only public SELECT; every INSERT, UPDATE and DELETE goes through a SECURITY DEFINER function. Crew functions start with `check_pin()`.

## Module count

dependency-cruiser 18.9 (run with TypeScript 6 via npx) reported:

- 16 TypeScript modules inside `src/`
- 58 internal dependencies
- 17 circular-dependency edges (all type-only imports from pages back to App.tsx for the PageProps type)

## Features recovered

| ID | Feature | Key files |
|----|---------|-----------|
| F1 | Team registration | Register.tsx, `register_teams()` |
| F2 | Find my next match | Next.tsx, `queueFor()` |
| F3 | Groups and standings | Groups.tsx, `tally()`, `standings()` |
| F4 | Knockout bracket | Bracket.tsx, `buildKnockout()`, `propagate()` |
| F5 | Live screen | Live.tsx, `useServerOffset()`, `elapsedMs()` |
| F6 | Referee console | Referee.tsx, `call_next()`, `finish_match()` |
| F7 | Admin panel | Admin.tsx, `drawGroups()`, `save_draw()` |
| F8 | Data persistence | data.ts, supabase.ts, RLS policies |

## Undocumented behaviour found

- Wait estimate uses a hard-coded 7-minute constant (`MIN_PER_MATCH`), not documented anywhere.
- Unnamed teams are auto-named as "School A", "School B" using `chr(65 + count)`.
- Walkover score is fixed at 2-0.
- `call_next` uses `FOR UPDATE ... SKIP LOCKED` so two referees never get the same match.
- Realtime updates are debounced (250 ms) with a 20-second polling fallback.
- `fetchAll` caps at 5 000 matches.

## Coupling notes

- `Next.tsx` imports `QueueList` from `Live.tsx` (page-to-page dependency).
- `components/ui.tsx` (256 lines) is used by every page.
- `Admin.tsx` (410 lines) is the largest file and handles many responsibilities.
- The circular imports (`PageProps` from App.tsx) are type-only and cause no runtime issue, but moving the type to `lib/types.ts` would clean the graph.

## Tools used

- Visual Studio Code (Go to Definition, Find All References, Call Hierarchy)
- dependency-cruiser 18.9.0 (`npx -p dependency-cruiser -p typescript@6 depcruise src --include-only '^src' --exclude '\.css$' -T json`)
