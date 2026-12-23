import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ViktigtNuMeddelande } from '../../api/viktigtNu'
import { NIVA_STIL, citat, formatKortDatum, säkerLänk, utanCitattecken } from '../../lib/viktigtNu'

function Ikon({ className }: { className: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16h.01" />
    </svg>
  )
}

// onDölj saknas i adminens förhandsvisning: då visas ingen Dölj-knapp.
export function Kort({ m, onDölj }: { m: ViktigtNuMeddelande; onDölj?: (id: string) => void }) {
  const stil = NIVA_STIL[m.niva] ?? NIVA_STIL.Viktigt
  const länk = säkerLänk(m.lank)
  return (
    <article className={`flex gap-3 items-start border rounded-xl px-3.5 py-3 ${stil.kort}`}>
      <span
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap mt-0.5 ${stil.pill}`}
      >
        {m.niva}
      </span>
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{m.rubrik}</h3>
        <p className="mt-0.5 text-[13px] leading-snug text-slate-600 dark:text-slate-300">
          {utanCitattecken(m.text) ? (
            citat(m.text)
          ) : (
            // Bara i admins förhandsvisning: publicerade meddelanden har alltid text.
            <span className="italic text-slate-400">Text från källan</span>
          )}
        </p>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          {m.kalla}
          {m.omrade !== 'Hela landet' && ` · ${m.omrade}`} · Gäller t.o.m.{' '}
          {formatKortDatum(m.visasTillUtc)}
          {länk && (
            <>
              {' · '}
              <a
                href={länk}
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-700 dark:text-violet-300 font-medium hover:underline"
              >
                Läs mer hos källan ↗
              </a>
            </>
          )}
        </p>
      </div>
      {onDölj && (
        <button
          type="button"
          onClick={() => onDölj(m.id)}
          aria-label={`Dölj meddelandet ${m.rubrik}`}
          className="text-slate-500 hover:text-slate-800 dark:hover:text-white text-lg leading-none p-1 -m-1 rounded"
        >
          ×
        </button>
      )}
    </article>
  )
}

// Mobil: listan i ett ark nedifrån. Esc och Stäng stänger, fokus stannar i arket.
function Ark({
  meddelanden,
  onDölj,
  onStäng,
}: {
  meddelanden: ViktigtNuMeddelande[]
  onDölj: (id: string) => void
  onStäng: () => void
}) {
  const rubrikId = useId()
  const arkRef = useRef<HTMLDivElement>(null)
  const stängRef = useRef<HTMLButtonElement>(null)
  const stängFn = useRef(onStäng)
  useEffect(() => {
    stängFn.current = onStäng
  })

  useEffect(() => {
    const tidigare = document.activeElement as HTMLElement | null
    stängRef.current?.focus()
    function vidTangent(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        stängFn.current()
        return
      }
      if (e.key === 'Tab' && arkRef.current) {
        const fokuserbara = arkRef.current.querySelectorAll<HTMLElement>('a[href], button')
        if (fokuserbara.length === 0) return
        const första = fokuserbara[0]
        const sista = fokuserbara[fokuserbara.length - 1]
        if (e.shiftKey && document.activeElement === första) {
          e.preventDefault()
          sista.focus()
        } else if (!e.shiftKey && document.activeElement === sista) {
          e.preventDefault()
          första.focus()
        }
      }
    }
    document.addEventListener('keydown', vidTangent, true)
    return () => {
      document.removeEventListener('keydown', vidTangent, true)
      // Knappen som öppnade arket finns inte kvar om sista meddelandet doldes.
      if (tidigare?.isConnected) tidigare.focus()
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end bg-black/40" onClick={onStäng}>
      <div
        ref={arkRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={rubrikId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[85dvh] overflow-y-auto bg-white dark:bg-slate-800 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-2"
      >
        <div className="flex items-center gap-2 mb-1">
          <Ikon className="text-amber-700 dark:text-amber-300" />
          <h2
            id={rubrikId}
            className="flex-1 text-xs font-bold tracking-wider uppercase text-amber-700 dark:text-amber-300"
          >
            Just nu
          </h2>
          <button
            ref={stängRef}
            type="button"
            onClick={onStäng}
            className="text-sm font-semibold text-slate-600 dark:text-slate-300 px-3 py-2 min-h-11 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Stäng
          </button>
        </div>
        {meddelanden.map((m) => (
          <Kort
            key={m.id}
            m={m}
            onDölj={(id) => {
              onDölj(id)
              // Den dolda knappen försvinner: håll fokus kvar i arket.
              stängRef.current?.focus()
            }}
          />
        ))}
      </div>
    </div>,
    document.body,
  )
}

// Fler än så på dator trycker ner flödet för långt; resten bakom "Visa fler".
// Listan är redan sorterad med det viktigaste först.
const MAX_PA_DATOR = 3

// "Just nu" överst i flödet: meddelanden från myndigheter (inte Kritisk,
// som ligger i det röda fältet). Dator: listan direkt under rubriken. Mobil:
// en rad ovanför rubriken som öppnar listan i ett ark, så flödet inte trycks
// ner. Kolumn: listan i mittkolumnen på dator i den nya designen, utan eget
// fält runt. Flödet anropar useViktigtNu en gång och skickar ner samma data till
// båda vyerna, så att dolda meddelanden stämmer i båda.
export default function ViktigtNuSektion({
  vy,
  övriga,
  onDölj,
}: {
  vy: 'mobil' | 'dator' | 'kolumn'
  övriga: ViktigtNuMeddelande[]
  onDölj: (id: string) => void
}) {
  const [arkÖppet, setArkÖppet] = useState(false)
  const [visaAlla, setAllaSynliga] = useState(false)

  if (övriga.length === 0) return null
  const allaSynliga = visaAlla || övriga.length <= MAX_PA_DATOR
  const antal = övriga.length
  const antalText = `${antal} ${antal === 1 ? 'meddelande' : 'meddelanden'}`

  if (vy === 'mobil') {
    return (
      <>
        <button
          type="button"
          onClick={() => setArkÖppet(true)}
          aria-haspopup="dialog"
          aria-label={`Just nu, ${antalText}. Öppna`}
          className="md:hidden w-full min-h-12 flex items-center gap-2.5 px-4 py-2.5 text-left bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 shrink-0"
        >
          <Ikon className="text-amber-700 dark:text-amber-300 shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-[11px] font-bold tracking-wider uppercase text-amber-700 dark:text-amber-300">
              Just nu · {antal}
            </span>
            <span className="block text-[13px] font-semibold text-slate-900 dark:text-white truncate">
              {övriga[0].rubrik}
            </span>
          </span>
          <span aria-hidden="true" className="text-amber-800 dark:text-amber-300">
            ›
          </span>
        </button>
        {arkÖppet && (
          <Ark meddelanden={övriga} onDölj={onDölj} onStäng={() => setArkÖppet(false)} />
        )}
      </>
    )
  }

  return (
    <section
      aria-label="Just nu"
      className={
        vy === 'kolumn'
          ? 'mb-5'
          : 'max-md:hidden bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-10 py-4 shrink-0'
      }
    >
      <div className={`flex flex-col gap-2 ${vy === 'kolumn' ? '' : 'max-w-3xl mx-auto'}`}>
        <div className="flex items-center gap-2">
          <Ikon className="text-violet-700 dark:text-violet-300" />
          <h2 className="text-xs font-bold tracking-wider uppercase text-violet-700 dark:text-violet-300">
            Just nu
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            · {antalText} från myndigheter
          </span>
        </div>
        {(allaSynliga ? övriga : övriga.slice(0, MAX_PA_DATOR)).map((m) => (
          <Kort key={m.id} m={m} onDölj={onDölj} />
        ))}
        {!allaSynliga && (
          <button
            type="button"
            onClick={() => setAllaSynliga(true)}
            className="self-start text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline px-1 py-1"
          >
            Visa {antal - MAX_PA_DATOR} till
          </button>
        )}
      </div>
    </section>
  )
}
