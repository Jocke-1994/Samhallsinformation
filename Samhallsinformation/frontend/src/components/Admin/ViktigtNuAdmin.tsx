import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  VIKTIGT_NU_NIVAER,
  avslutaViktigtNu,
  fetchAdminViktigtNu,
  skapaViktigtNu,
  uppdateraViktigtNu,
  type ViktigtNuAdminMeddelande,
  type ViktigtNuNiva,
  type ViktigtNuRequest,
} from '../../api/viktigtNu'
import { LÄN_KOMMUNER } from '../Profile/MinaKallor/kallorUtils'
import { NIVA_STIL, VIKTIGT_NU_QUERY_KEY, utanCitattecken, ärKällänk } from '../../lib/viktigtNu'
import { formatSvensktDatumTid, isoTillDatetimeLocal } from '../../lib/tid'
import { useNu } from '../../hooks/useNu'
import { HamtningsFel, MutationFel } from '../common/HamtningsStatus'
import ConfirmDialog from '../common/ConfirmDialog'
import { Kort } from '../ViktigtNu/ViktigtNuSektion'

// Samma gränser som backend (ViktigtNuGranser).
const RUBRIK_MAX = 120
const TEXT_MAX = 280
const KALLA_MAX = 80
const LANK_MAX = 500
const HELA_LANDET = 'Hela landet'
const OMRADEN = [HELA_LANDET, ...Object.keys(LÄN_KOMMUNER)]
const ADMIN_QUERY_KEY = ['admin-viktigt-nu'] as const

type Flik = 'aktiva' | 'kommande' | 'historik'

const NIVA_BESKRIVNING: Record<ViktigtNuNiva, string> = {
  'Bra att veta': 'Blå. Besökare kan dölja den.',
  Viktigt: 'Gul. Besökare kan dölja den.',
  Kritisk: 'Rött fält överst som inte går att dölja. För VMA och liknande.',
}

function flikFör(m: ViktigtNuAdminMeddelande, nu: number): Flik {
  if (m.avslutadUtc || new Date(m.visasTillUtc).getTime() <= nu) return 'historik'
  if (new Date(m.visasFranUtc).getTime() > nu) return 'kommande'
  return 'aktiva'
}

// Tidsintervallet i listan. Ett meddelande som avslutades innan det hann
// börja visades aldrig; annars slutar det vid det som kom först av sluttiden
// och Avsluta nu.
function visningsTid(m: ViktigtNuAdminMeddelande): string {
  const från = formatSvensktDatumTid(m.visasFranUtc)
  if (m.avslutadUtc && new Date(m.avslutadUtc) <= new Date(m.visasFranUtc)) {
    return `Planerad från ${från}, avslutad innan start`
  }
  const slut =
    m.avslutadUtc && new Date(m.avslutadUtc) < new Date(m.visasTillUtc)
      ? m.avslutadUtc
      : m.visasTillUtc
  return `${från} – ${formatSvensktDatumTid(slut)}`
}

// Ett tomt formulär börjar nu och gäller en vecka.
function standardTider(): { från: string; till: string } {
  const från = new Date()
  const till = new Date(från.getTime() + 7 * 24 * 60 * 60_000)
  return {
    från: isoTillDatetimeLocal(från.toISOString()),
    till: isoTillDatetimeLocal(till.toISOString()),
  }
}

function Formular({
  redigerar,
  onKlar,
}: {
  redigerar: ViktigtNuAdminMeddelande | null
  onKlar: () => void
}) {
  const queryClient = useQueryClient()
  const nu = useNu()
  const hjälpId = useId()
  const [standard] = useState(standardTider)
  const [niva, setNiva] = useState<ViktigtNuNiva>(redigerar?.niva ?? 'Viktigt')
  const [rubrik, setRubrik] = useState(redigerar?.rubrik ?? '')
  const [text, setText] = useState(redigerar?.text ?? '')
  const [kalla, setKalla] = useState(redigerar?.kalla ?? '')
  const [omrade, setOmrade] = useState(redigerar?.omrade ?? HELA_LANDET)
  const [lank, setLank] = useState(redigerar?.lank ?? '')
  const [från, setFrån] = useState(
    redigerar ? isoTillDatetimeLocal(redigerar.visasFranUtc) : standard.från,
  )
  const [till, setTill] = useState(
    redigerar ? isoTillDatetimeLocal(redigerar.visasTillUtc) : standard.till,
  )
  const [förhandsvisa, setFörhandsvisa] = useState(false)

  const lankTrim = lank.trim()
  const lankGiltig = ärKällänk(lankTrim) && lankTrim.length <= LANK_MAX
  const tiderIOrdning = från !== '' && till !== '' && new Date(till) > new Date(från)
  // Ett meddelande som redan gått ut hamnar direkt i Historik, där det inte går
  // att redigera. Backend nekar det också.
  const slutIFramtiden = till !== '' && new Date(till).getTime() > nu
  const tiderGiltiga = tiderIOrdning && slutIFramtiden
  const kanSpara =
    rubrik.trim() !== '' &&
    rubrik.trim().length <= RUBRIK_MAX &&
    utanCitattecken(text) !== '' &&
    utanCitattecken(text).length <= TEXT_MAX &&
    kalla.trim() !== '' &&
    lankGiltig &&
    tiderGiltiga

  const req = (): ViktigtNuRequest => ({
    niva,
    rubrik: rubrik.trim(),
    text: utanCitattecken(text),
    kalla: kalla.trim(),
    omrade,
    lank: lankTrim,
    visasFranUtc: new Date(från).toISOString(),
    visasTillUtc: new Date(till).toISOString(),
  })

  const spara = useMutation({
    mutationFn: () => (redigerar ? uppdateraViktigtNu(redigerar.id, req()) : skapaViktigtNu(req())),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ADMIN_QUERY_KEY })
      queryClient.invalidateQueries({ queryKey: VIKTIGT_NU_QUERY_KEY })
      onKlar()
    },
  })

  const fält =
    'text-sm font-normal px-3 py-2 border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500'
  const etikett = 'flex flex-col gap-1.5 text-xs font-semibold text-slate-700'

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (kanSpara && !spara.isPending) spara.mutate()
      }}
      className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3.5"
    >
      <h2 className="text-base font-bold text-slate-900">
        {redigerar ? 'Redigera meddelande' : 'Nytt meddelande'}
      </h2>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-xs font-semibold text-slate-700 mb-1.5">Nivå</legend>
        <div className="flex gap-2 flex-wrap">
          {VIKTIGT_NU_NIVAER.map((n) => (
            <label
              key={n}
              className={`flex gap-1.5 items-center text-sm px-3 py-2 rounded-lg border cursor-pointer ${
                niva === n
                  ? `${NIVA_STIL[n].kort} font-semibold ring-2 ring-violet-500`
                  : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                name="viktigt-nu-niva"
                checked={niva === n}
                onChange={() => setNiva(n)}
              />
              {n}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">{NIVA_BESKRIVNING[niva]}</p>
      </fieldset>

      <label className={etikett}>
        Rubrik
        <input
          value={rubrik}
          onChange={(e) => setRubrik(e.target.value)}
          maxLength={RUBRIK_MAX}
          className={fält}
        />
      </label>

      <label className={etikett}>
        <span className="flex justify-between">
          <span>Text från källan (kopiera ordagrant)</span>
          <span
            className={
              utanCitattecken(text).length > TEXT_MAX
                ? 'text-red-600'
                : 'text-slate-500 font-normal'
            }
          >
            {utanCitattecken(text).length}/{TEXT_MAX}
          </span>
        </span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={TEXT_MAX + 20}
          aria-describedby={hjälpId}
          className={`${fält} resize-y`}
        />
      </label>
      {/* Utanför etiketten: annars läses hjälptexten upp två gånger. */}
      <p id={hjälpId} className="-mt-2 text-sm text-slate-500">
        Klistra in en eller två meningar precis som källan skrev dem. Skriv inte om eller
        sammanfatta: sajten förmedlar, den tolkar inte. Citattecken läggs till automatiskt.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className={etikett}>
          Källa (myndighet)
          <input
            value={kalla}
            onChange={(e) => setKalla(e.target.value)}
            maxLength={KALLA_MAX}
            placeholder="t.ex. MSB eller Polisen"
            className={fält}
          />
        </label>
        <label className={etikett}>
          Område
          <select value={omrade} onChange={(e) => setOmrade(e.target.value)} className={fält}>
            {OMRADEN.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className={etikett}>
        Länk till källan (krävs)
        <input
          value={lank}
          onChange={(e) => setLank(e.target.value)}
          type="url"
          inputMode="url"
          maxLength={LANK_MAX}
          placeholder="https://"
          className={fält}
        />
        {lankTrim !== '' && !lankGiltig && (
          <span className="font-normal text-red-600">
            Länken måste vara en hel https-adress utan mellanslag, t.ex. https://www.msb.se/…
          </span>
        )}
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className={etikett}>
          Visas från
          <input
            type="datetime-local"
            value={från}
            onChange={(e) => setFrån(e.target.value)}
            className={fält}
          />
        </label>
        <label className={etikett}>
          Visas till
          <input
            type="datetime-local"
            value={till}
            onChange={(e) => setTill(e.target.value)}
            className={fält}
          />
        </label>
      </div>
      {från !== '' && till !== '' && !tiderIOrdning && (
        <p className="text-xs text-red-600">Visas till måste vara efter Visas från.</p>
      )}
      {till !== '' && tiderIOrdning && !slutIFramtiden && (
        <p className="text-xs text-red-600">Visas till måste ligga i framtiden.</p>
      )}

      {förhandsvisa && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-slate-500">Förhandsvisning</p>
          {niva === 'Kritisk' ? (
            <p className="text-xs text-slate-500">
              Kritisk visas som ett rött fält högst upp på sajten, med samma text.
            </p>
          ) : null}
          <Kort
            m={{
              id: 'forhandsvisning',
              niva,
              rubrik: rubrik.trim() || 'Rubrik',
              text: utanCitattecken(text) || 'Text från källan',
              kalla: kalla.trim() || 'Källa',
              omrade,
              lank: lankTrim,
              visasFranUtc: från ? new Date(från).toISOString() : new Date().toISOString(),
              visasTillUtc: till ? new Date(till).toISOString() : new Date().toISOString(),
              updatedAt: '',
            }}
          />
        </div>
      )}

      <MutationFel fel={spara.error} reserv="Meddelandet kunde inte sparas. Försök igen." />

      <div className="flex gap-2 justify-end border-t border-slate-100 pt-3.5 flex-wrap">
        {redigerar && (
          <button
            type="button"
            onClick={onKlar}
            className="border border-slate-200 bg-white text-slate-700 text-sm font-semibold px-3.5 py-2.5 rounded-xl hover:bg-slate-50"
          >
            Avbryt
          </button>
        )}
        <button
          type="button"
          onClick={() => setFörhandsvisa((v) => !v)}
          aria-pressed={förhandsvisa}
          className="border border-slate-200 bg-white text-slate-700 text-sm font-semibold px-3.5 py-2.5 rounded-xl hover:bg-slate-50"
        >
          Förhandsvisa
        </button>
        <button
          type="submit"
          disabled={!kanSpara || spara.isPending}
          className="bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-sm font-semibold px-4 py-2.5 rounded-xl"
        >
          {spara.isPending ? 'Sparar...' : redigerar ? 'Spara ändringar' : 'Publicera'}
        </button>
      </div>
    </form>
  )
}

export default function ViktigtNuAdmin() {
  const queryClient = useQueryClient()
  const nu = useNu()
  const fråga = useQuery({ queryKey: ADMIN_QUERY_KEY, queryFn: fetchAdminViktigtNu })
  const [flik, setFlik] = useState<Flik>('aktiva')
  const [redigerar, setRedigerar] = useState<ViktigtNuAdminMeddelande | null>(null)
  // Byts när formuläret ska börja om (efter sparat eller nytt), så att
  // fälten nollställs utan effekter.
  const [formNyckel, setFormNyckel] = useState(0)
  const [avslutar, setAvslutar] = useState<ViktigtNuAdminMeddelande | null>(null)

  const avsluta = useMutation({
    mutationFn: (id: string) => avslutaViktigtNu(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ADMIN_QUERY_KEY })
      queryClient.invalidateQueries({ queryKey: VIKTIGT_NU_QUERY_KEY })
      setAvslutar(null)
      // Ett avslutat meddelande går inte att ändra: töm formuläret om det var öppet.
      if (redigerar?.id === id) {
        setRedigerar(null)
        setFormNyckel((n) => n + 1)
      }
    },
  })

  const alla = fråga.data ?? []
  const perFlik = (f: Flik) => alla.filter((m) => flikFör(m, nu) === f)
  const visade = perFlik(flik)

  function nyttFormular() {
    setRedigerar(null)
    setFormNyckel((n) => n + 1)
  }

  const flikar: { key: Flik; label: string }[] = [
    { key: 'aktiva', label: `Aktiva (${perFlik('aktiva').length})` },
    { key: 'kommande', label: `Kommande (${perFlik('kommande').length})` },
    { key: 'historik', label: 'Historik' },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          {/* Rubriken (h1) sätts av AdminPage utifrån sektionen. */}
          <p className="text-sm text-slate-500">
            Meddelanden från myndigheter som fästs överst i flödet. Driftmeddelanden om sajten
            ligger kvar under Feature flags.
          </p>
        </div>
        <button
          type="button"
          onClick={nyttFormular}
          className="bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold px-4 py-2.5 rounded-xl"
        >
          + Nytt meddelande
        </button>
      </div>

      <div role="tablist" aria-label="Meddelanden" className="flex gap-1 border-b border-slate-200">
        {flikar.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={flik === f.key}
            onClick={() => setFlik(f.key)}
            className={`px-3.5 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
              flik === f.key
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex gap-6 flex-wrap items-start">
        <div role="tabpanel" className="flex-[1_1_380px] min-w-0 flex flex-col gap-2">
          {fråga.isError && (
            <HamtningsFel
              fel={fråga.error}
              reserv="Meddelandena kunde inte hämtas."
              onForsokIgen={() => fråga.refetch()}
              arIgang={fråga.isFetching}
            />
          )}
          {fråga.isLoading && <p className="text-sm text-slate-500">Hämtar...</p>}
          {!fråga.isLoading && !fråga.isError && visade.length === 0 && (
            <p className="text-sm text-slate-500">
              {flik === 'aktiva'
                ? 'Inget meddelande visas just nu.'
                : flik === 'kommande'
                  ? 'Inga schemalagda meddelanden.'
                  : 'Inga tidigare meddelanden.'}
            </p>
          )}
          {visade.map((m) => {
            const stil = NIVA_STIL[m.niva] ?? NIVA_STIL.Viktigt
            const kanÄndras = flik !== 'historik'
            return (
              <div
                key={m.id}
                className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex flex-col gap-1.5"
              >
                <div className="flex gap-2 items-center flex-wrap">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${stil.pill}`}>
                    {m.niva}
                  </span>
                  <span className="text-xs text-slate-500">
                    {m.kalla} · {m.omrade}
                  </span>
                  <span className="flex-1" />
                  {flik === 'aktiva' && (
                    <span className="text-[11px] font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                      Visas nu
                    </span>
                  )}
                  {m.avslutadUtc && (
                    <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                      Avslutad
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-slate-900">{m.rubrik}</p>
                <p className="text-xs text-slate-500">
                  {visningsTid(m)} · Lagt in av {m.skapadAv}
                </p>
                {kanÄndras && (
                  <div className="flex gap-2 mt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRedigerar(m)
                        setFormNyckel((n) => n + 1)
                      }}
                      className="border border-slate-200 bg-white text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-slate-50"
                    >
                      Redigera
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvslutar(m)}
                      className="border border-slate-200 bg-white text-red-700 text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-red-50"
                    >
                      Avsluta nu
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="flex-[1_1_420px] min-w-0">
          <Formular
            key={formNyckel}
            redigerar={redigerar}
            onKlar={() => {
              setRedigerar(null)
              setFormNyckel((n) => n + 1)
            }}
          />
        </div>
      </div>

      {avslutar && (
        <ConfirmDialog
          rubrik="Avsluta meddelandet?"
          bekräftaText={avsluta.isPending ? 'Avslutar...' : 'Avsluta nu'}
          onBekräfta={() => {
            if (!avsluta.isPending) avsluta.mutate(avslutar.id)
          }}
          onAvbryt={() => {
            setAvslutar(null)
            avsluta.reset()
          }}
        >
          <p>"{avslutar.rubrik}" slutar visas direkt. Det finns kvar under Historik.</p>
          <MutationFel fel={avsluta.error} reserv="Meddelandet kunde inte avslutas. Försök igen." />
        </ConfirmDialog>
      )}
    </div>
  )
}
