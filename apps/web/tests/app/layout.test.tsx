import { renderToStaticMarkup } from 'react-dom/server'
import RootLayout, { metadata } from '../../src/app/layout'

jest.mock('next/font/google', () => ({
  Inter: () => ({ className: 'inter' }),
}))

describe('RootLayout', () => {
  it('renders the application shell around page content', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <div>Page content</div>
      </RootLayout>,
    )

    expect(html).toContain('Phenol')
    expect(html).toContain('href="/dashboard"')
    expect(html).toContain('Page content')
    expect(html).toContain('Clinical safety first.')
  })

  it('exports the application metadata', () => {
    expect(metadata.title).toBe('Phenol - Medication Management')
    expect(metadata.description).toContain('medication management')
  })
})
