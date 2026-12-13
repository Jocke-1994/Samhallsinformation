import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import AdminBottenmeny from '../components/Admin/AdminBottenmeny'
import AnpassaMeny from '../components/Admin/AnpassaMeny'
import { menyFör } from '../lib/adminBottenmeny'
import type { AdminSection } from '../lib/adminNavigering'

// Anpassa bottenmenyn i adminpanelen (admin på mobil, steg 7). Menyn sparas på
// kontot; här testas vad som visas och vad som skickas till sparandet.

describe('menyFör', () => {
  it('utan sparad meny: standardmenyn för rollen', () => {
    expect(menyFör('Admin', null)).toEqual(['oversikt', 'viktigt-nu', 'kallor', 'support-inbox'])
    expect(menyFör('Support', undefined)).toEqual(['support-inbox', 'anvandare', 'handelsesok'])
  })

  it('en sparad meny visar bara sidor som rollen får se', () => {
    expect(menyFör('Support', ['kallor', 'support-inbox', 'faq'])).toEqual(['support-inbox'])
  })

  it('en tom sparad meny är en meny med bara Mer', () => {
    expect(menyFör('Admin', [])).toEqual([])
  })
})

describe('AdminBottenmeny med sparad meny', () => {
  it('visar de sparade sidorna i ordning, och Mer sist', () => {
    render(
      <AdminBottenmeny
        aktiv="support-inbox"
        roll="Admin"
        sidor={['support-inbox', 'uppdateringar', 'kallor']}
        märken={{}}
        merÖppen={false}
        onVälj={vi.fn()}
        onMer={vi.fn()}
      />,
    )
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Support',
      'Uppdat.',
      'Källor',
      'Mer',
    ])
  })
})

function rendera(
  nuvarande: AdminSection[] = ['oversikt', 'viktigt-nu', 'kallor', 'support-inbox'],
) {
  const onSpara = vi.fn()
  render(
    <AnpassaMeny
      roll="Admin"
      nuvarande={nuvarande}
      sparar={false}
      fel={null}
      onSpara={onSpara}
      onStäng={vi.fn()}
    />,
  )
  const iMenyn = () =>
    within(screen.getByRole('region', { name: /I menyn/ }))
      .getAllByRole('listitem')
      .map((li) => li.textContent)
  return { onSpara, iMenyn }
}

describe('Anpassa menyn', () => {
  it('visar menyn med Mer låst sist, och Spara är avstängd tills något ändrats', () => {
    const { iMenyn } = rendera()
    expect(screen.getByText('I menyn (4 av 4) · flytta med pilarna')).toBeInTheDocument()
    expect(iMenyn().at(-1)).toContain('alltid sist')
    expect(screen.getByRole('button', { name: 'Spara' })).toBeDisabled()
  })

  it('full meny: inget kan läggas till förrän en sida tagits bort', async () => {
    rendera()
    expect(screen.getByRole('button', { name: 'Lägg till Uppdateringar' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Ta bort Just nu ur menyn' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lägg till Uppdateringar' }))
    expect(screen.getByText('I menyn (4 av 4) · flytta med pilarna')).toBeInTheDocument()
  })

  it('flytta, byta och spara skickar den nya ordningen', async () => {
    const { onSpara, iMenyn } = rendera()
    await userEvent.click(screen.getByRole('button', { name: 'Flytta upp Support-inbox' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ta bort Just nu ur menyn' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lägg till Användare' }))
    expect(iMenyn()[0]).toContain('Översikt')
    await userEvent.click(screen.getByRole('button', { name: 'Spara' }))
    expect(onSpara).toHaveBeenCalledWith(['oversikt', 'support-inbox', 'kallor', 'anvandare'])
  })

  it('första sidan kan inte flyttas upp och sista inte ned', () => {
    rendera()
    expect(screen.getByRole('button', { name: 'Flytta upp Översikt' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Flytta ned Support-inbox' })).toBeDisabled()
  })

  it('återställ ger standardmenyn, som sparas som null', async () => {
    const { onSpara } = rendera(['faq', 'rapporter'])
    await userEvent.click(screen.getByRole('button', { name: 'Återställ standardmenyn' }))
    await userEvent.click(screen.getByRole('button', { name: 'Spara' }))
    expect(onSpara).toHaveBeenCalledWith(null)
  })
})
