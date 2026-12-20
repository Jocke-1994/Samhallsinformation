import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider, useTheme } from '../context/ThemeContext'
import ThemeKort from '../components/Profile/Konto/ThemeKort'
import indexHtml from '../../index.html?raw'

const flaggor = { ny_design: true }
let läge = 'klar'
vi.mock('../context/FeatureFlagsContext', () => ({
  useFlags: () => flaggor,
  useFlaggLäge: () => ({ läge, laddat: läge !== 'laddar' }),
}))

const html = document.documentElement

function systemet(mörkt: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches: mörkt,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

function Visa() {
  const { theme, mörkt } = useTheme()
  return <p>{`${theme} ${mörkt ? 'mörkt' : 'ljust'}`}</p>
}

const visa = () =>
  render(
    <ThemeProvider>
      <Visa />
      <ThemeKort />
    </ThemeProvider>,
  )

beforeEach(() => {
  flaggor.ny_design = true
  läge = 'klar'
  systemet(false)
})
afterEach(() => {
  vi.unstubAllGlobals()
  html.className = ''
  html.removeAttribute('data-theme')
})

describe('flaggan av', () => {
  it('behåller fyra teman och mörkt som standard', () => {
    flaggor.ny_design = false
    visa()
    expect(html).not.toHaveClass('ny-design')
    expect(screen.getByText('dark mörkt')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(4)
  })
})

describe('flaggan på', () => {
  it('följer enheten för den som aldrig valt tema', () => {
    visa()
    expect(html).toHaveClass('ny-design')
    expect(screen.getByText('system ljust')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })

  it.each([
    ['true-black', 'dark mörkt'],
    ['tan', 'light ljust'],
  ])('visar %s som ett av de nya temana utan att ändra det sparade', (sparat, väntat) => {
    localStorage.setItem('theme', sparat)
    visa()
    expect(screen.getByText(väntat)).toBeInTheDocument()
    expect(localStorage.getItem('theme')).toBe(sparat)
  })

  it('sparar ett nytt val', async () => {
    visa()
    await userEvent.click(screen.getByRole('button', { name: 'Mörkt' }))
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(html).toHaveClass('dark')
  })
})

it.each(['laddar', 'fel'])('behåller förra besökets design när flaggorna är i läget %s', (l) => {
  läge = l
  flaggor.ny_design = false
  localStorage.setItem('si_ny_design', 'true')
  visa()
  expect(html).toHaveClass('ny-design')
})

describe('skriptet i index.html ger samma resultat som React', () => {
  const skript = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)![1]
  const fall = [null, 'true-black', 'dark', 'tan', 'light', 'system', 'trasigt'].flatMap((tema) =>
    [true, false].flatMap((ny) => [true, false].map((mörkt) => ({ tema, ny, mörkt }))),
  )

  it.each(fall)('$tema, ny design $ny, mörk enhet $mörkt', ({ tema, ny, mörkt }) => {
    systemet(mörkt)
    flaggor.ny_design = ny
    if (tema) localStorage.setItem('theme', tema)
    localStorage.setItem('si_ny_design', String(ny))
    new Function(skript)()
    const före = [html.getAttribute('data-theme'), [...html.classList].sort().join(' ')]
    visa()
    expect([html.getAttribute('data-theme'), [...html.classList].sort().join(' ')]).toEqual(före)
  })
})
