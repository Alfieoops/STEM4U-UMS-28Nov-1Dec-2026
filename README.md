# STEM4U · Pertandingan Robotik

Registration, group draw, live scoring and knockout platform for the **STEM4U robotics competition**
(28 Nov – 1 Dec 2026, U-Science, Universiti Malaysia Sabah, organised by Smart Native Maker).

Live: https://stem4u.vercel.app

## Categories
Sumo (Yellow Motor, Advanced Motor) and Soccer (Yellow Motor, Advanced Motor).
Saturday: group stage. Sunday: knockout (Round of 16 to the Final).

## Pages
| Page | Who | What |
|---|---|---|
| `/register` | Teachers / guardians | Register all of a school's teams and members |
| `/groups` | Everyone | Group draw and live standings (3 pts win, 1 draw, head to head) |
| `/live` (`?tv` for projector) | Everyone | Every station's live score and timer, queues, latest results |
| `/next` | Teams / parents | Find your team, see your next opponent and roughly when |
| `/bracket` | Everyone | Knockout bracket, auto-advances winners |
| `/referee` | Crew (PIN) | Per-station console: call matches, rounds/goals, timer, collisions, results |
| `/admin` | Crew (PIN) | Teams and check-in, draw groups, late teams, build knockout, fix results, stations, PIN |

### Match rules built in
- **Sumo:** best of 3 rounds (Sumo Advanced knockout: best of 5), 2:30 per round, collision warnings per team.
- **Soccer:** full 10 minutes (0–0 gets +5 min, max 20). 3 robots per team, each with its own
  collision counter; every 3rd collision = 1-minute timeout with its own countdown.
- Timer is reference only and runs on server time, so every screen shows the same clock.
- **Check-in (CR-001):** a match is only called when both teams have been checked in at the desk
  (Admin → Teams). Queues show how many matches are held back for check-in.

## Stack
React + TypeScript + Vite, Supabase (Postgres + realtime), hosted on Vercel.
All writes go through PIN-checked Postgres functions; tables are read-only to the public.
Laptop/TV layout fits one screen (`src/index.css`); phones have their own profile (`src/mobile.css`).

## Database
Schema, server functions and setup steps are in [`supabase/`](supabase/README.md).

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in Supabase URL + publishable key
npm run dev
```

## Deploy
```bash
npm run build && cp vercel.json dist/ && cd dist && npx vercel deploy --prod
```
