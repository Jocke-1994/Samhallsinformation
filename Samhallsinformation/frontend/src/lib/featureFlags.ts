export type FlagKey =
  | 'ny_design'
  | 'flode_olasta_badge'
  | 'flode_sparat'
  | 'flode_dela'
  | 'flode_platsfilter'
  | 'viktigt_nu'
  | 'flode_amnen'
  | 'meny_amnen'
  | 'alla_kallor'
  | 'flode_ihopslagning'
  | 'flode_val'
  | 'kallor_lagg_till'
  | 'kallor_aktiva'
  | 'kallor_rekommenderade'
  | 'kallor_alla'
  | 'kallor_polisen_filter'
  | 'notif_obligatoriska'
  | 'notif_mottagare'
  | 'notif_stor_ej'
  | 'notif_leveranslage'
  | 'notif_historik'
  | 'notif_push'
  | 'konto_info'
  | 'konto_losenord'
  | 'konto_visningsnamn'
  | 'konto_tvafaktor'
  | 'konto_sessioner'
  | 'konto_aktivitetslogg'
  | 'konto_samtycke'
  | 'konto_datahantering'
  | 'konto_tema'
  | 'uppdateringar_senaste'
  | 'uppdateringar_pagang'
  | 'uppdateringar_kanda_problem'
  | 'uppdateringar_historik'
  | 'uppdateringar_vad_ar_nytt'
  | 'support_arenden'
  | 'support_systemstatus'
  | 'support_faq'
  | 'konto_epost_paminnelse'

export interface FlagDefinition {
  key: FlagKey
  label: string
  beskrivning: string
  defaultAktiv: boolean
  /**
   * Funktionen är rent mock-UI utan backend (påhittad eller lokal data). Sådana
   * flaggor tvingas av i medborgarvyn (`effektivaFlaggor`) om inte bygget har
   * `VITE_SHOW_MOCK_UI=true` (bara lokal utveckling), så en admin som slår på
   * flaggan aldrig kan exponera fabricerad data för riktiga användare (V3-20, D3).
   * `defaultAktiv` ska alltid vara false på en mock-flagga.
   */
  mock?: true
  /**
   * Sätts bara på flaggor som är avstängda i väntan på ett lanseringsbeslut,
   * INTE på funktioner som stängts av permanent/farligt (t.ex. mock-UI utan
   * backend). Visas i idé-pipelinens detaljvy när en idé länkas till den
   * här flaggan via FlagKey.
   */
  roadmap?: string
  /** ISO-datum (YYYY-MM-DD) för när funktionen blev "klar, väntar på beslut". */
  roadmapSedan?: string
  /** PR-nummer som byggde funktionen, länkas till GitHub i idé-detaljvyn. */
  roadmapPrNummer?: number[]
}

export interface FlagGrupp {
  key: string
  label: string
  ikon: string
  flaggor: FlagDefinition[]
}

export const FLAG_GRUPPER: FlagGrupp[] = [
  {
    key: 'design',
    label: 'Design',
    ikon: '🎨',
    flaggor: [
      {
        key: 'ny_design',
        label: 'Ny design: färg och typsnitt',
        beskrivning:
          'Mörkblå färg i stället för lila, typsnittet Inter och tre teman: ljust, mörkt och följer enheten. Gäller hela sajten, även admin.',
        defaultAktiv: false,
        roadmap: 'Första delen av den nya designen.',
        roadmapSedan: '2026-12-20',
      },
    ],
  },
  {
    key: 'flode',
    label: 'Flöde',
    ikon: '📰',
    flaggor: [
      {
        key: 'flode_olasta_badge',
        label: 'Olästa-badge',
        beskrivning: 'Visa antal olästa händelser i huvudrubriken',
        defaultAktiv: false,
      },
      {
        key: 'flode_sparat',
        label: 'Sparat',
        beskrivning: 'Bokmärk händelser och bläddra bland sparade senare',
        defaultAktiv: false,
        roadmap: 'Fullt byggd (backend + UI), medvetet vilande för en framtida funktionslansering.',
        roadmapSedan: '2026-08-04',
        roadmapPrNummer: [380, 384, 385],
      },
      {
        key: 'flode_dela',
        label: 'Dela',
        beskrivning: 'Dela en händelses källänk via webbläsarens/enhetens egen delningsfunktion',
        defaultAktiv: false,
        roadmap: 'Nybyggd, väntar på ett lanseringsbeslut.',
        roadmapSedan: '2026-09-13',
      },
      {
        key: 'flode_platsfilter',
        label: 'Platsfilter',
        beskrivning:
          'Filtrera Senaste nytt på en eller flera platser (pluppar), fungerar redan för besökare utan konto',
        defaultAktiv: false,
        roadmap: 'Nybyggd, väntar på ett lanseringsbeslut.',
        roadmapSedan: '2026-10-10',
      },
      {
        key: 'viktigt_nu',
        label: 'Just nu',
        beskrivning:
          'Meddelanden från myndigheter fästa överst i flödet. Kritisk visas som ett rött fält som inte går att dölja.',
        defaultAktiv: false,
        roadmap: 'Del av det nya flödet för 100+ källor (skiva 1).',
        roadmapSedan: '2026-12-06',
      },
      {
        key: 'flode_amnen',
        label: 'Ämnen i flödet',
        beskrivning:
          'Varje källa hör till ett ämne som visas efter källnamnet, och kantfärgen följer allvaret i stället för källan.',
        defaultAktiv: false,
        roadmap: 'Del av det nya flödet för 100+ källor (skiva 2).',
        roadmapSedan: '2026-12-06',
      },
      {
        key: 'meny_amnen',
        label: 'Meny med ämnen',
        beskrivning:
          'Sidomenyn visar källorna under sina ämnen (utfällbara) med sökning, och inloggade ser sina egna källor överst.',
        defaultAktiv: false,
        roadmap: 'Del av det nya flödet för 100+ källor (skiva 3).',
        roadmapSedan: '2026-12-06',
      },
      {
        key: 'alla_kallor',
        label: 'Alla källor + Följ',
        beskrivning:
          'En sida med alla källor sorterade efter ämne, där inloggade följer källor till Mitt flöde. Menyn länkar dit.',
        defaultAktiv: false,
        roadmap: 'Del av det nya flödet för 100+ källor (skiva 4).',
        roadmapSedan: '2026-12-06',
      },
      {
        key: 'flode_ihopslagning',
        label: 'Ihopslagning av småhändelser',
        beskrivning:
          'Minst 3 Bra att veta-händelser från samma källa och ort inom en timme visas som en rad som går att fälla ut. Gäller inte Sparat.',
        defaultAktiv: false,
        roadmap: 'Del av det nya flödet för 100+ källor (skiva 5).',
        roadmapSedan: '2026-12-08',
      },
      {
        key: 'flode_val',
        label: 'Välj flöden',
        beskrivning:
          'Inloggade som följer en källa med flera flöden (t.ex. Polisens Händelser, Efterlysningar och Nyheter) kan bocka ur enskilda flöden, på Alla källor och i profilen.',
        defaultAktiv: false,
        roadmap:
          'Del av Polisen Nyheter (skiva 6). Fyll i exempeltexterna i Källhantering innan den slås på.',
        roadmapSedan: '2026-12-11',
      },
    ],
  },
  {
    key: 'mina-kallor',
    label: 'Mina källor',
    ikon: '🗂️',
    flaggor: [
      {
        key: 'kallor_lagg_till',
        label: 'Lägg till källa',
        beskrivning: 'Möjlighet att lägga till nya källor',
        defaultAktiv: false,
      },
      {
        key: 'kallor_aktiva',
        label: 'Aktiva källor',
        beskrivning: 'Visa användarens aktiva och prenumererade källor',
        defaultAktiv: true,
      },
      {
        key: 'kallor_rekommenderade',
        label: 'Rekommenderade källor',
        beskrivning: 'Visa rekommenderade källor baserat på profil',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'kallor_alla',
        label: 'Alla källor',
        beskrivning: 'Bläddra bland samtliga tillgängliga källor',
        defaultAktiv: true,
      },
      {
        key: 'kallor_polisen_filter',
        label: 'Polisen-bevakningar',
        beskrivning:
          'Flera oberoende bevakningar (typ/kommun, upp till 10 st) och prenumerationsklocka för Polisen-händelser',
        defaultAktiv: false,
        roadmap: 'Fullt byggd (backend + UI), tillfälligt avstängd inför egna tester.',
        roadmapSedan: '2026-08-19',
      },
    ],
  },
  {
    key: 'notifieringar',
    label: 'Notifieringar',
    ikon: '🔔',
    flaggor: [
      {
        key: 'notif_obligatoriska',
        label: 'Obligatoriska källor',
        beskrivning: 'Källor som alltid notifierar oavsett inställning',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'notif_mottagare',
        label: 'Mottagare',
        beskrivning: 'Hantera e-post och andra mottagarkanaler',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'notif_stor_ej',
        label: 'Stör ej',
        beskrivning: 'Tysta notifieringar under valda tider',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'notif_leveranslage',
        label: 'Leveransläge',
        beskrivning: 'Ställ in hur och när notifieringar levereras',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'notif_historik',
        label: 'Notishistorik',
        beskrivning: 'Visa tidigare skickade notifieringar',
        defaultAktiv: false,
        mock: true,
      },
    ],
  },
  {
    key: 'konto',
    label: 'Konto',
    ikon: '👤',
    flaggor: [
      {
        key: 'konto_info',
        label: 'Kontoinformation',
        beskrivning: 'Visa och ändra namn, e-post och grunduppgifter',
        defaultAktiv: true,
      },
      {
        key: 'konto_losenord',
        label: 'Lösenordsbyte',
        beskrivning: 'Byt lösenord för kontot',
        defaultAktiv: true,
      },
      {
        key: 'konto_visningsnamn',
        label: 'Visningsnamn för support',
        beskrivning:
          'Sätt ett visningsnamn som visas i supportsvar istället för "Support" — bara synligt för Admin/Support',
        defaultAktiv: true,
      },
      {
        key: 'konto_tvafaktor',
        label: 'Tvåfaktor',
        beskrivning: 'Aktivera tvåfaktorsautentisering',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'notif_push',
        label: 'Push-notiser',
        beskrivning: 'Aktivera riktiga push-notiser i webbläsaren',
        defaultAktiv: false,
        roadmap:
          'Byggd och verifierad end-to-end i produktion (grundpushen). Väntar bara på ett produktbeslut om lansering. Flyttad hit från Notifieringar-sektionen (samlar alla notisinställningar under Konto) — appens enda mail/SMS-attrapp (App-notiser) togs samtidigt bort helt eftersom ingen mail/SMS-leverans finns.',
        roadmapSedan: '2026-08-03',
        roadmapPrNummer: [392, 393, 394, 395],
      },
      {
        key: 'konto_sessioner',
        label: 'Sessioner',
        beskrivning: 'Visa och avsluta aktiva inloggningar',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'konto_aktivitetslogg',
        label: 'Aktivitetslogg',
        beskrivning: 'Visa inloggningshistorik och kontoaktivitet',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'konto_samtycke',
        label: 'Spara samtycke',
        beskrivning: 'Hantera samtycken för datalagring',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'konto_datahantering',
        label: 'Datahantering',
        beskrivning: 'Exportera eller radera kontodata',
        defaultAktiv: true,
      },
      {
        key: 'konto_tema',
        label: 'Tema',
        beskrivning: 'Växla mellan ljust och mörkt läge',
        defaultAktiv: true,
      },
      {
        key: 'konto_epost_paminnelse',
        label: 'E-postpåminnelse',
        beskrivning: 'Visa en banderoll som påminner om att bekräfta e-postadressen',
        defaultAktiv: true,
      },
    ],
  },
  {
    key: 'uppdateringar',
    label: 'Uppdateringar',
    ikon: '🔄',
    flaggor: [
      {
        key: 'uppdateringar_senaste',
        label: 'Senaste version',
        beskrivning: 'Visa det senaste releaset med ändringslogg',
        defaultAktiv: false,
        roadmap:
          'Innehållet är inaktuellt (stannar vid v0.5.0/25 juni 2026, inget om allt som skeppats sen dess). Avstängd tills changelogen är omskriven och godkänd.',
        roadmapSedan: '2026-08-16',
      },
      {
        key: 'uppdateringar_pagang',
        label: 'Påväg',
        beskrivning: 'Visa nästa planerade version och vad som är på gång',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'uppdateringar_kanda_problem',
        label: 'Kända problem',
        beskrivning: 'Visa lista över kända buggar och workarounds',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'uppdateringar_historik',
        label: 'Versionshistorik',
        beskrivning: 'Visa alla tidigare versioner och deras ändringar',
        defaultAktiv: false,
        roadmap:
          'Samma orsak som Senaste version — historiken slutar vid v0.5.0. Avstängd tills changelogen är omskriven och godkänd.',
        roadmapSedan: '2026-08-16',
      },
      {
        key: 'uppdateringar_vad_ar_nytt',
        label: 'Vad är nytt-ruta',
        beskrivning:
          'Visa senaste nyheten en gång för inloggade när admin kryssat i "Visa som Vad är nytt"',
        defaultAktiv: false,
      },
    ],
  },
  {
    key: 'support',
    label: 'Support',
    ikon: '💬',
    flaggor: [
      {
        key: 'support_arenden',
        label: 'Ärendehantering',
        beskrivning: 'Skapa och följa upp supportärenden',
        defaultAktiv: false,
        roadmap:
          'Riktigt backend med tilldelning, påminnelser och schemalagda åtgärder. Väntar på ett lanseringsbeslut.',
        roadmapSedan: '2026-08-03',
        roadmapPrNummer: [397, 398, 400, 401, 402],
      },
      {
        key: 'support_systemstatus',
        label: 'Systemstatus',
        beskrivning: 'Visa aktuell driftstatus för systemet',
        defaultAktiv: false,
        mock: true,
      },
      {
        key: 'support_faq',
        label: 'FAQ',
        beskrivning: 'Vanliga frågor och svar',
        defaultAktiv: true,
      },
    ],
  },
]

export const FLAG_DEFINITIONER = FLAG_GRUPPER.flatMap((g) => g.flaggor)

export function isSektionSynlig(sektionKey: string, flaggor: FlagState): boolean {
  const grupp = FLAG_GRUPPER.find((g) => g.key === sektionKey)
  if (!grupp) return true
  return grupp.flaggor.some((f) => flaggor[f.key])
}

export type FlagState = Record<FlagKey, boolean>

// ── Mock-spärr (V3-20, beslut D3) ───────────────────────────────────────────
// Mock-flaggor (`mock: true`) styr UI utan backend. De får ALDRIG nå riktiga
// användare, även om en admin slår på dem i Feature flags-vyn: medborgarvyn läser
// `effektivaFlaggor`, som tvingar dem av om inte bygget har VITE_SHOW_MOCK_UI=true.
// Variabeln sätts aldrig i produktion (.env.production, Vercel) — bara i .env.local.

/** Byggtidskonstant (läses vid anrop så tester kan stubba den). */
export function visaMockUi(): boolean {
  return import.meta.env.VITE_SHOW_MOCK_UI === 'true'
}

export function ärMockFlagga(key: FlagKey): boolean {
  return FLAG_DEFINITIONER.some((f) => f.key === key && f.mock === true)
}

/** De inställda flaggorna med mock-flaggor avstängda om inte mock-UI är på. */
export function effektivaFlaggor(
  inställda: FlagState,
  visaMock: boolean = visaMockUi(),
): FlagState {
  if (visaMock) return inställda
  const ut = { ...inställda }
  for (const f of FLAG_DEFINITIONER) {
    if (f.mock) ut[f.key] = false
  }
  return ut
}
