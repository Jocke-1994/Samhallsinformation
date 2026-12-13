import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchNyVersionMottagare, sendNewVersionNotice } from '../../api/push'
import type { Uppdatering } from '../../api/uppdateringar'
import { visaFel } from '../../lib/felmeddelande'
import { datumOchTid, PUSH_LOGG_NYCKEL } from '../../lib/uppdateringStatus'
import Blad from '../common/Blad'

// "Ny version"-push i tre steg: skriv → bekräfta antalet → kvitto.
// Utgår från en uppdatering (version och text förifyllda) eller, för det
// sällsynta fallet, från ingenting ("Push utan uppdatering").

const MAX_TECKEN = 120

function Notis({ version, text }: { version: string; text: string }) {
  return (
    <div className="flex gap-2.5 items-start rounded-xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 text-slate-800">
      <span className="w-7 h-7 shrink-0 rounded-lg bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center">
        SI
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-400">Samhällsinformation · nu</p>
        <p className="text-sm font-bold break-words">Ny version: {version || '…'}</p>
        <p className="text-sm break-words">{text || 'Texten du skriver visas här.'}</p>
      </div>
    </div>
  )
}

export default function UppdateringPush({
  uppdatering,
  onStäng,
}: {
  uppdatering: Uppdatering | null
  onStäng: () => void
}) {
  const queryClient = useQueryClient()
  const [steg, setSteg] = useState<'skriv' | 'bekräfta' | 'kvitto'>('skriv')
  const [version, setVersion] = useState(uppdatering?.version || uppdatering?.pushVersion || '')
  const [text, setText] = useState(
    (uppdatering?.pushMeddelande || uppdatering?.titel || '').slice(0, MAX_TECKEN),
  )
  const [skickar, setSkickar] = useState(false)
  const [fel, setFel] = useState('')
  const [skickade, setSkickade] = useState<{ antal: number; tid: string } | null>(null)

  // Antalet hämtas först när man når bekräftelsen, så siffran är färsk.
  const mottagare = useQuery({
    queryKey: ['admin-push-mottagare'],
    queryFn: fetchNyVersionMottagare,
    enabled: steg === 'bekräfta',
    staleTime: 0,
  })

  const kanFortsätta = version.trim() !== '' && text.trim() !== ''

  async function skicka() {
    if (skickar) return
    setSkickar(true)
    setFel('')
    try {
      const { sent } = await sendNewVersionNotice(version.trim(), text.trim(), uppdatering?.titel)
      setSkickade({ antal: sent, tid: new Date().toISOString() })
      setSteg('kvitto')
      void queryClient.invalidateQueries({ queryKey: PUSH_LOGG_NYCKEL })
    } catch (err) {
      setFel(visaFel(err, 'Pushen kunde inte skickas. Försök igen.'))
    } finally {
      setSkickar(false)
    }
  }

  if (steg === 'kvitto' && skickade) {
    return (
      <Blad
        rubrik={<h2 className="text-base font-bold text-slate-800">Skicka push</h2>}
        onStäng={onStäng}
      >
        <div className="flex flex-col gap-3">
          <div
            role="status"
            className="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 dark:border-green-800 dark:bg-green-950"
          >
            <p className="text-sm font-bold text-green-700 dark:text-green-300">
              ✓{' '}
              {skickade.antal === 0
                ? 'Skickad, men ingen enhet hade Ny version på'
                : `Skickad till ${skickade.antal} ${skickade.antal === 1 ? 'enhet' : 'enheter'}`}
            </p>
            <p className="text-xs text-green-700/80 dark:text-green-300/80 mt-0.5">
              {datumOchTid(skickade.tid)} · loggad i Aktivitetsloggen
            </p>
          </div>
          <Notis version={version.trim()} text={text.trim()} />
          {uppdatering && (
            <p className="text-xs text-slate-500">
              Om uppdateringen: <strong className="text-slate-700">{uppdatering.titel}</strong>
            </p>
          )}
          <button
            type="button"
            onClick={onStäng}
            className="mt-2 w-full min-h-11 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
          >
            Klar
          </button>
        </div>
      </Blad>
    )
  }

  const antal = mottagare.data
  return (
    <Blad
      rubrik={<h2 className="text-base font-bold text-slate-800">Skicka push</h2>}
      onStäng={onStäng}
    >
      <div className="flex flex-col gap-3">
        {steg === 'bekräfta' && (
          <div className="flex flex-col gap-1 opacity-70">
            <span className="text-xs font-medium text-slate-500">
              Så här ser den ut på en telefon
            </span>
            <Notis version={version.trim()} text={text.trim()} />
          </div>
        )}

        {steg === 'skriv' && uppdatering && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
              Om uppdateringen
            </p>
            <p className="text-sm font-semibold text-slate-800">{uppdatering.titel}</p>
          </div>
        )}

        {steg === 'skriv' && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">Version</span>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="T.ex. 1.2"
                className="text-sm text-slate-800 bg-white border border-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:bg-slate-50"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">Rubrik (fast)</span>
              <p className="text-sm border border-slate-200 bg-slate-50 rounded-xl px-3 py-2.5 text-slate-500">
                Ny version: {version.trim() || '…'}
              </p>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">
                Text · {text.length} av {MAX_TECKEN} tecken
              </span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX_TECKEN))}
                rows={3}
                maxLength={MAX_TECKEN}
                placeholder="Vad är nytt, kort."
                className="text-sm text-slate-800 bg-white border border-slate-200 rounded-xl px-3 py-2.5 resize-none focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:bg-slate-50"
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">
                Så här ser den ut på en telefon
              </span>
              <Notis version={version.trim()} text={text.trim()} />
            </div>
          </>
        )}

        {steg === 'skriv' && (
          <button
            type="button"
            onClick={() => setSteg('bekräfta')}
            disabled={!kanFortsätta}
            className="mt-1 w-full min-h-11 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-sm font-semibold"
          >
            Fortsätt
          </button>
        )}

        {steg === 'bekräfta' && (
          <div
            role="group"
            aria-label="Bekräfta utskick"
            className="mt-1 flex flex-col gap-2.5 rounded-xl border border-slate-200 p-3"
          >
            <p className="text-sm font-bold text-slate-800">
              {mottagare.isLoading
                ? 'Räknar mottagare…'
                : antal === undefined
                  ? 'Skicka till alla med Ny version på?'
                  : `Skicka till ${antal} ${antal === 1 ? 'enhet' : 'enheter'}?`}
            </p>
            <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-slate-400">Vilka</dt>
              <dd className="text-slate-700 text-right">Alla med Ny version på</dd>
              <dt className="text-slate-400">När</dt>
              <dd className="text-slate-700 text-right">Direkt</dd>
            </dl>
            {mottagare.isError && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Antalet kunde inte hämtas. Du kan skicka ändå.
              </p>
            )}
            {antal === 0 && (
              <p className="text-xs text-slate-500">Ingen enhet har Ny version på just nu.</p>
            )}
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg dark:text-red-300 dark:bg-red-950 dark:border-red-800 px-2.5 py-1.5">
              En push går inte att ta tillbaka.
            </p>
            {fel && (
              <p role="alert" className="text-xs text-red-600">
                {fel}
              </p>
            )}
            <button
              type="button"
              onClick={skicka}
              disabled={skickar || mottagare.isLoading || antal === 0}
              className="w-full min-h-11 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white text-sm font-semibold"
            >
              {skickar
                ? 'Skickar…'
                : antal === undefined
                  ? 'Skicka till alla'
                  : `Skicka till ${antal}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setFel('')
                setSteg('skriv')
              }}
              disabled={skickar}
              className="w-full min-h-10 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-50"
            >
              Ändra
            </button>
          </div>
        )}
      </div>
    </Blad>
  )
}
