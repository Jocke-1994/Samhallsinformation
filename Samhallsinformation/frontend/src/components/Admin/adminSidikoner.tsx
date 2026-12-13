import type { ReactNode } from 'react'

import type { AdminSection } from '../../lib/adminNavigering'

// Ikonerna i adminpanelens bottenmeny, en per sida, så att varje sida kan
// läggas i menyn (admin på mobil, steg 7).

const streck = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function ikon(d: string) {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d={d} />
    </svg>
  )
}

/** En ikon per sida, så att varje sida kan läggas i menyn. */
export const SIDIKON: Record<AdminSection, ReactNode> = {
  oversikt: ikon('M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'),
  kallor: ikon('M5 19a1 1 0 1 0 0-.01M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16'),
  sandlada: ikon('M9 3h6M10 3v6l-5 9a1 1 0 0 0 .9 1.5h12.2a1 1 0 0 0 .9-1.5l-5-9V3M7.5 14h9'),
  'viktigt-nu': ikon('M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1zM17 9a4 4 0 0 1 0 6'),
  uppdateringar: ikon('M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5'),
  faq: ikon(
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01',
  ),
  anvandare: ikon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'),
  'support-inbox': ikon('M4 5h16v11H9l-5 4z'),
  handelsesok: ikon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4'),
  aktivitetslogg: ikon('M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01'),
  rapporter: ikon('M4 20h16M7 16v-5M12 16V7M17 16v-8'),
  felsökning: ikon(
    'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  ),
  impersonation: ikon(
    'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ),
  'feature-flags': ikon('M5 21V4M5 4h11l-2 4 2 4H5'),
  funktionsideer: ikon(
    'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  ),
}

export const MER_IKON = ikon('M4 6h16M4 12h16M4 18h16')
