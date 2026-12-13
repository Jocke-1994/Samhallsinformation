import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { acknowledgeAdminAlert, fetchAdminAlerts, type AlertSeverity } from '../../api/alerts'
import { fetchAdminSources } from '../../api/sources'
import { fetchAdminTickets } from '../../api/support'
import { källorMedFel, okvitteradeLarm, olästaÄrenden } from '../../lib/adminMarken'
import type { AdminSection } from '../../lib/adminNavigering'

// Överst på Översikt: det som väntar på dig. Okvitterade larm (kan kvitteras
// här), olästa ärenden och aktiva källor med hämtningsfel. Samma regler som de
// röda siffrorna i menyerna (lib/adminMarken). Ett hämtfel visas som fel, aldrig
// som "inget att göra".

const NIVÅ: Record<AlertSeverity, { etikett: string; pill: string; kant: string }> = {
  critical: { etikett: 'Kritisk', pill: 'bg-red-100 text-red-700', kant: 'border-l-red-500' },
  warning: { etikett: 'Varning', pill: 'bg-amber-100 text-amber-700', kant: 'border-l-amber-400' },
  info: { etikett: 'Info', pill: 'bg-sky-100 text-sky-700', kant: 'border-l-sky-400' },
}

export default function KraverAtgard({ onNavigate }: { onNavigate: (s: AdminSection) => void }) {
  const queryClient = useQueryClient()
  const larmFråga = useQuery({
    queryKey: ['admin-alerts'],
    queryFn: fetchAdminAlerts,
    refetchInterval: 60_000,
  })
  const källorFråga = useQuery({ queryKey: ['admin-sources'], queryFn: fetchAdminSources })
  const ärendenFråga = useQuery({
    queryKey: ['admin-tickets'],
    queryFn: () => fetchAdminTickets(),
  })

  const kvittera = useMutation({
    mutationFn: (id: string) => acknowledgeAdminAlert(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-alerts'] }),
  })

  const larm = okvitteradeLarm(larmFråga.data?.open ?? [])
  const felKällor = källorMedFel(källorFråga.data ?? [])
  const olästa = olästaÄrenden(ärendenFråga.data ?? [])

  const frågor = [larmFråga, källorFråga, ärendenFråga]
  const laddar = frågor.some((f) => f.isLoading)
  const misslyckade = frågor.filter((f) => f.isError && f.data === undefined)
  const antal = larm.length + felKällor.length + (olästa.length > 0 ? 1 : 0)

  return (
    <section
      aria-labelledby="kraver-atgard-rubrik"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
    >
      <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 flex items-center gap-2">
        <h3 id="kraver-atgard-rubrik" className="text-base font-semibold text-slate-900">
          Kräver åtgärd
        </h3>
        {antal > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
            {antal}
          </span>
        )}
      </div>

      {misslyckade.length > 0 && (
        <div
          role="alert"
          className="px-4 sm:px-6 py-3 text-sm text-red-600 flex items-center gap-3"
        >
          <span className="flex-1">
            Kunde inte hämta allt. Listan kan vara ofullständig, det betyder inte att allt är lugnt.
          </span>
          <button
            onClick={() => misslyckade.forEach((f) => void f.refetch())}
            className="shrink-0 text-xs font-medium text-red-700 underline"
          >
            Försök igen
          </button>
        </div>
      )}

      {laddar ? (
        <p className="px-4 sm:px-6 py-5 text-sm text-slate-400">Laddar...</p>
      ) : antal === 0 && misslyckade.length === 0 ? (
        <p className="px-4 sm:px-6 py-5 text-sm text-slate-500 flex items-center gap-2">
          <span className="text-green-600" aria-hidden="true">
            ✓
          </span>
          Inget att hantera just nu.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {larm.map((a) => {
            const n = NIVÅ[a.severity] ?? NIVÅ.info
            const kvitterar = kvittera.isPending && kvittera.variables === a.id
            const fel = kvittera.isError && kvittera.variables === a.id
            return (
              <li
                key={a.id}
                className={`px-4 sm:px-6 py-3 border-l-4 ${n.kant} flex items-start gap-3`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${n.pill}`}>
                      {n.etikett}
                    </span>
                    <p className="text-sm font-semibold text-slate-800">{a.title}</p>
                  </div>
                  {a.detail && (
                    <p className="text-xs text-slate-500 mt-1 break-words">{a.detail}</p>
                  )}
                  {fel && (
                    <p role="alert" className="text-xs text-red-600 mt-1">
                      Kunde inte kvittera larmet. Försök igen.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => kvittera.mutate(a.id)}
                  disabled={kvitterar}
                  className="shrink-0 min-h-9 text-xs font-medium text-slate-700 border border-slate-200 bg-white hover:bg-slate-50 px-3 rounded-lg transition-colors disabled:opacity-40"
                >
                  {kvitterar ? 'Kvitterar...' : 'Kvittera'}
                </button>
              </li>
            )
          })}

          {olästa.length > 0 && (
            <li>
              <button
                onClick={() => onNavigate('support-inbox')}
                className="w-full px-4 sm:px-6 py-3 border-l-4 border-l-violet-400 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="flex-1 text-sm text-slate-800">
                  <span className="font-semibold">
                    {olästa.length} {olästa.length === 1 ? 'oläst ärende' : 'olästa ärenden'}
                  </span>
                  <span className="block text-xs text-slate-500 truncate">
                    {olästa
                      .slice(0, 3)
                      .map((a) => a.subject)
                      .join(' · ')}
                  </span>
                </span>
                <span className="text-slate-400 shrink-0" aria-hidden="true">
                  →
                </span>
              </button>
            </li>
          )}

          {felKällor.map((k) => (
            <li key={k.id}>
              <button
                onClick={() => onNavigate('kallor')}
                className="w-full px-4 sm:px-6 py-3 border-l-4 border-l-red-400 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <span className="flex-1 min-w-0 text-sm text-slate-800">
                  <span className="font-semibold">{k.name}</span> hämtar inte
                  <span className="block text-xs text-red-600 truncate">{k.lastFetchError}</span>
                </span>
                <span className="text-slate-400 shrink-0" aria-hidden="true">
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
