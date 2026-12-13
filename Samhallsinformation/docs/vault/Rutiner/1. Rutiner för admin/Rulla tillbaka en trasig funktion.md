---
kategori: ""
status: aktiv  # giltiga värden: aktiv | utkast | foraldrad
uppdaterad: 2026-12-13
---

# Rulla tillbaka en trasig funktion

Används när en funktion som släppts bakom en flagga visar sig vara trasig
efter lanseringen. Gäller fel i **funktionen**. Är hela sajten nere efter en
deploy gäller en annan rutin (trasig deploy, ej skriven än).

Kompletterar avsnittet "Om något går fel" i [[Lansera en ny funktion]].

| | |
|---|---|
| **Hur märks det** | **Inget larm finns för det här.** Du märker det i kontrollen efter lanseringen, en användare hör av sig (Feedback, support) eller Claude ser det i en session. Undantag: CSP-larmet (mejl) om funktionen laddar något som blockeras. |
| **Vem åtgärdar** | **Du** slår av flaggan, eftersom det går snabbast. **Claude** felsöker och lagar koden i en PR, som du godkänner. |
| **Åtgärd** | Steg 1–4 nedan. |
| **Rapport** | Claude skriver vad som hände, vad som orsakade det, hur det lagades och om något behövs för att det inte ska hända igen. Rapporten hamnar i sessionsloggen, och i skivans rapport om funktionen hör till en skiva. |

---

## 1. Stoppa felet (*du*), direkt

- [ ] **Admin → Feature flags:** slå av flaggan för den trasiga delen.
  Ändringen slår igenom inom ungefär en minut, eller direkt när sidan laddas
  om.
- [ ] Slå **bara** av den del som krånglar. Andra flaggor från samma
  lansering kan vara kvar.
- [ ] Hänger delar ihop: slå av alla som hänger ihop. Exempel för nya flödet:
  slår du av `flode_val` måste du också avpublicera Polisen Nyheter, annars
  går nyheterna inte att bocka ur.
- [ ] Gäller felet en källa och inte en funktion: slå av **Publicerad** i
  Källhantering (se [[Lägga till en ny källa]]).

Vill du testa lagningen innan den släpps igen: sätt flaggan till **Endast
admin** i stället för av.

## 2. Säg till användarna, om det behövs (*du*)

| Läge | Gör så här |
|---|---|
| Ingen hann märka det (kort tid, liten funktion) | Ingenting. |
| Uppdateringen lovar något som nu är avstängt | **Uppdateringar:** redigera punkten eller avpublicera uppdateringen. |
| Banderollen eller Vad är nytt-rutan pekar på funktionen | Stäng av dem i uppdateringen. |
| Många har sett felet, eller data kan ha blivit fel | **Driftmeddelande** (Admin → Feature flags, samma sida som flaggorna): kort, sakligt, utan tidslöfte. |
| En push har gått ut | Den går inte att ta tillbaka. Skicka **ingen** ny push för att rätta, utan använd driftmeddelandet. |

## 3. Laga (*Claude*)

1. Du berättar vad som hände: vad du såg, var och när. En skärmbild hjälper.
2. Claude återskapar felet, skriver ett test som fångar det och lagar det i
   en PR. Du godkänner som vanligt.
3. Efter deploy: flaggan på **Endast admin**, och du testar.

## 4. Släpp igen (*du*)

- [ ] Slå på flaggan för alla.
- [ ] Ta bort driftmeddelandet om du lade ut ett.
- [ ] Återställ uppdateringen om du ändrade den.

## Rapporten (*Claude*)

Kort, i den här ordningen:
1. **Vad hände:** vad som syntes och hur länge.
2. **Orsak:** i koden, i datan eller hos en extern tjänst.
3. **Åtgärd:** PR-nummer och testet som nu fångar felet.
4. **Förebygga:** en konkret sak (t.ex. en ny grind eller ett larm). Ligger
   felet externt: skriv det, och att inget mer behövs.

## Teknisk plats

- Flaggor: `backend/Controllers/FeatureFlagsController.cs`. Frontend läser
  dem via `useFeatureFlags`, som hämtar om efter en minut (standard i
  `main.tsx`) och när fliken får fokus.
- Driftmeddelande: `frontend/src/components/Admin/MaintenanceBannerAdmin.tsx`.
- Uppdateringar: `frontend/src/components/Admin/AdminUppdateringar.tsx`.
- Flaggändringar syns i Aktivitetsloggen.

## Gränser / vad du INTE ska göra

- Rulla inte tillbaka koden (revert, ny deploy) när det räcker att slå av
  flaggan. Flaggan är snabbare och går att ångra.
- Radera inte flaggan eller uppdateringen, utan stäng av dem. Historiken
  behövs till rapporten.
- Lova inget datum i driftmeddelandet.
