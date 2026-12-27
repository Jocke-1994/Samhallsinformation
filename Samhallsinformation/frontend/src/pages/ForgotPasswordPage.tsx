import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Falt, Felruta, Skicka } from '../components/Auth/Formular'
import Kontosida from '../components/Auth/Kontosida'

const API_BASE = import.meta.env.VITE_API_URL ?? ''

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!res.ok) throw new Error('Något gick fel')
      setSent(true)
    } catch {
      setError('Något gick fel, försök igen')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Kontosida
      titel="Glömt lösenordet"
      gammalRad="Återställ lösenord"
      tillbakapil
      under={
        <Link to="/login" className="text-violet-600 hover:text-violet-500 font-medium">
          Tillbaka till inloggning
        </Link>
      }
    >
      {sent ? (
        <div role="status" className="text-center py-2">
          <div className="text-3xl mb-4">📬</div>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Om e-postadressen finns skickas ett återställningsmejl inom kort.
          </p>
          <p className="text-xs text-slate-400 mt-2">Kolla skräpposten om du inte hittar det.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Ange din e-postadress så skickar vi en länk för att återställa ditt lösenord.
          </p>
          <Falt
            etikett="E-post"
            type="email"
            autoComplete="username"
            value={email}
            onÄndra={setEmail}
            placeholder="din@epost.se"
            required
          />
          {error && <Felruta>{error}</Felruta>}
          <Skicka laddar={loading}>{loading ? 'Skickar…' : 'Skicka återställningslänk'}</Skicka>
        </form>
      )}
    </Kontosida>
  )
}
