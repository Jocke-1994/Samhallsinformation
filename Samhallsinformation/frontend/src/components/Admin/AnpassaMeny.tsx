import { useState } from 'react'
import Blad from '../common/Blad'
import { MutationFel } from '../common/HamtningsStatus'
import { ADMIN_NAV, type AdminRoll, type AdminSection } from '../../lib/adminNavigering'
import { MAX_EGNA_SIDOR, STANDARDMENY, ärStandard, valbaraSidor } from '../../lib/adminBottenmeny'
import { SIDIKON } from './adminSidikoner'

// Anpassa bottenmenyn (admin på mobil, steg 7): flytta, ta bort och lägg till
// sidor. Högst fyra egna; Mer ligger alltid sist. Inget sparas förrän man
// trycker Spara, och då sparas menyn på kontot.

const NAMN = Object.fromEntries(ADMIN_NAV.map((n) => [n.key, n.label])) as Record<
  AdminSection,
  string
>

const pilKnapp =
  'w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent'

export default function AnpassaMeny({
  roll,
  nuvarande,
  sparar,
  fel,
  onSpara,
  onStäng,
}: {
  roll: AdminRoll
  nuvarande: AdminSection[]
  sparar: boolean
  fel: unknown
  /** null = återställ standardmenyn för rollen. */
  onSpara: (sidor: AdminSection[] | null) => void
  onStäng: () => void
}) {
  const [sidor, setSidor] = useState<AdminSection[]>(nuvarande)
  const full = sidor.length >= MAX_EGNA_SIDOR
  const kanLäggasTill = valbaraSidor(roll).filter((s) => !sidor.includes(s))
  const oförändrad = sidor.length === nuvarande.length && sidor.every((s, i) => s === nuvarande[i])

  function flytta(index: number, steg: -1 | 1) {
    setSidor((nu) => {
      const kopia = [...nu]
      const [sida] = kopia.splice(index, 1)
      kopia.splice(index + steg, 0, sida)
      return kopia
    })
  }

  return (
    <Blad
      rubrik={<h2 className="text-base font-bold text-slate-800">Anpassa menyn</h2>}
      onStäng={onStäng}
    >
      <div className="flex flex-col gap-4">
        <section aria-labelledby="anpassa-i-menyn" className="flex flex-col gap-1.5">
          <h3 id="anpassa-i-menyn" className="text-xs font-medium text-slate-500">
            I menyn ({sidor.length} av {MAX_EGNA_SIDOR}) · flytta med pilarna
          </h3>
          <ul className="flex flex-col gap-1.5">
            {sidor.map((s, i) => (
              <li
                key={s}
                className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white pl-3 pr-1 py-1"
              >
                <span className="text-slate-500 shrink-0">{SIDIKON[s]}</span>
                <span className="flex-1 min-w-0 truncate text-sm font-medium text-slate-800 ml-2">
                  {NAMN[s]}
                </span>
                <button
                  type="button"
                  onClick={() => flytta(i, -1)}
                  disabled={i === 0}
                  aria-label={`Flytta upp ${NAMN[s]}`}
                  className={pilKnapp}
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => flytta(i, 1)}
                  disabled={i === sidor.length - 1}
                  aria-label={`Flytta ned ${NAMN[s]}`}
                  className={pilKnapp}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => setSidor((nu) => nu.filter((x) => x !== s))}
                  aria-label={`Ta bort ${NAMN[s]} ur menyn`}
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  ✕
                </button>
              </li>
            ))}
            <li className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-sm text-slate-400">
              <span className="flex-1">Mer</span>
              <span className="text-xs">alltid sist</span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="anpassa-kan-laggas-till" className="flex flex-col gap-1.5">
          <h3 id="anpassa-kan-laggas-till" className="text-xs font-medium text-slate-500">
            Kan läggas till
          </h3>
          {full && (
            <p className="text-xs text-slate-500">Menyn är full. Ta bort en sida för att byta.</p>
          )}
          <ul className="flex flex-col gap-1.5">
            {kanLäggasTill.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => setSidor((nu) => [...nu, s])}
                  disabled={full}
                  aria-label={`Lägg till ${NAMN[s]}`}
                  className="w-full flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-left disabled:opacity-40"
                >
                  <span className="text-slate-500 shrink-0">{SIDIKON[s]}</span>
                  <span className="flex-1 text-sm text-slate-700 ml-1">{NAMN[s]}</span>
                  <span aria-hidden="true" className="text-violet-600 text-lg leading-none">
                    +
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <MutationFel fel={fel} reserv="Menyn kunde inte sparas. Försök igen." />

        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onStäng}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
            >
              Avbryt
            </button>
            <button
              type="button"
              onClick={() => onSpara(ärStandard(roll, sidor) ? null : sidor)}
              disabled={sparar || oförändrad}
              className="flex-1 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold disabled:opacity-40"
            >
              {sparar ? 'Sparar…' : 'Spara'}
            </button>
          </div>
          {!ärStandard(roll, sidor) && (
            <button
              type="button"
              onClick={() => setSidor(STANDARDMENY[roll])}
              className="text-xs font-medium text-violet-600 py-1"
            >
              Återställ standardmenyn
            </button>
          )}
        </div>
      </div>
    </Blad>
  )
}
