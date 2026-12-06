import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ViktigtNuAdminMeddelande } from '../api/viktigtNu'

const hämtaAlla = vi.fn<() => Promise<ViktigtNuAdminMeddelande[]>>()
const skapa = vi.fn()
const avsluta = vi.fn()

vi.mock('../api/viktigtNu', () => ({
  VIKTIGT_NU_NIVAER: ['Bra att veta', 'Viktigt', 'Kritisk'],
  fetchAdminViktigtNu: () => hämtaAlla(),
  skapaViktigtNu: (req: unknown) => skapa(req),
  uppdateraViktigtNu: vi.fn(),
  avslutaViktigtNu: (id: string) => avsluta(id),
}))

const { default: ViktigtNuAdmin } = await import('../components/Admin/ViktigtNuAdmin')

function rad(
  id: string,
  från: number,
  till: number,
  avslutad: string | null = null,
): ViktigtNuAdminMeddelande {
  return {
    id,
    niva: 'Viktigt',
    rubrik: `Rubrik ${id}`,
    text: 't',
    kalla: 'MSB',
    omrade: 'Hela landet',
    lank: 'https://msb.se',
    visasFranUtc: new Date(Date.now() + från).toISOString(),
    visasTillUtc: new Date(Date.now() + till).toISOString(),
    avslutadUtc: avslutad,
    skapadAv: 'Admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

function visa() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ViktigtNuAdmin />
    </QueryClientProvider>,
  )
}

const TIMME = 60 * 60_000

beforeEach(() => {
  hämtaAlla.mockReset()
  skapa.mockReset()
  avsluta.mockReset()
})

describe('Adminpanelen Just nu', () => {
  it('delar upp i Aktiva, Kommande och Historik', async () => {
    hämtaAlla.mockResolvedValue([
      rad('aktiv', -TIMME, TIMME),
      rad('kommande', TIMME, 2 * TIMME),
      rad('slut', -2 * TIMME, -TIMME),
      rad('avslutad', -TIMME, TIMME, new Date().toISOString()),
    ])
    visa()

    expect(await screen.findByText('Rubrik aktiv')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Aktiva (1)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Kommande (1)' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Historik' }))
    expect(screen.getByText('Rubrik slut')).toBeInTheDocument()
    expect(screen.getByText('Rubrik avslutad')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Avsluta nu' })).not.toBeInTheDocument()
  })

  it('kräver en https-länk till källan innan det går att publicera', async () => {
    hämtaAlla.mockResolvedValue([])
    skapa.mockResolvedValue(rad('ny', 0, TIMME))
    visa()

    fireEvent.change(await screen.findByLabelText('Rubrik'), { target: { value: 'SE-Alert' } })
    // Citattecken som följer med vid kopiering tas bort; gränssnittet sätter egna.
    fireEvent.change(screen.getByLabelText(/Text från källan/), {
      target: { value: '”VMA till mobiler.”' },
    })
    fireEvent.change(screen.getByLabelText('Källa (myndighet)'), { target: { value: 'MSB' } })
    const publicera = screen.getByRole('button', { name: 'Publicera' })

    fireEvent.change(screen.getByLabelText(/Länk till källan/), {
      target: { value: 'http://msb.se' },
    })
    expect(publicera).toBeDisabled()
    expect(screen.getByText(/Länken måste vara en hel https-adress/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Länk till källan/), {
      target: { value: 'https://msb.se/a b' },
    })
    expect(publicera).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/Länk till källan/), {
      target: { value: 'https://msb.se' },
    })
    expect(publicera).toBeEnabled()
    fireEvent.click(publicera)

    await waitFor(() => expect(skapa).toHaveBeenCalledTimes(1))
    const req = skapa.mock.calls[0][0]
    expect(req).toMatchObject({
      niva: 'Viktigt',
      rubrik: 'SE-Alert',
      text: 'VMA till mobiler.',
      kalla: 'MSB',
      omrade: 'Hela landet',
      lank: 'https://msb.se',
    })
    expect(req.visasFranUtc).toMatch(/Z$/)
  })

  it('nekar en sluttid som redan passerat', async () => {
    hämtaAlla.mockResolvedValue([])
    visa()

    fireEvent.change(await screen.findByLabelText('Visas från'), {
      target: { value: '2020-01-01T10:00' },
    })
    fireEvent.change(screen.getByLabelText('Visas till'), { target: { value: '2020-01-02T10:00' } })
    expect(screen.getByText('Visas till måste ligga i framtiden.')).toBeInTheDocument()
  })

  it('tömmer formuläret när meddelandet som redigeras avslutas', async () => {
    hämtaAlla.mockResolvedValue([rad('aktiv', -TIMME, TIMME)])
    avsluta.mockResolvedValue(rad('aktiv', -TIMME, TIMME, new Date().toISOString()))
    visa()

    fireEvent.click(await screen.findByRole('button', { name: 'Redigera' }))
    expect(screen.getByRole('heading', { name: 'Redigera meddelande' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Avsluta nu' }))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Avsluta nu' }),
    )

    expect(await screen.findByRole('heading', { name: 'Nytt meddelande' })).toBeInTheDocument()
  })

  it('visar att ett meddelande avslutades innan det började', async () => {
    const m = rad('tidig', 2 * TIMME, 3 * TIMME, new Date().toISOString())
    hämtaAlla.mockResolvedValue([m])
    visa()

    fireEvent.click(await screen.findByRole('tab', { name: 'Historik' }))
    expect(screen.getByText(/avslutad innan start/)).toBeInTheDocument()
  })

  it('Avsluta nu frågar först och avslutar sedan', async () => {
    hämtaAlla.mockResolvedValue([rad('aktiv', -TIMME, TIMME)])
    avsluta.mockResolvedValue(rad('aktiv', -TIMME, TIMME, new Date().toISOString()))
    visa()

    fireEvent.click(await screen.findByRole('button', { name: 'Avsluta nu' }))
    const dialog = screen.getByRole('alertdialog')
    expect(avsluta).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Avsluta nu' }))

    await waitFor(() => expect(avsluta).toHaveBeenCalledWith('aktiv'))
  })
})
