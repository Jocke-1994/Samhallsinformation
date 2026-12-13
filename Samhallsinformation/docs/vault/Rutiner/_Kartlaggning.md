---
typ: kartlaggning
uppdaterad: 2026-12-13
---

# Kartläggning — vilka scenarion finns, och har vi en rutin?

Byggd 2026-11-09 på begäran: "vilka olika scenarion finns och vilka
rutiner har vi för varje scenario". Ingen tid att skriva ut alla som
fullständiga [[_Mall|Mall]]-rutiner just nu, så det här är en inventering
— per område, vilka scenarion som är kända (av kodgranskningarna,
sessionsloggen eller etablerad praxis) och om det finns en nedskriven
rutin eller inte. Nästa steg är att plocka ett par stycken i taget och
skriva ut dem på riktigt med `_Mall.md` som mall.

**Status-nyckel:** ✅ rutin finns · 🟡 etablerat mönster, inte nedskrivet
· ❌ känt scenario, ingen rutin alls · 🔧 kodfel som blockerar att en
rutin ens går att skriva förrän det är lagat.

## Hur märks det, och vem gör vad? (sedan 2026-12-13)

Varje rutin börjar med fyra rader: **Hur märks det**, **Vem åtgärdar**,
**Åtgärd** och **Rapport**. Tabellen samlar driftfallen. Kontoärendena
märks alltid genom att användaren hör av sig.

**Vem:** *du* = en brytare i admin · *Claude* = kod eller konfiguration, med
ditt ok · *ingen* = felet ligger externt, vi väntar ut det och rapporterar.

| Scenario | Hur märks det | Vem åtgärdar | Rutin |
|---|---|---|---|
| Ny funktion trasig efter lansering | ⚠️ Inget larm. Du, en användare eller Claude i en session. | du (flagga av) → Claude (lagar) | ✅ [[1. Rutiner för admin/Rulla tillbaka en trasig funktion\|Rulla tillbaka]] |
| Publicerad källa slutar hämta | ✅ Mejl till admins: 3 fel i rad, eller ingen hämtning på 30 min (Kritisk) | ingen om felet är hos källan, annars Claude | ❌ |
| Källa levererar trasig data | ⚠️ Inget larm. Syns i flödet. | du (Publicerad av) → Claude | ✅ [[1. Rutiner för admin/Lägga till en ny källa\|Ny källa]], "Om det går fel" |
| Push misslyckas | ✅ Mejl: över 50 % fel av minst 10 utskick på 6 h | Claude | ❌ |
| Deploy trasig (svarar inte efter deploy) | ✅ "Efter deploy" blir röd i GitHub → GitHubs mejl | Claude (rollback i Vercel/Railway, med ditt ok) | ❌ |
| **Hela backend nere** | ❌ **Inget.** Larmen körs i backend själv. | Claude | ❌ Förslag: kontroll från GitHub var 10:e min mot `/api/health` |
| Inloggningsspärren slutar fungera | ✅ Nattligt test i GitHub blir rött → mejl | Claude | ❌ |
| Något blockeras av CSP | ✅ Mejl (Varning) | Claude | ❌ |

**Rapport efter varje fall** (Claude, i sessionsloggen): vad hände, orsak,
åtgärd, och vad som förebygger att det händer igen. Ligger felet externt
skrivs det, och att inget mer behövs.

Claude läser inte larmen själv i dag: Claude kör bara i en öppen session,
och larmlistan kräver admininloggning. Att Claude läser, åtgärdar och
rapporterar på egen hand hör till skiva 0 (grindar och rollback).

## Konto
Rutiner finns redan för:
- ✅ [[Konto/Kan-inte-logga-in|Kan inte logga in]]
- ✅ [[Konto/Angra-radering|Ångra radering]]
- ✅ [[Konto/Radera-konto|Radera konto]]
- ✅ [[Konto/Byta-epost-problem|Byta e-post, problem]]
- ✅ [[Konto/Exportera-data|Exportera data]]
- ✅ [[Konto/Push-installningar|Push-inställningar]]

Gap:
- ❌ Byta lösenord — problem (skilt från "kan inte logga in")
- ❌ Ett konto skapat via Google som senare vill ha ett vanligt lösenord
  (eller tvärtom)

## Admin — lansering & drift av funktioner
- ✅ [[1. Rutiner för admin/Lansera en ny funktion|Lansera en ny funktion]]
- ✅ [[1. Rutiner för admin/Rulla tillbaka en trasig funktion|Rulla tillbaka en trasig funktion]]
  (skriven 2026-12-13: flaggan, uppdateringen, banderollen, driftmeddelandet
  och rapporten)
- ❌ En schemalagd lansering som inte slår in som planerat (flagg-tid
  missad, push gick inte ut)

## Källhantering (Sandlådan → produktion)
- ✅ [[1. Rutiner för admin/Lägga till en ny källa|Lägga till en ny källa]]
  (skriven 2026-12-13, bygger på session 60 och skiva 6)
- ✅ En publicerad källa börjar leverera trasig data: täcks av "Om det går
  fel efteråt" i rutinen ovan. Klargjort 2026-12-13 i koden: Publicerad av
  stoppar visning och push, och Aktiv av stoppar hämtningen
  (`IngestorBackgroundService.ShouldIngest`). Båda av stoppar allt.
- ❌ En källas flöde slutar fungera (RSS 404, bytt schema, fel
  Content-Type som i Ekobrottsmyndigheten-fallet session 60)
- ❌ Dubblettkälla/id-krock mellan en seedad ingestor och en
  admin-skapad källa med samma id (enhet-2)
- 🔧 En källa tas bort av misstag i adminpanelen — återskapas automatiskt
  vid nästa deploy om den är seedad, men inget bekräftelsesteg eller
  ångra i UI:t idag (enhet-6)

## Drift/incidenter
- 🔧 Produktions-databasen nere: Översikt/Felsökning visar falskt
  "Systemhälsa 100 %" istället för ett larm (enhet-6) — rutin kan inte
  skrivas förrän det visar rätt status
- ❌ Trasig deploy, behov av rollback på Vercel/Railway — ingen
  nedskriven rutin trots att båda plattformarna har inbyggd rollback
- ❌ Ett enskilt dataformat kraschar en ingestor permanent för alla
  källor i samma cykel (SMHI null-id, NUL-tecken i brödtext — enhet-3)
- 🟡 Osynliga styrtecken (U+00AD) i inläst text — känt och hanterat ad
  hoc sedan session 60, ingen skriven rutin för nästa gång det dyker upp
  i en ny källa

## Push-notiser
- ❌ Dubbelpush till en användare med flera enheter (enhet-3)
- ❌ Push fortsätter till en utloggad eller raderad användares enhet
  (enhet-3, enhet-5)
- ✅ En avstängd/avpublicerad källa fortsätter pusha: löst, verifierat i
  koden 2026-12-13. `PushDispatcher` pushar inte för opublicerade källor,
  och en inaktiv källa hämtar inget nytt att pusha om.

## Support utanför Konto-kategorin
- ❌ Anonym feedback eller info@-ärende där ett schemalagt svar aldrig
  når kunden (ingen inloggning att se tråden i) — enhet-3
- ❌ Spoofad avsändaradress i inkommande supportmejl (enhet-1)
- 🔧 Support-rollen är i praktiken trasig (403 på det mesta i
  adminpanelen) — blockerar att skriva en riktig "vad gör en
  supportagent"-rutin förrän rollen faktiskt fungerar (enhet-4)

## Admin — användarhantering
- ❌ Massåtgärd (stäng av/radera flera konton) som träffar fel konto
  eller stoppar halvvägs utan tydlig feedback (enhet-6)
- ❌ "Logga in som"-funktionen visar supportagentens eget tomma konto
  istället för användarens, utan att varna (enhet-6)

## Säkerhet
- ❌ Massinloggningsförsök som kringgår rate limiting via spoofad
  `X-Forwarded-For` (enhet-1) — snarare en BE-uppgift att fixa än en
  rutin att dokumentera, men ingen av delarna finns idag
- ❌ Ett avstängt konto kan fortfarande agera tills dess token går ut
  (enhet-1)

## GDPR/data
- ✅ [[Konto/Exportera-data|Exportera data]]
- ✅ [[Konto/Angra-radering|Ångra radering]]
- ❌ En onormalt stor bevaknings-/sparad-lista som blir en
  prestandaincident för alla källor (enhet-4)

## Nästa steg
Prioritera utifrån vad som faktiskt dyker upp som riktiga ärenden, inte
efter hur allvarligt kodfyndet ser ut på pappret. Källhantering (🔧-raden
om `IsActive`/`IsPublished`) och lansering/rollback känns som de två mest
troliga att behövas snart, givet att 50 nya källor nyss lades in i
Sandlådan (session 60) och ska granskas ~15 nov.
