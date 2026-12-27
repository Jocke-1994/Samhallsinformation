import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Falt, Felruta, Skicka } from '../components/Auth/Formular'
import Kontosida from '../components/Auth/Kontosida'
import { visaFel } from '../lib/felmeddelande'

const API_BASE = import.meta.env.VITE_API_URL ?? ''

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (password !== confirm) return setError('Lösenorden matchar inte')
    if (password.length < 8) return setError('Lösenordet måste vara minst 8 tecken')
    setLoading(true)
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Något gick fel')
      setDone(true)
      setTimeout(() => navigate('/login', { replace: true }), 3000)
    } catch (err) {
      setError(visaFel(err, 'Något gick fel, försök igen'))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <Kontosida titel="Välj nytt lösenord">
        <div className="text-center">
          <p className="text-slate-600 dark:text-slate-300">Ogiltig återställningslänk.</p>
          <Link
            to="/login"
            className="text-violet-600 hover:text-violet-500 text-sm mt-2 inline-block"
          >
            Tillbaka till inloggning
          </Link>
        </div>
      </Kontosida>
    )
  }

  return (
    <Kontosida titel="Välj nytt lösenord" gammalRad="Välj nytt lösenord">
      {done ? (
        <div role="status" className="text-center py-2">
          <div className="text-3xl mb-4">✅</div>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Lösenordet är uppdaterat!
          </p>
          <p className="text-xs text-slate-400 mt-2">Du skickas vidare till inloggningen…</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Falt
            etikett="Nytt lösenord"
            type="password"
            autoComplete="new-password"
            value={password}
            onÄndra={setPassword}
            placeholder="Minst 8 tecken"
            required
          />
          <Falt
            etikett="Bekräfta lösenord"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onÄndra={setConfirm}
            placeholder="••••••••"
            required
          />
          {error && <Felruta>{error}</Felruta>}
          <Skicka laddar={loading}>{loading ? 'Sparar…' : 'Spara nytt lösenord'}</Skicka>
        </form>
      )}
    </Kontosida>
  )
}
