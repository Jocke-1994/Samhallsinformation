import { citat, formatUtfärdat, säkerLänk, utanCitattecken } from '../../lib/viktigtNu'
import { useViktigtNu } from './useViktigtNu'

// Kritiska meddelanden (t.ex. VMA) som ett rött fält högst upp på sajten.
// Går inte att dölja medan meddelandet gäller.
export default function KritiskLarm() {
  const { kritiska, nu } = useViktigtNu()
  if (kritiska.length === 0) return null

  return (
    <>
      {kritiska.map((m) => {
        const länk = säkerLänk(m.lank)
        return (
          <div
            key={m.id}
            role="alert"
            className="bg-red-700 text-white px-4 md:px-6 py-3 md:py-3.5 flex gap-3 md:gap-3.5 items-start"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="shrink-0 mt-0.5"
            >
              <path d="M12 3l10 18H2z" />
              <path d="M12 10v4M12 17h.01" />
            </svg>
            <div className="flex-1 min-w-0 max-w-5xl">
              <p className="text-[11px] font-bold tracking-wider uppercase">
                Kritisk · Gäller nu{m.omrade !== 'Hela landet' ? ` · ${m.omrade}` : ''}
              </p>
              <p className="mt-0.5 text-base font-bold">{m.rubrik}</p>
              {utanCitattecken(m.text) && (
                <p className="mt-1 text-sm leading-snug">{citat(m.text)}</p>
              )}
              <p className="mt-1.5 text-xs text-red-100">
                {m.kalla} · {formatUtfärdat(m.visasFranUtc, nu)}
                {länk && (
                  <>
                    {' · '}
                    <a
                      href={länk}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white font-semibold underline underline-offset-2"
                    >
                      Läs mer hos källan ↗
                    </a>
                  </>
                )}
                {' · '}Kan inte döljas medan meddelandet gäller
              </p>
            </div>
          </div>
        )
      })}
    </>
  )
}
