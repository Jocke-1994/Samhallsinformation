import { useId, useState } from 'react'
import type { Source } from '../../../types'
import PolisenBevakningarLista from './PolisenBevakningarLista'
import { useFlags } from '../../../context/FeatureFlagsContext'
import { grupperaKallor, representant } from './kallGrupper'
import FlodesVal from '../../common/FlodesVal'
import { flodesNamn, sorteraFloden } from '../../../lib/floden'

// Bara Polisen har bevakningar tillgängligt just nu, eftersom det är den
// enda källan som fått sina händelsetyper extraherade (EventType, PR #373).
// Övriga källor visar ingen filterkontroll alls — "allt" är redan rätt
// standard för dem.
const HAR_KATEGORIFILTER = new Set(['Polisen'])

function KallaRad({
  visningsKalla,
  gruppIds,
  onRemove,
}: {
  visningsKalla: Source
  gruppIds: number[]
  onRemove: (ids: number[]) => void
}) {
  const flaggor = useFlags()
  const harFilterKnapp =
    flaggor.kallor_polisen_filter && HAR_KATEGORIFILTER.has(visningsKalla.shortName)

  return (
    <div className="py-2 group">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800 leading-snug truncate">
            {visningsKalla.name}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onRemove(gruppIds)}
            className="hover-reveal px-3 py-1.5 bg-red-500 hover:bg-red-400 text-white text-xs font-semibold rounded-lg transition-all"
          >
            - Ta bort
          </button>
        </div>
      </div>
      {harFilterKnapp && <PolisenBevakningarLista kallNamn={visningsKalla.name} />}
    </div>
  )
}

// Flaggan flode_val: raden visar gruppens flöden och "Välj flöden" (skiss
// 2026-12-09). Raden heter alltid kortnamnet, även när huvudflödet är urbockat.
function FlodesRad({
  kortnamn,
  floden,
  activeIds,
  onRemove,
  onTogsBort,
  sattFlode,
  lasd,
}: {
  kortnamn: string
  floden: Source[]
  activeIds: ReadonlySet<number>
  onRemove: (ids: number[], onKlar?: () => void) => void
  onTogsBort: (kortnamn: string) => void
  sattFlode: (sourceId: number, pa: boolean) => void
  lasd: boolean
}) {
  const flaggor = useFlags()
  const [oppen, setOppen] = useState(false)
  const sorterade = sorteraFloden(floden)
  const huvud = representant(sorterade)
  const pa = sorterade.filter((s) => activeIds.has(s.id))
  const av = sorterade.filter((s) => !activeIds.has(s.id))
  const aktivaIds = pa.map((s) => s.id)
  // Bevakningarna gäller bara huvudflödet (Händelser), se beslut i PR #788.
  const bevakningar =
    flaggor.kallor_polisen_filter && HAR_KATEGORIFILTER.has(kortnamn) && activeIds.has(huvud.id)
  const flera = sorterade.length > 1
  const sammanfattning = !flera
    ? null
    : av.length === 0
      ? `Alla flöden: ${sorterade.map(flodesNamn).join(', ')}`
      : `${pa.map(flodesNamn).join(', ')} · ${av.map(flodesNamn).join(', ')} avstängt`
  const listaId = useId()

  return (
    <div className="py-2.5 border-b border-slate-100 last:border-b-0 group flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800 leading-snug truncate">{kortnamn}</p>
          {sammanfattning && <p className="mt-0.5 text-xs text-slate-500">{sammanfattning}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onRemove(aktivaIds)}
            className="hover-reveal px-3 py-1.5 bg-red-500 hover:bg-red-400 text-white text-xs font-semibold rounded-lg transition-all"
          >
            - Ta bort
          </button>
          {flera ? (
            <button
              type="button"
              onClick={() => setOppen((o) => !o)}
              aria-expanded={oppen}
              aria-controls={listaId}
              className="min-h-9 px-3 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-700 dark:bg-violet-900/40 dark:text-violet-200 text-xs font-semibold"
            >
              Välj flöden {oppen ? '▴' : '▾'}
            </button>
          ) : (
            <span className="text-xs text-slate-500">Ett flöde</span>
          )}
        </div>
      </div>
      {oppen ? (
        <div id={listaId} className="pl-1">
          <FlodesVal
            kortnamn={kortnamn}
            floden={sorterade}
            aktiva={activeIds}
            lasd={lasd}
            onVaxla={sattFlode}
            onSlutaFolja={() => onRemove(aktivaIds, () => onTogsBort(kortnamn))}
            bekraftaText={`Det sista flödet. Bockar du ur det tas ${kortnamn} bort.`}
            bekraftaKnapp="Ta bort"
            underFlode={(s) =>
              bevakningar && s.id === huvud.id ? (
                <div className="ml-8 mb-1.5">
                  <PolisenBevakningarLista kallNamn={huvud.name} />
                </div>
              ) : null
            }
          />
        </div>
      ) : (
        bevakningar && <PolisenBevakningarLista kallNamn={huvud.name} />
      )}
    </div>
  )
}

export default function AktivaKallorKort({
  sources,
  onRemove,
  onDeleteAll,
  highlightId,
  harLaggTillKort,
  allaKallor = [],
  activeIds = new Set(),
  onAdd,
  flodeVal,
}: {
  sources: Source[]
  // För flode_val: alla publicerade källor (även urbockade flöden) och valen.
  allaKallor?: Source[]
  activeIds?: ReadonlySet<number>
  onAdd?: (ids: number[]) => void
  // Ägs av MinaKallor, så att alla ändringar i profilen låses medan en sparas.
  flodeVal?: { sattFlode: (sourceId: number, pa: boolean) => void; sparar: boolean; fel: boolean }
  onRemove: (ids: number[], onKlar?: () => void) => void
  onDeleteAll: () => void
  highlightId: string | null
  harLaggTillKort: boolean
}) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const flaggor = useFlags()
  // Grupper som togs bort genom att sista flödet bockades ur ("Följ igen").
  // Läggs till först när borttagningen sparats; borta = raden har försvunnit.
  const [borttagna, setBorttagna] = useState<{ kortnamn: string; borta: boolean }[]>([])
  const valjFloden = flaggor.flode_val && flodeVal !== undefined
  // Flödena per grupp: de aktiva källorna, plus följda flöden som admin
  // stängt av, så att de går att bocka ur och ta bort.
  const gruppAvKortnamn = grupperaKallor(
    allaKallor.filter((k) => k.isActive || activeIds.has(k.id)),
  )
  // Källor som delar shortName (t.ex. Polisen + Polisen Efterlysningar) visas
  // som EN rad — samma gruppering som Sidebar redan använder.
  // Huvudkällan väljs ur hela gruppen, så att raden heter och sorteras efter
  // den även när huvudflödet är urbockat.
  const grupper = [...grupperaKallor(sources).values()]
    .map((gruppkallor) => ({
      visningsKalla: representant(gruppAvKortnamn.get(gruppkallor[0].shortName) ?? gruppkallor),
      gruppIds: gruppkallor.map((k) => k.id),
    }))
    .sort((a, b) => a.visningsKalla.name.localeCompare(b.visningsKalla.name, 'sv'))
  // Meddelandet visas när raden försvunnit, och tas bort om gruppen sedan
  // följs igen (på något sätt). Raden kan finnas kvar en kort stund efter att
  // borttagningen sparats, innan listan ritats om.
  const listad = (k: string) => grupper.some((g) => g.visningsKalla.shortName === k)
  const nyaBorttagna = borttagna
    .filter((b) => !(b.borta && listad(b.kortnamn)))
    .map((b) => (b.borta || listad(b.kortnamn) ? b : { ...b, borta: true }))
  if (nyaBorttagna.some((b, i) => b !== borttagna[i]) || nyaBorttagna.length !== borttagna.length)
    setBorttagna(nyaBorttagna)
  const kvarBorttagna = nyaBorttagna.filter((b) => b.borta).map((b) => b.kortnamn)

  return (
    <div
      id="aktiva-kallor"
      className={`bg-white rounded-2xl border border-slate-200 shadow-sm h-auto sm:h-[523px] flex flex-col ${highlightId === 'aktiva-kallor' ? 'card-highlight' : ''}`}
    >
      <div style={{ padding: '1.5rem 2.5rem 1.25rem' }} className="border-b border-slate-100">
        <div className="flex items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-xl shrink-0">
            🗂️
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Aktiva källor</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Dessa myndigheter visas i ditt nyhetsflöde
            </p>
          </div>
        </div>
      </div>

      {valjFloden && (flodeVal.fel || kvarBorttagna.length > 0) && (
        <div className="px-6 pt-4 flex flex-col gap-2">
          {flodeVal.fel && (
            <p role="alert" className="text-xs font-medium text-red-600">
              Kunde inte spara flödesvalet. Försök igen.
            </p>
          )}
          {kvarBorttagna.map((k) => (
            <div
              key={k}
              role="status"
              className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-[13px] text-slate-600"
            >
              {k} togs bort från Aktiva källor.
              {onAdd && (
                <button
                  type="button"
                  // Meddelandet försvinner när gruppen syns igen (se ovan), så
                  // att det finns kvar om sparningen misslyckas.
                  onClick={() =>
                    onAdd(allaKallor.filter((x) => x.shortName === k).map((x) => x.id))
                  }
                  className="min-h-9 px-3 text-[13px] font-semibold text-violet-700"
                >
                  Följ igen
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {grupper.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-3xl mb-3">📭</p>
          <p className="text-sm font-medium text-slate-700">Inga aktiva källor</p>
          <p className="text-xs text-slate-400 mt-1">
            {harLaggTillKort
              ? 'Lägg till källor via kortet till vänster'
              : 'Lägg till källor via Alla källor till höger'}
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="flex flex-col">
            {grupper.map(({ visningsKalla, gruppIds }) =>
              valjFloden ? (
                <FlodesRad
                  key={visningsKalla.shortName}
                  kortnamn={visningsKalla.shortName}
                  floden={gruppAvKortnamn.get(visningsKalla.shortName) ?? [visningsKalla]}
                  activeIds={activeIds}
                  onRemove={onRemove}
                  onTogsBort={(k) =>
                    setBorttagna((b) => [
                      ...b.filter((x) => x.kortnamn !== k),
                      { kortnamn: k, borta: false },
                    ])
                  }
                  sattFlode={flodeVal.sattFlode}
                  lasd={flodeVal.sparar}
                />
              ) : (
                <KallaRad
                  key={visningsKalla.shortName}
                  visningsKalla={visningsKalla}
                  gruppIds={gruppIds}
                  onRemove={onRemove}
                />
              ),
            )}
          </div>
        </div>
      )}

      {grupper.length > 0 && (
        <div className="px-6 py-3 border-t border-slate-100 flex justify-end">
          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="text-xs text-slate-400 hover:text-red-500 transition-colors font-medium"
            >
              Radera alla källor
            </button>
          ) : (
            <div className="flex items-center gap-4">
              <p className="text-xs text-slate-600">Är du säker? Detta kan inte ångras.</p>
              <button
                onClick={() => {
                  onDeleteAll()
                  setShowDeleteConfirm(false)
                }}
                className="px-3 py-1.5 bg-red-500 hover:bg-red-400 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                Ja, radera
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="text-xs text-slate-500 hover:text-slate-800 transition-colors"
              >
                Avbryt
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
