import { render, screen } from '@testing-library/react';
import HomePage from '../../src/app/page';

describe('static pages', () => {
  it('renders the landing page', () => {
    render(<HomePage />);

    expect(
      screen.getByRole('heading', { name: /welcome to phenol/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /log in/i })).toHaveAttribute(
      'href',
      '/login'
    );
  });
});
