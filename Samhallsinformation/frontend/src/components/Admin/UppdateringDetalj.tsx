import type { Uppdatering } from '../../api/uppdateringar'
import { getTypConfig } from '../../lib/uppdateringTyp'
import { datumOchTid, kategori, type PushSkickad } from '../../lib/uppdateringStatus'
import Blad from '../common/Blad'

// Detaljbladet när man trycker på en uppdatering: innehåll, status och om
// pushen är skickad, innan man väljer vad man vill göra med den.

const STATUS_STIL = {
  publicerad: {
    text: 'Publicerad',
    klass:
      'bg-green-100 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800',
  },
  schemalagd: {
    text: 'Schemalagd',
    klass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:border-violet-800',
  },
  utkast: { text: 'Utkast', klass: 'bg-slate-100 text-slate-500 border-slate-200' },
} as const

function pushRad(u: Uppdatering, skickad: PushSkickad | null): string {
  if (skickad) {
    const antal = skickad.enheter === null ? '' : ` · ${skickad.enheter} enheter`
    return `Skickad ${datumOchTid(skickad.tid)}${antal}`
  }
  if (u.skickaPush && kategori(u) === 'schemalagd' && u.schemalagdPubliceringUtc)
    return `Skickas vid lanseringen ${datumOchTid(u.schemalagdPubliceringUtc)}`
  return u.skickaPush ? 'På, inte skickad' : 'Av'
}

export default function UppdateringDetalj({
  uppdatering: u,
  pushSkickad,
  pushOkänd,
  onStäng,
  onRedigera,
  onTogglePublicerad,
  onPush,
  onTaBort,
}: {
  uppdatering: Uppdatering
  pushSkickad: PushSkickad | null
  /** Aktivitetsloggen kunde inte läsas: säg det i stället för "inte skickad". */
  pushOkänd: boolean
  onStäng: () => void
  onRedigera: () => void
  onTogglePublicerad: () => void
  onPush: () => void
  onTaBort: () => void
}) {
  const status = STATUS_STIL[kategori(u)]
  return (
    <Blad
      onStäng={onStäng}
      rubrik={
        <>
          <p className="text-xs text-slate-400">
            {u.version ? `${u.version} · ` : ''}
            {u.datum.split('T')[0]}
          </p>
          <h2 className="text-base font-bold text-slate-800 break-words">{u.titel}</h2>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${status.klass}`}>
            {status.text}
          </span>
          {u.schemalagdPubliceringUtc && !u.publicerad && (
            <span className="text-xs text-slate-500 py-0.5">
              Lanseras {datumOchTid(u.schemalagdPubliceringUtc)}
            </span>
          )}
        </div>

        <ul className="flex flex-col gap-1.5">
          {u.punkter.map((p, i) => (
            <li key={i} className="flex gap-2 items-start text-sm text-slate-700">
              <span
                className={`shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap ${getTypConfig(p.typ).listPill}`}
              >
                {getTypConfig(p.typ).adminLabel}
              </span>
              <span className="min-w-0 break-words">{p.text}</span>
            </li>
          ))}
        </ul>

        <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3">
          <dt className="text-slate-400">Ny version-push</dt>
          <dd className="text-slate-700 text-right font-medium">
            {pushOkänd && !pushSkickad ? 'Okänt, loggen kunde inte läsas' : pushRad(u, pushSkickad)}
          </dd>
          <dt className="text-slate-400">Vad är nytt-ruta</dt>
          <dd className="text-slate-700 text-right">{u.visaVadArNytt ? 'På' : 'Av'}</dd>
          {u.schemalagdaFlaggor.length > 0 && (
            <>
              <dt className="text-slate-400">Flaggor</dt>
              <dd className="text-slate-700 text-right">{u.schemalagdaFlaggor.length} st</dd>
            </>
          )}
        </dl>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onRedigera}
            className="min-h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Redigera
          </button>
          <button
            type="button"
            onClick={onTogglePublicerad}
            className="min-h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {u.publicerad ? 'Avpublicera' : 'Publicera nu'}
          </button>
          <button
            type="button"
            onClick={onPush}
            className="col-span-2 min-h-11 rounded-xl border border-violet-200 bg-violet-50 text-sm font-medium text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-300 dark:hover:bg-violet-900"
          >
            {pushSkickad ? 'Skicka push igen…' : 'Skicka push…'}
          </button>
          <button
            type="button"
            onClick={onTaBort}
            className="col-span-2 min-h-10 rounded-xl text-sm font-medium text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
          >
            Ta bort
          </button>
        </div>
      </div>
    </Blad>
  )
}
