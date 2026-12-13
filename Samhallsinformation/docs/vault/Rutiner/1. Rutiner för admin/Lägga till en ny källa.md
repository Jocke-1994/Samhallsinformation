---
kategori: ""
status: aktiv  # giltiga värden: aktiv | utkast | foraldrad
uppdaterad: 2026-12-13
---

# Lägga till en ny källa

Används när en ny källa ska in i flödet, till exempel en myndighet, en region
eller en länsstyrelse. Rutinen tar källan från idé till publicerad.

Bygger på hur de 50 källorna lades in (session 60, 2026-11-08) och på Polisen
Nyheter (skiva 6, PR #788).

**Vem gör vad:** *du* = admin, *Claude* = Claude. Att publicera gör alltid du.

---

## Så fungerar Aktiv och Publicerad

En källa har två brytare i Källhantering. Det är de som gör det ofarligt att
testa i produktion.

| Aktiv | Publicerad | Vad händer |
|---|---|---|
| av | av | Ingenting. Så hamnar en ny källa när den läggs till. |
| **på** | **av** | Hämtas och syns **bara i Sandlådan**. Inget i flödet, ingen push, inget larm. |
| på | på | Syns för alla. Följare får push. |
| av | på | Ingen ny hämtning. Det som redan hämtats syns kvar. |

Ett RSS-flöde läser bara. En opublicerad källa kan inte påverka annan data
eller andra användare.

---

## 1. Vilken väg?

| Källan är… | Väg | Vem |
|---|---|---|
| ett RSS-flöde som redan finns under **Källhantering → + Lägg till källa** | A | *du* |
| ett RSS-flöde som inte finns där | B → sedan A | *Claude* lägger till det |
| många RSS-flöden på en gång (som de 50 i session 60) | konsolskript | *Claude* skriver, *du* kör |
| ett API, eller RSS som behöver egen tolkning (ort, nivå, typ) | C | *Claude* bygger |

**B:** Claude lägger in källan i listan `KURATERADE_KALLOR` i
`frontend/src/components/Admin/Kallhantering.tsx` (en PR). Efter merge och
deploy finns den under + Lägg till källa.

**C:** en egen ingestor är ett kodbygge med egen PR, som Polisen Nyheter.
Sådana källor läggs in av koden vid start och kan bara inaktiveras, inte
raderas. Migrationsspärren känner igen block som bara lägger till en källa
(PR #790).

---

## 2. Torrkör först (*Claude* eller *du*)

Torrkörningen läser flödet med den riktiga RSS-läsaren men **sparar ingenting**.
Den är billigare än att hitta felen i Sandlådan.

- **Admin → Sandlåda → RSS-flöde att testa:** klistra in adressen.
- Eller Claude lokalt: `POST /api/admin/testing/dryrun`.

Titta efter:
- [ ] Flödet går att läsa. Ekobrottsmyndigheten avvisades för att servern
  skickade `text/html` på ett giltigt RSS-flöde.
- [ ] Adressen leder till ett flöde och inte till en webbsida, som hände med
  Kustbevakningen.
- [ ] Brödtexten finns. Skatteverket, Region Örebro och Pensionsmyndigheten
  hade tom brödtext.
- [ ] Inga konstiga tecken. Avstavningstecknet U+00AD fanns i cirka 10 källor.
- [ ] Rimlig mängd. Svenska kraftnät gav 1 880 poster eftersom filtret
  ignorerades, och den lades därför inte in.
- [ ] Rätt urval. För Polisen valdes de nationella nyheterna i stället för
  "hela landet" (cirka 10 lokala per dag utan ort).

Går den inte igenom, stryk den eller låt Claude titta på den. Lägg inte in den.

---

## 3. Lägg in och slå på hämtning (*du*)

1. **Källhantering → + Lägg till källa** → välj källan. Den läggs in som
   *av / av*.
2. Välj **ämne** (ett av de åtta). Har källan samma kortnamn som en befintlig
   grupp (t.ex. Polisen) får den gruppens ämne. Väljer du ett annat ämne
   ändras det för hela gruppen.
3. Slå på **Aktiv**. Publicera **inte**.
4. Är källan ett nytt flöde i en grupp: fyll i **flödesnamn** och
   **exempeltext**. De visas under Välj flöden.

---

## 4. Låt den gå i Sandlådan (*du*), cirka 1 vecka

- [ ] **Källhantering:** Senast hämtad uppdateras och inget fel visas.
- [ ] **Admin → Sandlåda:** händelserna ser rätt ut (rubrik, text, ort, inga
  dubbletter).
- [ ] Mängden per dag är rimlig för flödet och för push.

Efter veckan: **publicera**, **vänta** en vecka till, eller **stryk** (slå av
Aktiv, eller radera om den lades till via listan).

---

## 5. Publicera (*du*)

1. Slå på **Publicerad** i Källhantering.
2. Gäller det ett nytt flöde i en grupp som folk redan följer: **de som följer
   gruppen får det påslaget direkt, även push.** Kontrollera före publicering
   att `flode_val` är på, så att de kan bocka ur det. Annars får de flödet utan
   möjlighet att stänga av det.
3. Kolla flödet utloggad och inloggad.
4. Vill du annonsera den: lägg en rad i nästa uppdatering (*Admin →
   Uppdateringar*). Se [[Lansera en ny funktion]].

---

## Om det går fel efteråt

| Läge | Gör så här |
|---|---|
| Trasig data i flödet | Slå av **Publicerad**. Då slutar den synas och pusha direkt. |
| Ska stoppas helt | Slå av **både Aktiv och Publicerad**. Aktiv av stoppar hämtningen. |
| Hämtningen ger fel (404, bytt format) | Källhantering visar felet. Låt Claude torrköra igen och laga eller byta adress. |
| Formatfix i koden har gjorts | **Synka om** på källans rad hämtar om och skriver över sparade händelser. |

## Teknisk plats

- Skapa och ändra: `POST` / `PATCH /api/admin/sources` (`SourcesController`).
  Ny källa skapas alltid som `IsActive=false`, `IsPublished=false`.
- Hämtning: `IngestorBackgroundService.ShouldIngest`, som bara tittar på `IsActive`.
- Synlighet och push: `IsPublished` i `EventsController`, `SourcesController`,
  `UserFeedService`, `PlatserController` och `PushDispatcher`.
- Larm: `SourceFailingRule` larmar bara för aktiva **och** publicerade källor.
- Torrkörning: `TestingController` (`/api/admin/testing/dryrun`). Sandlådan
  visar källor som är aktiva och opublicerade.
- Grupp och flöden: `SyskonBackfill` slår på ett nytt flöde för gruppens
  följare när det publiceras.
- Källkandidater och erfarenheter: [[../../Verktyg/Kallkandidater]].

## Gränser / vad du INTE ska göra

- Publicera inte en källa som inte gått i Sandlådan. Undantaget är en enstaka
  källa du redan sett fungera i torrkörningen, och då bara om du själv bestämmer det.
- Publicera inte ett nytt flöde i en följd grupp utan att Välj flöden är på.
- Radera inte en källa för att pausa den. Slå av Aktiv. Seedade källor kan
  ändå inte raderas, och de skulle komma tillbaka vid nästa start.
