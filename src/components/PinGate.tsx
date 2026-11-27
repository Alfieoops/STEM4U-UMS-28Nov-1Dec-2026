import { useState, type ReactNode } from 'react'
import { LockKeyhole } from 'lucide-react'
import { clearPin, getPin, rpc, setPin } from '../lib/supabase'
import { ErrorBox, useAction } from './ui'

/** Shows a PIN form until the shared referee PIN is verified on this device. */
export function PinGate({ title, children }: { title: string; children: (logout: () => void) => ReactNode }) {
  const [ok, setOk] = useState(() => !!getPin())
  const [value, setValue] = useState('')
  const { busy, error, setError, run } = useAction()
  const logout = () => { clearPin(); setOk(false) }

  if (ok) return <>{children(logout)}</>
  return (
    <div className="page" style={{ maxWidth: 440 }}>
      <form className="panel blue stack" onSubmit={(e) => {
        e.preventDefault()
        run(async () => {
          const good = await rpc<boolean>('verify_pin', { p_pin: value.trim() })
          if (!good) { setError('That PIN is not right. Check with the organiser.'); return }
          setPin(value.trim()); setOk(true)
        })
      }}>
        <div className="row" style={{ gap: 12 }}>
          <LockKeyhole aria-hidden style={{ width: 26, height: 26, color: 'var(--blue-ink)' }} />
          <h1 className="display" style={{ fontSize: 26 }}>{title}</h1>
        </div>
        <label className="field"><span>Crew PIN</span>
          <input type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" />
        </label>
        <div className="hint" style={{ marginTop: -6 }}>This device stays unlocked until you press Lock.</div>
        <ErrorBox error={error} />
        <button className="btn primary lg block" disabled={busy || !value}>{busy ? 'Checking…' : 'Unlock'}</button>
      </form>
    </div>
  )
}
