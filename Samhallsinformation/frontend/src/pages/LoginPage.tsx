import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { Falt, Felruta, Skicka } from '../components/Auth/Formular'
import GoogleSignInButton from '../components/Auth/GoogleSignInButton'
import Kontosida from '../components/Auth/Kontosida'
import { visaFel } from '../lib/felmeddelande'

export default function LoginPage() {
  const { login } = useAuth()
  const { nyDesign } = useTheme()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const redirect = params.get('redirect') ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login(email, password)
      navigate(redirect, { replace: true })
    } catch (err) {
      setError(
        visaFel(err, 'Det gick inte att logga in. Kontrollera anslutningen och försök igen.'),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <Kontosida
      titel="Logga in"
      gammalRad="Logga in på ditt konto"
      ingress="Få ett eget flöde för dina platser."
      tillbakapil
      under={
        <>
          Inget konto?{' '}
          <Link
            to={`/register${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
            className="text-violet-600 hover:text-violet-500 font-medium"
          >
            Skapa ett här
          </Link>
          {!nyDesign && (
            <p className="text-xs text-slate-400 mt-4">
              Samhällsinformation — opartisk myndighetsinformation
            </p>
          )}
        </>
      }
    >
      <form onSubmit={handleSubmit} className={`flex flex-col ${nyDesign ? 'gap-3.5' : 'gap-4'}`}>
        <Falt
          etikett="E-post"
          type="email"
          autoComplete="username"
          value={email}
          onÄndra={setEmail}
          placeholder="din@epost.se"
          required
        />
        <Falt
          etikett="Lösenord"
          type="password"
          autoComplete="current-password"
          value={password}
          onÄndra={setPassword}
          placeholder="••••••••"
          required
          bredvid={
            <Link
              to="/forgot-password"
              className={`text-violet-600 hover:text-violet-500 ${nyDesign ? 'text-[13px] font-semibold' : 'text-xs'}`}
            >
              Glömt lösenordet?
            </Link>
          }
        />
        {error && <Felruta>{error}</Felruta>}
        <Skicka laddar={loading}>{loading ? 'Loggar in…' : 'Logga in'}</Skicka>
      </form>

      <div className={nyDesign ? 'mt-4' : 'mt-5'}>
        <GoogleSignInButton
          onStart={() => {
            setError(null)
            setLoading(true)
          }}
          onError={(message) => {
            setError(message)
            setLoading(false)
          }}
          onSuccess={(profile, isNewUser) => {
            if (isNewUser) {
              // Det fanns inget konto, så ett nytt skapades: visa samma guide som efter
              // Google-knappen på /register, från Källor-steget.
              navigate(`/register?redirect=${encodeURIComponent(redirect)}`, {
                replace: true,
                state: { nyttGoogleKonto: profile },
              })
              return
            }
            navigate(redirect, { replace: true })
          }}
        />
      </div>
    </Kontosida>
  )
}
