import { useState } from 'react'
import type { Uppdatering } from '../../api/uppdateringar'
import {
  datumOchTid,
  kategori,
  sorteraFörLista,
  type PushSkickad,
} from '../../lib/uppdateringStatus'

// Listan på mobil: filter med antal, kommande överst, en rad per uppdatering.
// Ett tryck öppnar detaljbladet (hanteras av föräldern).

type Filter = 'alla' | 'schemalagd' | 'utkast'

const TOMT: Record<Filter, string> = {
  alla: 'Inga uppdateringar än.',
  schemalagd: 'Bara uppdateringar med en lanseringstid som inte har passerat.',
  utkast: 'Ett utkast sparas när du trycker "Spara som utkast" i en ny uppdatering.',
}

function Rad({
  u,
  push,
  onVälj,
}: {
  u: Uppdatering
  push: PushSkickad | null
  onVälj: () => void
}) {
  const kat = kategori(u)
  const datum = new Date(kat === 'schemalagd' ? u.schemalagdPubliceringUtc! : u.datum)
  const delar = [u.version]
  if (kat === 'schemalagd') {
    delar.push(`Lanseras ${datumOchTid(u.schemalagdPubliceringUtc!)}`)
    if (u.skickaPush) delar.push('push på')
  } else if (kat === 'publicerad') {
    delar.push(push ? 'Ny version-push skickad' : 'Publicerad')
  } else {
    delar.push('Utkast')
  }
  return (
    <li>
      <button
        type="button"
        onClick={onVälj}
        className={`w-full flex gap-3 items-center text-left rounded-xl border px-3 py-2.5 bg-white hover:bg-slate-50 ${
          kat === 'schemalagd' ? 'border-violet-300 dark:border-violet-700' : 'border-slate-200'
        }`}
      >
        <span className="w-11 shrink-0 text-center rounded-lg bg-slate-50 border border-slate-200 py-1">
          <span className="block text-sm font-extrabold text-slate-800 leading-tight">
            {datum.getDate()}
          </span>
          <span className="block text-[9px] font-bold text-slate-400 uppercase">
            {datum.toLocaleDateString('sv-SE', { month: 'short' }).replace('.', '')}
          </span>
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-slate-800 break-words">{u.titel}</span>
          <span className="block text-xs text-slate-500 mt-0.5">
            {delar.filter(Boolean).join(' · ')}
          </span>
        </span>
        <span aria-hidden="true" className="text-slate-300">
          ›
        </span>
      </button>
    </li>
  )
}

function Grupp({ rubrik, children }: { rubrik: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{rubrik}</h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  )
}

export default function UppdateringarMobilLista({
  uppdateringar,
  pushFör,
  onVälj,
  onNy,
  onPushUtanUppdatering,
}: {
  uppdateringar: Uppdatering[]
  pushFör: (u: Uppdatering) => PushSkickad | null
  onVälj: (u: Uppdatering) => void
  onNy: () => void
  onPushUtanUppdatering: () => void
}) {
  const [filter, setFilter] = useState<Filter>('alla')
  const { kommande, publicerade, utkast } = sorteraFörLista(uppdateringar)
  const antal: Record<Filter, number> = {
    alla: uppdateringar.length,
    schemalagd: kommande.length,
    utkast: utkast.length,
  }
  const visa = (lista: Uppdatering[]) =>
    lista.map((u) => <Rad key={u.id} u={u} push={pushFör(u)} onVälj={() => onVälj(u)} />)

  const grupper =
    filter === 'alla'
      ? [
          ['Kommande', kommande],
          ['Publicerade', publicerade],
          ['Utkast', utkast],
        ]
      : filter === 'schemalagd'
        ? [['Kommande', kommande]]
        : [['Utkast', utkast]]
  const synliga = (grupper as [string, Uppdatering[]][]).filter(([, l]) => l.length > 0)

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Filter" className="flex gap-1.5">
        {(
          [
            ['alla', 'Alla'],
            ['schemalagd', 'Schemalagda'],
            ['utkast', 'Utkast'],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={filter === v}
            onClick={() => setFilter(v)}
            className={`min-h-9 px-3 rounded-full text-xs font-semibold border transition-colors ${
              filter === v
                ? 'bg-violet-100 text-violet-700 border-violet-300 dark:bg-violet-950 dark:text-violet-300 dark:border-violet-700'
                : 'bg-white text-slate-500 border-slate-200'
            }`}
          >
            {label} {antal[v]}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onNy}
        className="w-full min-h-11 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
      >
        + Ny uppdatering
      </button>

      {synliga.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center">
          {filter === 'utkast' && (
            <p className="text-sm font-semibold text-slate-700">Inga utkast</p>
          )}
          <p className="text-xs text-slate-500 mt-1">{TOMT[filter]}</p>
        </div>
      ) : (
        synliga.map(([rubrik, lista]) => (
          <Grupp key={rubrik} rubrik={rubrik}>
            {visa(lista)}
          </Grupp>
        ))
      )}

      {filter === 'alla' && (
        <section className="flex flex-col gap-2 mt-2">
          <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Övrigt</h3>
          <button
            type="button"
            onClick={onPushUtanUppdatering}
            className="w-full text-left rounded-xl border border-slate-200 bg-white px-3 py-2.5 hover:bg-slate-50"
          >
            <span className="block text-sm font-semibold text-slate-800">
              Push utan uppdatering
            </span>
            <span className="block text-xs text-slate-500 mt-0.5">
              Om något behöver nå ut utan en egen uppdatering. Samma förhandsvisning och
              bekräftelse.
            </span>
          </button>
        </section>
      )}
    </div>
  )
}
