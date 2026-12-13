import { useState, useMemo, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  fetchAdminActivityLog,
  undoActivityLogEntry,
  type LoggPost,
  type ÅngraData,
  type AktörTyp,
} from '../../api/activityLog'
import { saveAdminUserEvent, unsaveAdminUserEvent } from '../../api/adminUsers'
import { visaFel } from '../../lib/felmeddelande'
import HamtningsStatus from '../common/HamtningsStatus'

export type LoggTyp =
  | 'Ingestor'
  | 'Notis'
  | 'Fel'
  | 'Kontoåtgärd'
  | 'Konfiguration'
  | 'Konto'
  | 'Ärende'
  | 'Push'
  | 'Registrering'
  | 'Säkerhet'
type LoggStatus = 'OK' | 'Fel' | 'Varning'
type TidsFilter = 'Idag' | '7 dagar' | '30 dagar' | 'Alla'

interface LoggRad {
  id: string
  tid: string
  datum: string
  typ: LoggTyp
  rubrik: string
  detalj: string
  status: LoggStatus
  vem?: string
  ångrad?: boolean
  ångraData?: ÅngraData
  relateratÄrendeId?: string | null
}

// Skickade notiser saknar en global lista i backend (bara per användare, i Användare →
// Notishistorik) — därför visas inga notisrader här. Tidigare mockrader borttagna (V3-20).

const SIDA_STORLEK = 8

export const TYP_MÄRKE: Record<LoggTyp, string> = {
  Ingestor: 'bg-sky-100 text-sky-700',
  Notis: 'bg-violet-100 text-violet-700',
  Fel: 'bg-red-100 text-red-700',
  Kontoåtgärd: 'bg-emerald-100 text-emerald-700',
  Konfiguration: 'bg-slate-200 text-slate-700',
  Konto: 'bg-orange-100 text-orange-700',
  Ärende: 'bg-blue-100 text-blue-700',
  Push: 'bg-fuchsia-100 text-fuchsia-700',
  Registrering: 'bg-teal-100 text-teal-700',
  Säkerhet: 'bg-rose-100 text-rose-700',
}

export const TYP_IKON: Record<LoggTyp, string> = {
  Ingestor: '⚙️',
  Notis: '🔔',
  Fel: '⚠️',
  Kontoåtgärd: '👤',
  Konfiguration: '🛠️',
  Konto: '🔒',
  Ärende: '🎫',
  Push: '📣',
  Registrering: '✨',
  Säkerhet: '🛡️',
}

const STATUS_MÄRKE: Record<LoggStatus, string> = {
  OK: 'bg-green-100 text-green-700',
  Varning: 'bg-amber-100 text-amber-700',
  Fel: 'bg-red-100 text-red-700',
}

export const STATUS_PRICK: Record<LoggStatus, string> = {
  OK: 'bg-green-500',
  Varning: 'bg-amber-400',
  Fel: 'bg-red-500',
}

// Skickas till backend som `från`.
function datumGräns(filter: TidsFilter): string | null {
  if (filter === 'Alla') return null
  const d = new Date()
  if (filter === 'Idag') return d.toISOString().slice(0, 10)
  if (filter === '7 dagar') {
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  }
  if (filter === '30 dagar') {
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  }
  return null
}

function postTillRad(p: LoggPost): LoggRad {
  const d = new Date(p.tid)
  return {
    id: p.id,
    tid: d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }),
    datum: d.toISOString().slice(0, 10),
    typ: p.typ,
    rubrik: p.rubrik,
    detalj: p.detalj,
    status: p.status,
    vem: p.vem,
    ångrad: p.ångrad,
    ångraData: p.ångraData,
    relateratÄrendeId: p.relateratÄrendeId,
  }
}

// E6#16: (a) korrekt CSV-escaping — varje cell omsluts i citattecken och ett
// citattecken i värdet dubblas (RFC 4180), så kommatecken/semikolon/radbrytningar
// i fritext (t.ex. ärenderubriker) aldrig kan bryta kolumnstrukturen.
// (b) formelinjektionsskydd (OWASP) — ett värde som BÖRJAR med = + - @ eller en
// tabb/CR (t.ex. ett fritt användarnamn som "=HYPERLINK(...)") prefixas med en
// apostrof, så Excel/Sheets aldrig tolkar cellen som en formel.
export function escapaCsvCell(värde: string): string {
  let v = värde ?? ''
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`
  return `"${v.replace(/"/g, '""')}"`
}

export function exporteraCsv(rader: LoggRad[]) {
  const huvud = ['Datum', 'Tid', 'Typ', 'Rubrik', 'Detalj', 'Status', 'Vem']
  const rader_ = rader.map((r) => [
    r.datum,
    r.tid,
    r.typ,
    r.rubrik,
    r.detalj,
    r.status,
    r.vem ?? '',
  ])
  const csv = [huvud, ...rader_].map((r) => r.map(escapaCsvCell).join(';')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `aktivitetslogg-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

interface Props {
  onÖppnaÄrende?: (id: string) => void
}

export default function Aktivitetslogg({ onÖppnaÄrende }: Props = {}) {
  const [aktörFilter, setAktörFilter] = useState<AktörTyp | 'Alla'>('Alla')
  const [typFilter, setTypFilter] = useState<LoggTyp | 'Alla'>('Alla')
  const [tidsFilter, setTidsFilter] = useState<TidsFilter>('Alla')
  const [sökning, setSökning] = useState('')
  const [gräns, setGräns] = useState(SIDA_STORLEK)
  const [expandadId, setExpandadId] = useState<string | null>(null)
  const [väntarÅngra, setVäntarÅngra] = useState<string | null>(null)
  const queryClient = useQueryClient()

  // 'Notis' finns inte i backend (ingen global notislista) — filtret ger då inga rader.
  const serverTyp = typFilter === 'Alla' || typFilter === 'Notis' ? undefined : typFilter

  const loggFråga = useQuery({
    queryKey: ['admin-activity-log', aktörFilter, serverTyp, tidsFilter, sökning, gräns],
    queryFn: () =>
      fetchAdminActivityLog({
        aktörTyp: aktörFilter === 'Alla' ? undefined : aktörFilter,
        typ: serverTyp,
        sök: sökning || undefined,
        från: datumGräns(tidsFilter) ?? undefined,
        gräns,
      }),
  })

  const { data } = loggFråga

  const undoMutation = useMutation({
    mutationFn: undoActivityLogEntry,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-activity-log'] }),
  })

  const serverRader = useMemo(() => (data?.rader ?? []).map(postTillRad), [data])
  const visade = useMemo(
    () =>
      (typFilter === 'Notis' ? [] : [...serverRader]).sort((a, b) =>
        (b.datum + b.tid).localeCompare(a.datum + a.tid),
      ),
    [serverRader, typFilter],
  )

  const totalt = typFilter === 'Notis' ? 0 : (data?.totalt ?? 0)
  const harFler = (data?.totalt ?? 0) > gräns

  function nollställFilter() {
    setAktörFilter('Alla')
    setTypFilter('Alla')
    setTidsFilter('Alla')
    setSökning('')
    setGräns(SIDA_STORLEK)
  }

  // Ångra består av två steg: (1) den riktiga ändringen mot användaren, (2) att markera
  // loggraden som ångrad. V3-8 (E6#19): en lås (ref, inte state — två klick i samma
  // tick ser annars båda "ledigt") stoppar dubbelklick, fel visas vid raden, och lyckas
  // steg 1 men inte steg 2 sägs det tydligt vad som gjorts — steg 1 körs då aldrig om.
  const ångraLås = useRef(false)
  const [ångrarId, setÅngrarId] = useState<string | null>(null)
  const [ångraFel, setÅngraFel] = useState<{ id: string; text: string } | null>(null)
  // Rader där ändringen är genomförd men loggraden inte hunnit markeras som ångrad.
  const [halvÅngrade, setHalvÅngrade] = useState<Set<string>>(new Set())

  async function ångra(rad: LoggRad) {
    if (!rad.ångraData || ångraLås.current) return
    const halvt = halvÅngrade.has(rad.id)
    if (väntarÅngra !== rad.id && !halvt) {
      setVäntarÅngra(rad.id)
      return
    }
    ångraLås.current = true
    setÅngrarId(rad.id)
    setÅngraFel(null)
    try {
      if (!halvt) {
        const { anvandareId, handelse, undoAction } = rad.ångraData
        try {
          if (undoAction === 'lägg-till') await saveAdminUserEvent(anvandareId, handelse.eventId)
          else await unsaveAdminUserEvent(anvandareId, handelse.eventId)
        } catch (fel) {
          setÅngraFel({
            id: rad.id,
            text: `${visaFel(fel, 'Kunde inte ångra.')} Ingenting har ändrats — försök igen.`,
          })
          return
        }
        setHalvÅngrade((prev) => new Set(prev).add(rad.id))
      }
      try {
        await undoMutation.mutateAsync(rad.id)
        setHalvÅngrade((prev) => {
          const ny = new Set(prev)
          ny.delete(rad.id)
          return ny
        })
        setVäntarÅngra(null)
      } catch (fel) {
        setÅngraFel({
          id: rad.id,
          text: `${visaFel(fel, 'Kunde inte markera raden som ångrad.')} Själva ändringen är redan gjord (${rad.ångraData.undoAction === 'lägg-till' ? 'händelsen är sparad hos användaren igen' : 'händelsen är borttagen från användarens sparade'}), men raden är inte markerad som ångrad. Klicka på "Markera som ångrad" — ångra inte på nytt.`,
        })
      }
    } finally {
      ångraLås.current = false
      setÅngrarId(null)
    }
  }

  const filterAktivt =
    aktörFilter !== 'Alla' || typFilter !== 'Alla' || tidsFilter !== 'Alla' || sökning !== ''

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            Aktivitetslogg
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Komplett sanningskälla för admin/system-händelser — konfiguration, kontolivscykel,
            ärenden, push, ingestor-körningar och registreringar. Skickade notiser loggas inte här
            än.
          </p>
        </div>
        <button
          onClick={() => exporteraCsv(visade)}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-colors"
          title="Exportera aktuellt urval som CSV"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Exportera CSV
        </button>
      </div>

      {/* Sammanfattning */}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        {[
          // "—" (okänt) i stället för 0 när loggen inte hämtats — 0 fel får aldrig betyda "vet ej".
          {
            label: 'Ingestor-körningar',
            kort: 'Ingestor',
            value: data ? data.sammanfattning.ingestor : '—',
            color: 'text-sky-600',
            ikon: '⚙️',
          },
          {
            label: 'Skickade notiser (ej kopplat)',
            kort: 'Notiser',
            value: '—',
            color: 'text-slate-300',
            ikon: '🔔',
          },
          {
            label: 'Fel',
            kort: 'Fel',
            value: data ? data.sammanfattning.fel : '—',
            color: 'text-red-500',
            ikon: '❌',
          },
          {
            label: 'Varningar',
            kort: 'Varningar',
            value: data ? data.sammanfattning.varningar : '—',
            color: 'text-amber-500',
            ikon: '⚠️',
          },
        ].map((k) => (
          <div
            key={k.label}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm px-1 py-2.5 sm:px-5 sm:py-5 flex flex-col gap-1 items-center text-center min-w-0"
          >
            <span className="hidden sm:inline text-xl">{k.ikon}</span>
            <p className={`text-xl sm:text-3xl font-bold ${k.color}`}>{k.value}</p>
            <p className="text-[10px] sm:text-xs text-slate-400 font-medium truncate max-w-full">
              <span className="sm:hidden">{k.kort}</span>
              <span className="hidden sm:inline">{k.label}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Logg */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Filter-rad */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Aktör — första filterdimensionen */}
            <div className="flex items-center gap-1.5">
              {(['Alla', 'System', 'Admin'] as const).map((a) => (
                <button
                  key={a}
                  onClick={() => {
                    setAktörFilter(a)
                    setGräns(SIDA_STORLEK)
                  }}
                  className={`text-xs px-3 py-1 rounded-full font-medium transition-colors ${
                    aktörFilter === a
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>

            <div className="w-px h-5 bg-slate-200 hidden md:block" />

            {/* Fritextsökning */}
            <div className="relative">
              <svg
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={sökning}
                onChange={(e) => {
                  setSökning(e.target.value)
                  setGräns(SIDA_STORLEK)
                }}
                placeholder="Sök i loggen..."
                className="text-xs pl-7 pr-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 w-44"
              />
            </div>

            {/* Tidsfilter */}
            <div className="flex items-center gap-1.5">
              {(['Idag', '7 dagar', '30 dagar', 'Alla'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setTidsFilter(t)
                    setGräns(SIDA_STORLEK)
                  }}
                  className={`text-xs px-3 py-1 rounded-full font-medium transition-colors ${
                    tidsFilter === t
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="ml-auto flex items-center gap-3">
              {filterAktivt && (
                <button
                  onClick={nollställFilter}
                  className="text-xs text-violet-600 hover:text-violet-800 transition-colors"
                >
                  Rensa filter
                </button>
              )}
              <p className="text-xs text-slate-400">{totalt} poster</p>
            </div>
          </div>

          {/* Typ */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['Alla', ...Object.keys(TYP_MÄRKE)] as (LoggTyp | 'Alla')[]).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTypFilter(t)
                  setGräns(SIDA_STORLEK)
                }}
                className={`text-xs px-3 py-1 rounded-full font-medium transition-colors ${
                  typFilter === t
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Rader */}
        <HamtningsStatus
          fraga={loggFråga}
          felText="Kunde inte hämta aktivitetsloggen. Loggen kan innehålla poster — det här är inte samma sak som en tom logg."
          tomt={visade.length === 0}
          className="px-6 py-16"
          tomtText={
            <>
              <p className="text-2xl mb-2">🔍</p>
              <p className="text-sm text-slate-500">Inga poster matchar filtret.</p>
              <button
                onClick={nollställFilter}
                className="mt-3 text-xs text-violet-600 hover:text-violet-800 transition-colors"
              >
                Rensa filter
              </button>
            </>
          }
        >
          <>
            <div className="divide-y divide-slate-50">
              {visade.map((rad) => (
                <div key={rad.id}>
                  <button
                    onClick={() => {
                      setExpandadId(expandadId === rad.id ? null : rad.id)
                      setVäntarÅngra(null)
                    }}
                    className="w-full flex flex-wrap sm:flex-nowrap items-center gap-x-3 sm:gap-x-4 gap-y-1 px-4 sm:px-6 py-3 sm:py-3.5 hover:bg-slate-50 transition-colors text-left"
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_PRICK[rad.status]}`} />
                    <span className="text-xs text-slate-400 font-mono w-12 shrink-0">
                      {rad.tid}
                    </span>
                    <span className="text-xs text-slate-400 shrink-0 hidden lg:block w-24">
                      {rad.datum}
                    </span>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${TYP_MÄRKE[rad.typ]}`}
                    >
                      {TYP_IKON[rad.typ]} {rad.typ}
                    </span>
                    <p className="text-sm text-slate-700 sm:flex-1 sm:truncate basis-full sm:basis-auto order-last sm:order-none pl-5 sm:pl-0 line-clamp-2 sm:line-clamp-none break-words">
                      {rad.rubrik}
                    </p>
                    {rad.ångraData
                      ? rad.ångrad && (
                          <span className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0 bg-slate-100 text-slate-500">
                            Ångrad
                          </span>
                        )
                      : rad.status !== 'OK' && (
                          <span
                            className={`text-xs font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_MÄRKE[rad.status]}`}
                          >
                            {rad.status}
                          </span>
                        )}
                    <span className="ml-auto sm:ml-0 text-slate-300 text-xs shrink-0">
                      {expandadId === rad.id ? '▲' : '▼'}
                    </span>
                  </button>

                  {expandadId === rad.id && (
                    <div className="px-4 sm:px-6 pb-4 pt-2 bg-slate-50 border-t border-slate-100">
                      <p className="text-xs text-slate-600 leading-relaxed">{rad.detalj}</p>
                      <p className="text-xs text-slate-400 mt-1.5 font-mono">
                        {rad.datum} {rad.tid}
                        {rad.vem && ` · ${rad.vem}`}
                      </p>
                      {rad.relateratÄrendeId && onÖppnaÄrende && (
                        <button
                          onClick={() => onÖppnaÄrende(rad.relateratÄrendeId!)}
                          className="mt-2 text-xs font-medium text-violet-600 hover:text-violet-800 transition-colors"
                        >
                          Öppna ärende →
                        </button>
                      )}
                      {rad.ångraData && (
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            onClick={() => ångra(rad)}
                            disabled={rad.ångrad || ångrarId !== null}
                            className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
                              väntarÅngra === rad.id
                                ? 'border-red-200 text-red-700 hover:bg-red-50'
                                : 'border-violet-200 text-violet-700 hover:bg-violet-50'
                            }`}
                          >
                            {rad.ångrad
                              ? 'Redan ångrad'
                              : ångrarId === rad.id
                                ? 'Ångrar...'
                                : halvÅngrade.has(rad.id)
                                  ? 'Markera som ångrad'
                                  : väntarÅngra === rad.id
                                    ? 'Bekräfta ångra?'
                                    : '↩ Ångra'}
                          </button>
                          {väntarÅngra === rad.id &&
                            !rad.ångrad &&
                            !halvÅngrade.has(rad.id) &&
                            ångrarId === null && (
                              <button
                                onClick={() => setVäntarÅngra(null)}
                                className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
                              >
                                Avbryt
                              </button>
                            )}
                        </div>
                      )}
                      {ångraFel?.id === rad.id && (
                        <p role="alert" className="mt-2 text-xs text-red-600 leading-relaxed">
                          {ångraFel.text}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {harFler && (
              <div className="px-6 py-4 border-t border-slate-100 text-center">
                <button
                  onClick={() => setGräns((g) => g + SIDA_STORLEK)}
                  className="text-xs font-medium text-violet-600 hover:text-violet-800 transition-colors"
                >
                  Visa fler ({(data?.totalt ?? 0) - gräns} kvar)
                </button>
              </div>
            )}
          </>
        </HamtningsStatus>
      </div>
    </div>
  )
}
