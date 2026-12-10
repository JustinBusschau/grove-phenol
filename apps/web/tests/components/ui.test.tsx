import { render, screen } from '@testing-library/react'
import { Alert, AlertDescription, AlertTitle } from '../../src/components/ui/alert'
import { Badge, badgeVariants } from '../../src/components/ui/badge'
import { Button, buttonVariants } from '../../src/components/ui/button'
import { Separator } from '../../src/components/ui/separator'

describe('Alert', () => {
  it('renders the default and coloured variants', () => {
    const { rerender } = render(
      <Alert>
        <AlertTitle>Heads up</AlertTitle>
        <AlertDescription>Neutral message</AlertDescription>
      </Alert>
    )

    expect(screen.getByRole('alert')).toHaveClass('bg-background')
    expect(screen.getByText('Neutral message')).toBeInTheDocument()

    for (const variant of ['destructive', 'success', 'warning'] as const) {
      rerender(
        <Alert variant={variant}>
          <AlertDescription>{variant}</AlertDescription>
        </Alert>
      )
      expect(screen.getByRole('alert').className).toContain(variant)
    }
  })
})

describe('Badge', () => {
  it('renders each supported variant and defaults to secondary', () => {
    const { rerender } = render(<Badge>Default</Badge>)
    expect(screen.getByText('Default')).toHaveClass('bg-secondary')

    for (const [variant, className] of [
      ['secondary', 'bg-secondary'],
      ['warning', 'bg-warning'],
      ['outline', 'text-foreground'],
    ] as const) {
      rerender(<Badge variant={variant}>{variant}</Badge>)
      expect(screen.getByText(variant)).toHaveClass(className)
    }
  })

  it('exposes the variant helper', () => {
    expect(badgeVariants({ variant: 'warning' })).toContain('bg-warning')
  })
})

describe('Button', () => {
  it('renders each variant and size', () => {
    const { rerender } = render(<Button>Default</Button>)
    expect(screen.getByRole('button')).toHaveClass('bg-primary')

    for (const [variant, className] of [
      ['destructive', 'bg-destructive'],
      ['outline', 'border-input'],
      ['secondary', 'bg-secondary'],
      ['ghost', 'hover:bg-accent'],
    ] as const) {
      rerender(<Button variant={variant}>{variant}</Button>)
      expect(screen.getByRole('button')).toHaveClass(className)
    }

    rerender(<Button size="sm">Small</Button>)
    expect(screen.getByRole('button')).toHaveClass('h-9')

    rerender(<Button size="icon">Icon</Button>)
    expect(screen.getByRole('button')).toHaveClass('h-10', 'w-10')
  })

  it('renders the child element when asChild is set', () => {
    render(
      <Button asChild>
        <a href="/dashboard">Dashboard</a>
      </Button>
    )

    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard'
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('exposes the variant helper', () => {
    expect(buttonVariants({ variant: 'outline' })).toContain('border-input')
  })
})

describe('Separator', () => {
  it('renders a horizontal decorative separator', () => {
    render(<Separator data-testid="separator" />)

    const separator = screen.getByTestId('separator')
    expect(separator).toHaveClass('h-px', 'w-full')
    expect(separator).toHaveAttribute('role', 'none')
  })
})
