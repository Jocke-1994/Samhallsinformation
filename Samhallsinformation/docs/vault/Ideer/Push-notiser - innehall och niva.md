---
typ: ide
status: redo-for-pipeline  # giltiga värden: ide | fragor-olosta | redo-for-pipeline | i-pipeline | lanserad | avfardad
uiGodkand: nej  # giltiga värden: ja | nej | ej-bedomd
beroenden: "A måste vara byggd innan Polisen Nyheter publiceras (lanseringen av nya flödet)."
prioritet: hog  # giltiga värden: hog | medel | lag | ej-bedomd
pipelineNr: ""
kalla: "genomgång av all push 2026-12-13, beslut i artefakten https://claude.ai/artifact/BLkSzTTMtRgbfdHbMhMvHN"
---

# Push-notiser: innehåll och nivå

En genomgång 2026-12-13 visade följande:
- Bara Polisens händelser säger vad som har hänt. Övriga notiser skriver
  bara "3 nya händelser från Trafikverket".
- Allvar påverkar inte push.
- Just nu skickar ingen push, inte ens Kritisk.
- Larmen till admin går bara som mejl.
- "Ny användare" visar e-postadressen på låsskärmen.

Sex beslut togs samma dag. Inget byggs förrän skisserna är godkända.

## Beslut

| | Beslut | Bygg |
|---|---|---|
| **A** | Titel = källans namn, text = källans **rubrik ordagrant**. Flera samtidigt: "3 nya från Trafikverket" + senaste rubriken. | `PushDispatcher.DispatchNewEventsAsync` + grupperingen i `sw-notisgrupp.js`. **Först**, eftersom lanseringen väntar på den. |
| **B** | Användaren väljer **lägsta nivå** för push: Bra att veta, Viktigt eller Kritisk. Förval Viktigt för nya konton. Befintliga behåller allt tills de ändrar, och får veta det i uppdateringen. | Nytt fält på `User` (migration), val i Konto → Push-notiser, filter i dispatchern på `CanonicalEvent.Severity`. |
| **C** | Kritisk i **Just nu** skickar push till alla med push på, oavsett källor. Admin bekräftar innan den går ut. Bara Kritisk. | Ny väg i `PushDispatcher` från `ViktigtNuController`. |
| **D** | **Kritiska larm** går som push till admin, och mejlet finns kvar som kopia. Larmet om misslyckad push fortsätter som mejl. | `AdminAlertCycle.NotifyPendingAsync`. Att hela backend är nere fångas inte här, se kontrollen från GitHub i [[../Rutiner/_Kartlaggning]]. |
| **E** | "Ny användare" visar **bara namnet**. | `DispatchNewUserAsync`. |
| **F** | Polisen Nyheter är på automatiskt för den som följer Polisen (beslut 2026-12-09), men **A byggs innan** källan publiceras. | Krav i lanseringschecklistan. |

## Senare (egen idé, inte första bygget)

- **C, användarens val:** användaren ska själv kunna ändra push för Just nu,
  t.ex. stänga av den (användarens tillägg 2026-12-13).
- Varningar (CSP, 500 användare) som push till admin: nej tills vidare,
  de går som mejl.

## Ordning

1. A + E (bara text, ingen migration) i en PR, med skisser först.
2. D.
3. B (migration, inställningssida, skisser).
4. C.

## Teknisk plats

- Alla sex push-vägar: `backend/Services/PushDispatcher.cs`
- Visning och ihopslagning: `frontend/public/sw.js`, `frontend/public/sw-notisgrupp.js`
- Användarens val i dag: `User.PushEnabled`, `PushNyaHandelser`, `PushNyVersion`
- Larm: `backend/Application/Monitoring/`
