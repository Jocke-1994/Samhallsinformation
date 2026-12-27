import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google'
import { Link } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { GOOGLE_CLIENT_ID } from '../../lib/googleAuth'
import { visaFel } from '../../lib/felmeddelande'
import { lasJwt } from '../../lib/jwt'

export interface GoogleProfile {
  email: string
  name: string
}

interface Props {
  onError: (message: string) => void
  onStart?: () => void
  // isNewUser: true om Google-inloggningen skapade ett nytt konto, false om
  // den loggade in på ett redan befintligt (lösenords- eller Google-baserat).
  onSuccess?: (profile: GoogleProfile, isNewUser: boolean) => void
}

// Enbart för visning (t.ex. sammanfattningssteget i onboarding) — inte en
// säkerhetskontroll. Backend validerar samma token på riktigt mot Googles
// JWKS innan kontot skapas/loggas in.
function decodeGoogleProfile(idToken: string): GoogleProfile | null {
  const payload = lasJwt(idToken)
  if (typeof payload?.email !== 'string') return null
  return {
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name : payload.email,
  }
}

// Knappen ritas av Google och tar bara emot en bredd i pixlar, högst 400. I den nya
// designen ska den vara lika bred som fälten, även när telefonen vrids, så ytan den
// ligger i mäts. null tills den är mätt.
function useKnappbredd(ref: RefObject<HTMLDivElement | null>, nyDesign: boolean): number | null {
  const [mätt, setMätt] = useState<number | null>(null)
  useLayoutEffect(() => {
    const yta = ref.current
    if (!nyDesign || !yta) return
    const mät = () => setMätt(Math.min(400, yta.clientWidth) || 300)
    mät()
    if (typeof ResizeObserver === 'undefined') return
    const observatör = new ResizeObserver(mät)
    observatör.observe(yta)
    return () => observatör.disconnect()
  }, [ref, nyDesign])
  return nyDesign ? mätt : 300
}

// Klick på knappen räknas som godkännande (samma mönster som de flesta
// Google/Apple-inloggningar — texten under knappen är samtycket, ingen
// separat kryssruta). Backend kräver ändå acceptedTerms=true för att skapa
// ett nytt konto, så ett förbigått frontend-klick skapar aldrig ett konto
// utan godkännande.
export default function GoogleSignInButton({ onError, onStart, onSuccess }: Props) {
  const { loginWithGoogle } = useAuth()
  const { nyDesign } = useTheme()
  const ytaRef = useRef<HTMLDivElement>(null)
  const bredd = useKnappbredd(ytaRef, nyDesign)

  if (!GOOGLE_CLIENT_ID) return null

  async function handleSuccess(credentialResponse: CredentialResponse) {
    if (!credentialResponse.credential) {
      onError('Google-inloggningen gav inget svar. Försök igen.')
      return
    }
    onStart?.()
    try {
      const isNewUser = await loginWithGoogle(credentialResponse.credential, true)
      const profile = decodeGoogleProfile(credentialResponse.credential)
      onSuccess?.(profile ?? { email: '', name: '' }, isNewUser)
    } catch (err) {
      onError(visaFel(err, 'Något gick fel med Google-inloggningen'))
    }
  }

  return (
    <div ref={ytaRef} className="flex flex-col items-center gap-2">
      <div className={`flex items-center gap-3 w-full ${nyDesign ? 'mb-2' : ''}`}>
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
        <span className={nyDesign ? 'text-[13px] text-slate-600' : 'text-xs text-slate-400'}>
          eller
        </span>
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
      </div>

      {bredd !== null && (
        <GoogleLogin
          onSuccess={handleSuccess}
          onError={() => onError('Google-inloggningen misslyckades. Försök igen.')}
          text="continue_with"
          width={bredd}
          {...(nyDesign && { locale: 'sv', logo_alignment: 'center' as const })}
        />
      )}

      <p className="text-xs text-slate-400 text-center">
        Genom att fortsätta med Google godkänner du{' '}
        <Link
          to="/villkor"
          target="_blank"
          rel="noopener noreferrer"
          className="text-violet-600 hover:text-violet-500"
        >
          användarvillkoren
        </Link>
      </p>
    </div>
  )
}
