import { Link } from 'react-router-dom'
import { CalendarDays, ChevronRight, ClipboardPen, LayoutGrid, MapPin, MonitorPlay, Settings2, Timer, Trophy, Users } from 'lucide-react'
import type { PageProps } from '../App'

const forTeams = [
  { to: '/register', icon: ClipboardPen, tone: 'yellow', title: 'Register teams', text: 'Teachers and guardians add all of a school’s teams in one form.' },
  { to: '/next', icon: Users, tone: 'green', title: 'Find my next match', text: 'Search your team to see your opponent and when to get ready.' },
  { to: '/groups', icon: LayoutGrid, tone: '', title: 'Groups & standings', text: 'Saturday group tables, updated after every match.' },
  { to: '/bracket', icon: Trophy, tone: 'yellow', title: 'Knockout bracket', text: 'Sunday: Round of 16 through to the Final.' },
]
const forCrew = [
  { to: '/live?tv', icon: MonitorPlay, tone: 'red', title: 'Live screen', text: 'Full-screen scores and timers for the TV or projector.' },
  { to: '/referee', icon: Timer, tone: '', title: 'Referee console', text: 'Call matches, record rounds and goals, run the timer.' },
  { to: '/admin', icon: Settings2, tone: '', title: 'Admin', text: 'Teams, group draw, knockout, result fixes, stations.' },
]

function Links({ title, items }: { title: string; items: typeof forTeams }) {
  return (
    <section>
      <h2 className="section-title">{title}</h2>
      <div className="link-list">
        {items.map(({ to, icon: Icon, tone, title, text }) => (
          <Link key={to} to={to} className="link-row">
            <span className={'ic ' + tone}><Icon aria-hidden /></span>
            <span><b>{title}</b><small>{text}</small></span>
            <ChevronRight className="chev" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  )
}

export default function Home({ db }: PageProps) {
  const active = db.teams.filter((t) => t.status === 'active')
  const live = db.matches.filter((m) => m.status === 'live' || m.status === 'called').length
  const played = db.matches.filter((m) => m.status === 'done').length
  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1 className="logo">STEM<b>4U</b></h1>
          <div className="tag">Pertandingan Robotik</div>
          <div className="facts">
            <span><CalendarDays aria-hidden />28 Nov – 1 Dec 2026</span>
            <span><MapPin aria-hidden />U-Science, Universiti Malaysia Sabah</span>
          </div>
        </div>
        <div className="panel board">
          <div className="bh">
            <span className="panel-title" style={{ margin: 0 }}>Teams registered</span>
            <span className="chip">{live ? `${live} on the mats now` : `${played} matches played`}</span>
          </div>
          {db.categories.map((c) => (
            <div key={c.code} className="br">
              <i className={'dot ' + c.sport} />
              <span>{c.name}</span>
              <span className="v">{active.filter((t) => t.category === c.code).length}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="links fill scroll">
        <Links title="For teams and parents" items={forTeams} />
        <Links title="For the crew" items={forCrew} />
      </div>
    </div>
  )
}
