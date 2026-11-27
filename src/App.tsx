import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useDb } from './lib/data'
import { MobileTabBar, TopBar } from './components/ui'
import Home from './pages/Home'
import Register from './pages/Register'
import Groups from './pages/Groups'
import Live from './pages/Live'
import Next from './pages/Next'
import Bracket from './pages/Bracket'
import Referee from './pages/Referee'
import Admin from './pages/Admin'
import type { Db } from './lib/types'

export interface PageProps { db: Db; loading: boolean; refresh: () => void }

function Shell() {
  const { db, loading, online, refresh } = useDb()
  const loc = useLocation()
  const fullscreen = new URLSearchParams(loc.search).has('tv')
  const p: PageProps = { db, loading, refresh }
  return (
    <div className="app">
      {!fullscreen && <TopBar online={online} />}
      <main>
      <Routes>
        <Route path="/" element={<Home {...p} />} />
        <Route path="/register" element={<Register {...p} />} />
        <Route path="/groups" element={<Groups {...p} />} />
        <Route path="/live" element={<Live {...p} />} />
        <Route path="/next" element={<Next {...p} />} />
        <Route path="/bracket" element={<Bracket {...p} />} />
        <Route path="/referee" element={<Referee {...p} />} />
        <Route path="/admin" element={<Admin {...p} />} />
        <Route path="*" element={<Home {...p} />} />
      </Routes>
      </main>
      {!fullscreen && <MobileTabBar />}
    </div>
  )
}

export default function App() {
  return <BrowserRouter><Shell /></BrowserRouter>
}
