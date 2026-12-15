import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useAuth } from '../context/AuthContext'
import { lasJwt } from '../lib/jwt'
import { AuthMedQuery } from './authMedQuery'

// Samma kodning som backend: UTF-8 och base64url utan utfyllnad.
function jwt(payload: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const base64 = btoa(String.fromCharCode(...bytes))
  return `x.${base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.x`
}

describe('lasJwt', () => {
  it.each(['Åsa Öberg', 'Zoë', '李小龍', 'Ada 😀', 'a?b~c>d', 'ÿÿÿ???'])(
    'läser namnet %s',
    (name) => {
      expect(lasJwt(jwt({ name }))).toEqual({ name })
    },
  )

  it('klarar tecken som ger - och _ i kodningen', () => {
    const token = jwt({ name: '???>>>ÿÿÿ~~~' })
    expect(token).toMatch(/[-_]/)
    expect(lasJwt(token)?.name).toBe('???>>>ÿÿÿ~~~')
  })

  it.each(['', 'skräp', 'a.b.c', 'x.!!!.x', 'x.bnVsbA.x'])('ger null för %j', (token) => {
    expect(lasJwt(token)).toBeNull()
  })
})

describe('AuthContext med oläsbar token i lagringen', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function Status() {
    const { isLoggedIn, name } = useAuth()
    return <div data-testid="status">{isLoggedIn ? `inloggad ${name}` : 'utloggad'}</div>
  }
  const rendera = async () => {
    render(
      <AuthMedQuery>
        <Status />
      </AuthMedQuery>,
    )
    await act(async () => {
      await new Promise((klar) => setTimeout(klar, 20))
    })
  }
  const refreshAnrop = () =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/refresh')).length
  const svar = (accessToken: string) =>
    new Response(JSON.stringify({ accessToken, refreshToken: 'refresh-2' }), { status: 200 })

  it('hämtar en ny token direkt', async () => {
    localStorage.setItem('si_token', 'trasig')
    localStorage.setItem('si_refresh_token', 'refresh-1')
    const exp = Math.floor(Date.now() / 1000) + 900
    fetchMock.mockImplementation(async () => svar(jwt({ name: 'Åsa', exp })))

    await rendera()

    expect(screen.getByTestId('status')).toHaveTextContent('inloggad Åsa')
    expect(refreshAnrop()).toBe(1)
  })

  it('loggar ut när refresh-token saknas', async () => {
    localStorage.setItem('si_token', 'trasig')

    await rendera()

    expect(screen.getByTestId('status')).toHaveTextContent('utloggad')
    expect(localStorage.getItem('si_token')).toBeNull()
  })

  it('loopar inte om även den nya token är oläsbar', async () => {
    localStorage.setItem('si_token', 'trasig')
    localStorage.setItem('si_refresh_token', 'refresh-1')
    let n = 0
    fetchMock.mockImplementation(async () => svar(`trasig-${n++}`))

    await rendera()

    expect(refreshAnrop()).toBe(1)
  })
})
