import { render, screen } from '@testing-library/react'
import HomePage from '../../src/app/page'
import ChecklistsPage from '../../src/app/checklists/page'
import ChecklistDetailPage, { generateStaticParams } from '../../src/app/checklists/[id]/page'

describe('static pages', () => {
  it('renders the landing page', () => {
    render(<HomePage />)

    expect(screen.getByRole('heading', { name: /welcome to phenol/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /log in/i })).toHaveAttribute('href', '/login')
  })

  it('renders the checklist placeholder page', () => {
    render(<ChecklistsPage />)

    expect(screen.getByRole('heading', { name: /infusion checklists/i })).toBeInTheDocument()
    expect(screen.getByText(/no active checklists found/i)).toBeInTheDocument()
    expect(screen.getByText(/no completed checklists found/i)).toBeInTheDocument()
  })

  it('prerenders only the placeholder checklist id', () => {
    expect(generateStaticParams()).toEqual([{ id: 'placeholder' }])
  })

  it('renders the checklist detail placeholder with its id', () => {
    render(<ChecklistDetailPage params={{ id: 'checklist-1' }} />)

    expect(screen.getByRole('heading', { name: /checklist details/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /checklist #checklist-1/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to list/i })).toHaveAttribute('href', '/checklists')
  })
})
