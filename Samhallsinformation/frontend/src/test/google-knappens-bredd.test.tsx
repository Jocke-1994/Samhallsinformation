import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

// Google ritar sin knapp själv och tar bara emot en bredd i pixlar. I den nya
// designen följer den ytan den ligger i, även när telefonen vrids.

const läge = vi.hoisted(() => ({ nyDesign: true }))
vi.mock('../context/ThemeContext', () => ({ useTheme: () => ({ nyDesign: läge.nyDesign }) }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ loginWithGoogle: vi.fn() }) }))
vi.mock('../lib/googleAuth', () => ({ GOOGLE_CLIENT_ID: 'test' }))
vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ width }: { width: number }) => <p data-testid="google">{width}</p>,
}))

const { default: GoogleSignInButton } = await import('../components/Auth/GoogleSignInButton')

let ytansBredd = 0
let ändraStorlek = () => {}

beforeEach(() => {
  läge.nyDesign = true
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => ytansBredd)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(mät: () => void) {
        ändraStorlek = mät
      }
      observe() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const rendera = () =>
  render(
    <MemoryRouter>
      <GoogleSignInButton onError={vi.fn()} />
    </MemoryRouter>,
  )

describe('Google-knappens bredd', () => {
  it('följer ytan, högst 400, även när den ändras', () => {
    ytansBredd = 700
    rendera()
    expect(screen.getByTestId('google')).toHaveTextContent('400')

    ytansBredd = 286
    act(() => ändraStorlek())
    expect(screen.getByTestId('google')).toHaveTextContent('286')
  })

  it('är 300 som tidigare när flaggan är av', () => {
    läge.nyDesign = false
    ytansBredd = 700
    rendera()
    expect(screen.getByTestId('google')).toHaveTextContent('300')
  })
})
