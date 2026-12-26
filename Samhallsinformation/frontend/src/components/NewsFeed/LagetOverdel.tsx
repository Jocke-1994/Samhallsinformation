import { useState } from 'react'
import {
  datumrubrik,
  lägesrubrik,
  platsetikett,
  type DagensLäge,
  type Platsstatus,
} from '../../lib/laget'
import { ingress, kortTid, platsnamn } from '../../lib/tidslinje'

// Överst på startsidan på mobil i den nya designen (flaggan ny_design): datum,
// platsknapp, en rubrik som sammanfattar dagen och korten med dagens kritiska
// larm och viktiga händelser. En lugn dag visas bara rubriken.

// Fler viktiga än så visas inte som kort, så att flödet syns på skärmen.
const MAX_VIKTIGA = 3

interface Props {
  läge: DagensLäge
  nu: number
  /** Källans namn per sourceId. */
  källnamn: Record<number, string>
  /** Platserna som valts i platsfiltret. */
  platser: string[]
  platsstatus: Platsstatus
  /** Platsknappen visas bara när platsfiltret finns (flaggan flode_platsfilter). */
  visaPlatsknapp: boolean
  onVäljPlats: () => void
  onÖppna: (id: string) => void
  onFörsökIgen: () => void
}

export default function LagetOverdel({
  läge,
  nu,
  källnamn,
  platser,
  platsstatus,
  visaPlatsknapp,
  onVäljPlats,
  onÖppna,
  onFörsökIgen,
}: Props) {
  const [visaAlla, setVisaAlla] = useState(false)
  const viktiga = visaAlla ? läge.viktiga : läge.viktiga.slice(0, MAX_VIKTIGA)
  const harKort = läge.kritiska.length > 0 || viktiga.length > 0

  return (
    <div>
      <header className="bg-violet-600 dark:bg-violet-950 text-white px-4 pt-3.5 pb-[30px]">
        <div className="flex items-center justify-between gap-3">
          <p className="shrink-0 text-sm font-semibold">{datumrubrik(new Date(nu))}</p>
          {visaPlatsknapp && (
            <button
              type="button"
              onClick={onVäljPlats}
              aria-label={`Plats: ${platsetikett(platser)}. Byt plats`}
              className="h-11 px-3.5 rounded-full bg-violet-700 dark:bg-violet-800 text-white text-[13px] font-semibold min-w-0 flex items-center gap-1"
            >
              <span className="truncate">{platsetikett(platser)}</span> ▾
            </button>
          )}
        </div>
        <h1 className="text-2xl font-bold leading-tight tracking-tight mt-2">
          {lägesrubrik(läge, platser.length > 0, platsstatus)}
        </h1>
        {platsstatus === 'fel' && (
          <button
            type="button"
            onClick={onFörsökIgen}
            className="mt-3 h-11 px-4 rounded-full bg-white/15 text-sm font-semibold"
          >
            Försök igen
          </button>
        )}
      </header>

      {harKort && (
        <section
          aria-label="Läget"
          className="relative -mt-[18px] mx-3 rounded-2xl overflow-hidden not-dark:bg-white dark:bg-slate-900 border not-dark:border-slate-200 dark:border-slate-800"
        >
          {läge.kritiska.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onÖppna(e.id)}
              className="block w-full text-left bg-[#b91c1c] text-white px-3.5 py-3 border-b border-red-900 last:border-b-0"
            >
              <span className="flex justify-between gap-2 text-xs font-semibold">
                <span>Kritisk · {källnamn[e.sourceId] ?? 'Okänd källa'}</span>
                <span className="shrink-0">{kortTid(e.publishedAt, new Date(nu))}</span>
              </span>
              <span className="block text-base font-bold leading-snug mt-0.5">{e.title}</span>
            </button>
          ))}
          {viktiga.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onÖppna(e.id)}
              className="flex w-full items-center gap-2.5 text-left px-3.5 py-2.5 text-slate-900 dark:text-slate-100 border-b not-dark:border-slate-200 dark:border-slate-800 last:border-b-0"
            >
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${e.severity === 'Kritisk' ? 'bg-red-600' : 'bg-amber-500'}`}
              />
              <span className="flex-1 min-w-0">
                <span
                  className={`flex justify-between gap-2 text-xs font-semibold ${
                    e.severity === 'Kritisk'
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <span className="min-w-0 truncate">
                    {e.severity} · {källnamn[e.sourceId] ?? 'Okänd källa'} · {platsnamn(e)}
                  </span>
                  <span className="shrink-0">{kortTid(e.publishedAt, new Date(nu))}</span>
                </span>
                <span className="block text-sm font-semibold leading-snug mt-px">{e.title}</span>
                {ingress(e) && (
                  <span className="text-[13px] leading-snug text-slate-600 line-clamp-1">
                    {ingress(e)}
                  </span>
                )}
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ›
              </span>
            </button>
          ))}
          {läge.viktiga.length > MAX_VIKTIGA && (
            <button
              type="button"
              onClick={() => setVisaAlla((v) => !v)}
              aria-expanded={visaAlla}
              className="w-full px-3.5 py-3 text-left text-sm font-semibold text-violet-700 dark:text-violet-300"
            >
              {visaAlla ? 'Visa färre' : `Visa alla ${läge.viktiga.length} viktiga`}
            </button>
          )}
        </section>
      )}
    </div>
  )
}
