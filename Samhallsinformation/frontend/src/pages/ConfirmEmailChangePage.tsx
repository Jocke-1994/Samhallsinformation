import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { confirmEmailChange } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import Kontosida from '../components/Auth/Kontosida'

type Status = 'confirming' | 'success' | 'error'

export default function ConfirmEmailChangePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { isLoggedIn, refreshSession } = useAuth()
  const token = params.get('token') ?? ''

  const [status, setStatus] = useState<Status>(token ? 'confirming' : 'error')
  const [error, setError] = useState<string | null>(null)
  const attempted = useRef(false)

  useEffect(() => {
    if (!token || attempted.current) return
    attempted.current = true
    confirmEmailChange(token)
      .then(async () => {
        // En redan inloggad sessions token har fortfarande den gamla
        // e-post-claimen inbakad — hämta en ny efter det lyckade bytet.
        if (isLoggedIn) await refreshSession()
        setStatus('success')
        setTimeout(() => navigate('/profil', { replace: true }), 3000)
      })
      .catch((err) => {
        setStatus('error')
        setError(err instanceof Error ? err.message : 'Något gick fel')
      })
  }, [token, navigate, isLoggedIn, refreshSession])

  return (
    <Kontosida titel="Byt e-postadress">
      <div className="text-center">
        {status === 'confirming' && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Bekräftar din nya e-postadress…
          </p>
        )}
        {status === 'success' && (
          <>
            <div className="text-3xl mb-4">✅</div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Din nya e-postadress är bekräftad!
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Av säkerhetsskäl har alla enheter loggats ut — logga in igen med din nya adress.
            </p>
            <p className="text-xs text-slate-400 mt-2">Du skickas vidare…</p>
          </>
        )}
        {status === 'error' && (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {error ?? 'Länken är ogiltig eller har gått ut.'}
            </p>
            <Link
              to="/"
              className="text-violet-600 hover:text-violet-500 text-sm mt-3 inline-block"
            >
              Till startsidan
            </Link>
          </>
        )}
      </div>
    </Kontosida>
  )
}
