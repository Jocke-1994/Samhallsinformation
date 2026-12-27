import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'

// Kör det riktiga inline-skriptet ur index.html och läser vad som läggs i dataLayer.
function korAnalysskriptet(): unknown[][] {
  const dok = new DOMParser().parseFromString(indexHtml, 'text/html')
  const skript = [...dok.querySelectorAll('script:not([src])')].find((s) =>
    s.textContent?.includes("gtag('config'"),
  )
  if (!skript?.textContent) throw new Error('Hittar inte analysskriptet i index.html')
  const fonster: { dataLayer?: ArrayLike<unknown>[] } = {}
  // I webbläsaren är dataLayer en global: här blir den en lokal variabel.
  const kod = skript.textContent.replace('window.dataLayer =', 'var dataLayer = window.dataLayer =')
  new Function('window', kod)(fonster)
  return (fonster.dataLayer ?? []).map((rad) => Array.from(rad))
}

function token(innehall: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(innehall))
  const base64url = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `huvud.${base64url}.signatur`
}

const config = (rader: unknown[][]) => rader.find((rad) => rad[0] === 'config')?.[2]
const samtycken = (rader: unknown[][]) => rader.filter((rad) => rad[0] === 'consent')

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

describe('index.html: samtycke till analys', () => {
  it('ett sparat ja skickas igen vid sidladdning, före config', () => {
    localStorage.setItem('cookie_consent', 'all')

    const rader = korAnalysskriptet()

    expect(samtycken(rader)).toEqual([
      ['consent', 'default', { analytics_storage: 'denied' }],
      ['consent', 'update', { analytics_storage: 'granted' }],
    ])
    const uppdatering = rader.findIndex((rad) => rad[1] === 'update')
    expect(uppdatering).toBeLessThan(rader.findIndex((rad) => rad[0] === 'config'))
  })

  it.each([null, 'necessary'])('förblir nekat när valet är %s', (val) => {
    if (val) localStorage.setItem('cookie_consent', val)

    expect(samtycken(korAnalysskriptet())).toEqual([
      ['consent', 'default', { analytics_storage: 'denied' }],
    ])
  })
})

describe('index.html: intern trafik', () => {
  it.each(['Admin', 'Support'])('%s märks som intern', (role) => {
    localStorage.setItem('si_token', token({ role, name: 'Åsa Öberg ÿ?>' }))

    expect(config(korAnalysskriptet())).toEqual({ traffic_type: 'internal' })
  })

  it('en vanlig inloggad användare räknas som besökare', () => {
    localStorage.setItem('si_logged_in', 'true')
    localStorage.setItem('si_token', token({ role: 'User', name: 'Åsa Öberg' }))

    expect(config(korAnalysskriptet())).toEqual({})
  })

  it.each([null, 'trasig', 'a.%%%.c'])(
    'utloggad eller oläslig token (%s) stoppar inte skriptet',
    (t) => {
      if (t) localStorage.setItem('si_token', t)

      expect(config(korAnalysskriptet())).toEqual({})
    },
  )
})
