import { useState } from 'react'
import { checkEventLinkStatus, logEventShare } from '../api/events'
import type { CanonicalEvent } from '../types'

/** Dela och länkkoll för en händelse: samma beteende i flödet och på händelsesidan. */
export function useHändelseÅtgärder(event: CanonicalEvent) {
  const [länkDöd, setLänkDöd] = useState(false)
  const [delaFeedback, setDelaFeedback] = useState<string | null>(null)

  // Själva länken är en vanlig <a target="_blank"> och öppnas av webbläsaren
  // synkront i klickhändelsen — ingen await före, så iOS/PWA aldrig blockerar
  // den som popup och en misslyckad förkoll aldrig kan hindra någon från att
  // nå källan. Länkkollen körs i bakgrunden EFTER klicket (ingen
  // bakgrundsbevakning av länkar, bara vid faktiskt klick) och får bara
  // påverka UI:t vid ett entydigt 'dead' (404/410 hos källan). Allt annat —
  // 'alive', 'unknown', nätverksfel — lämnar knappen som den är.
  function kollaLänk() {
    checkEventLinkStatus(event.id)
      .then((status) => {
        if (status === 'dead') setLänkDöd(true)
      })
      .catch(() => {
        /* kollen är bara en bonus — ett fel ska aldrig synas eller störa */
      })
  }

  // Delar alltid källänken (inte vår egen sida) — grundprincipen om
  // källkrav/transparens (CLAUDE.md) gäller lika mycket här. Loggas oavsett
  // om delningen faktiskt fullföljs — ett klick på Dela är signalen vi vill
  // mäta, inte om OS-menyn stängdes utan val. navigator.share() ger samma
  // sorts delningsmeny som t.ex. Instagram (kontakter/appar installerade på
  // ENHETEN, inte något vi bygger kanal för kanal) — stöds brett på mobil,
  // inte tillförlitligt på desktop, där vi istället kopierar länken direkt.
  async function dela() {
    logEventShare(event.id)

    if (navigator.share) {
      try {
        await navigator.share({ title: event.title, url: event.url })
      } catch {
        // Avbruten/nekad delning (AbortError) — inget att visa användaren för
      }
      return
    }

    try {
      await navigator.clipboard.writeText(event.url)
      setDelaFeedback('Länk kopierad!')
      setTimeout(() => setDelaFeedback(null), 2000)
    } catch {
      // Urklipp kan nekas av webbläsaren — inget bra att göra åt det här
    }
  }

  return { länkDöd, kollaLänk, dela, delaFeedback }
}
