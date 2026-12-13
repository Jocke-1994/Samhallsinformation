import type { AdminSource } from '../types'
import type { AdminTicketListItemDto } from '../api/support'
import type { AdminAlertDto } from '../api/alerts'

// Vad som räknas som "att hantera" i adminpanelen. Delas av de röda siffrorna i
// menyerna (AdminPage) och "Kräver åtgärd" på Översikt, så att siffran på en
// ikon alltid stämmer med listan man kommer till.

/** Oläst = aldrig öppnat, eller ett svar från användaren kom efter senaste öppningen. */
export function olästaÄrenden(ärenden: AdminTicketListItemDto[]): AdminTicketListItemDto[] {
  return ärenden.filter(
    (a) =>
      !a.isArchived &&
      !!a.lastUserMessageAt &&
      (!a.lastViewedAt || new Date(a.lastUserMessageAt) > new Date(a.lastViewedAt)),
  )
}

/** Aktiva källor vars senaste hämtning misslyckades. */
export function källorMedFel(källor: AdminSource[]): AdminSource[] {
  return källor.filter((k) => k.isActive && !!k.lastFetchError)
}

/** Öppna larm som ingen har kvitterat. */
export function okvitteradeLarm(larm: AdminAlertDto[]): AdminAlertDto[] {
  return larm.filter((a) => !a.acknowledgedAt)
}
